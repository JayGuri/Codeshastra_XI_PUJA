import base64
import hashlib
import logging
import secrets
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import RedirectResponse
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..db import get_db
from ..errors import ApiError
from ..models import AuthSession, User
from ..schemas import LoginIn, RegisterIn, UserOut
from ..security import (
    LoginThrottle,
    current_user,
    end_session,
    hash_password,
    optional_user,
    start_session,
    verify_password,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])
log = logging.getLogger("puja.auth")

# Tight limit per (ip, email), looser per ip, and a high per-email ceiling that stops distributed
# guessing. Trade-off: an attacker can lock an email out for up to 15 minutes by burning 20
# attempts; a CAPTCHA after a few failures would remove that, at the cost of a third-party service.
_per_account = LoginThrottle(max_failures=5, window_s=900)
_per_ip = LoginThrottle(max_failures=30, window_s=900)
_per_email = LoginThrottle(max_failures=20, window_s=900)


def to_user_out(user: User) -> UserOut:
    return UserOut(id=user.id, email=user.email, name=user.name, created_at=user.created_at)


@router.post("/register", status_code=201, response_model=UserOut)
def register(body: RegisterIn, request: Request, response: Response, db: Session = Depends(get_db)):
    email = body.email.lower()
    if db.scalar(select(User.id).where(User.email == email)):
        raise ApiError(409, "email_taken", "An account with this email already exists")
    user = User(email=email, name=body.name, password_hash=hash_password(body.password))
    db.add(user)
    try:
        db.flush()
    except IntegrityError as exc:  # concurrent registration with the same email
        db.rollback()
        raise ApiError(409, "email_taken", "An account with this email already exists") from exc
    start_session(db, user, response, request.app.state.settings)
    return to_user_out(user)


@router.post("/login", response_model=UserOut)
def login(body: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    email = body.email.lower()
    ip = request.client.host if request.client else "unknown"
    account_key, email_key = f"{ip}|{email}", f"email:{email}"
    _per_account.check(account_key)
    _per_ip.check(ip)
    _per_email.check(email_key)

    user = db.scalar(select(User).where(User.email == email))
    if not verify_password(user.password_hash if user else None, body.password):
        _per_account.fail(account_key)
        _per_ip.fail(ip)
        _per_email.fail(email_key)
        raise ApiError(401, "invalid_credentials", "Email or password is incorrect")

    _per_account.reset(account_key)
    _per_email.reset(email_key)
    start_session(db, user, response, request.app.state.settings)
    return to_user_out(user)


@router.post("/logout", status_code=204)
def logout(request: Request, db: Session = Depends(get_db)) -> Response:
    response = Response(status_code=204)
    end_session(db, request, response)
    return response


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(current_user)):
    return to_user_out(user)


@router.get("/session", response_model=UserOut | None)
def session(user: User | None = Depends(optional_user)):
    """The signed-in user, or null: unlike /me, signed-out visitors get 200, not a 401 console error."""
    return to_user_out(user) if user else None


@router.delete("/me", status_code=204)
def delete_account(
    request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)
) -> Response:
    db.delete(user)  # cascades to sessions, trips, listings, memberships, journal, photos, usage
    db.commit()
    response = Response(status_code=204)
    end_session(db, request, response)
    return response


# ── Continue with Google (OAuth 2.0 authorization code + PKCE) ──────────────────

GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN = "https://oauth2.googleapis.com/token"  # noqa: S105 -- an endpoint URL, not a secret
GOOGLE_USERINFO = "https://openidconnect.googleapis.com/v1/userinfo"
STATE_COOKIE = "puja_oauth"
STATE_PATH = "/api/auth/google"


def _safe_next(path: str) -> str:
    """Only same-site paths: no scheme, no //host, no backslash tricks."""
    return path if path.startswith("/") and not path.startswith("//") and "\\" not in path else "/"


def _redirect_uri(request: Request) -> str:
    return f"{request.app.state.settings.site_url}/api/auth/google/callback"


@router.get("/google/start", include_in_schema=False)
def google_start(request: Request, next: str = "/"):
    s = request.app.state.settings
    if not s.google_configured:
        raise ApiError(404, "not_found", "Google sign-in isn't set up on this server")
    state, verifier = secrets.token_urlsafe(24), secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    query = urlencode({
        "client_id": s.google_client_id, "redirect_uri": _redirect_uri(request), "response_type": "code",
        "scope": "openid email profile", "state": state, "code_challenge": challenge,
        "code_challenge_method": "S256", "prompt": "select_account",
    })
    response = RedirectResponse(f"{GOOGLE_AUTH}?{query}", status_code=302)
    # state|verifier|next, readable only by the callback (short-lived, httponly, path-scoped).
    response.set_cookie(STATE_COOKIE, f"{state}|{verifier}|{_safe_next(next)}", max_age=600, httponly=True,
                        secure=s.secure_cookies, samesite="lax", path=STATE_PATH)
    return response


@router.get("/google/callback", include_in_schema=False)
async def google_callback(request: Request, code: str = "", state: str = "", error: str = "",
                          db: Session = Depends(get_db)):
    s = request.app.state.settings

    def done(to: str) -> RedirectResponse:
        r = RedirectResponse(to, status_code=302)
        r.delete_cookie(STATE_COOKIE, path=STATE_PATH)
        return r

    parts = request.cookies.get(STATE_COOKIE, "").split("|", 2)
    if error or not code or len(parts) != 3 or not secrets.compare_digest(parts[0].encode(), state.encode()):
        return done("/signin?error=google")
    _, verifier, next_path = parts
    http: httpx.AsyncClient = request.app.state.http
    try:
        token = await http.post(GOOGLE_TOKEN, data={
            "code": code, "client_id": s.google_client_id, "client_secret": s.google_client_secret,
            "redirect_uri": _redirect_uri(request), "grant_type": "authorization_code", "code_verifier": verifier,
        })
        token.raise_for_status()
        info = await http.get(GOOGLE_USERINFO, headers={"Authorization": f"Bearer {token.json()['access_token']}"})
        info.raise_for_status()
        profile = info.json()
    except (httpx.HTTPError, KeyError, ValueError) as exc:
        log.warning("google sign-in failed: %s", exc)
        return done("/signin?error=google")
    if not (profile.get("email") and profile.get("email_verified")):
        return done("/signin?error=google")

    email = profile["email"].lower()
    user = db.scalar(select(User).where(User.email == email))
    if user is None:
        # No password: the empty hash never verifies, so this account signs in only through Google.
        name = (profile.get("name") or email.split("@")[0]).strip()[:60] or "Traveller"
        user = User(email=email, name=name, password_hash="")
        db.add(user)
        try:
            db.flush()
        except IntegrityError:  # the same person finished two sign-ins at once
            db.rollback()
            user = db.scalar(select(User).where(User.email == email))
    elif user.password_hash:
        # Password sign-ups never prove the address, so anyone could have registered this one first
        # (account pre-hijacking). Where Google is the authority for the address (Gmail, or a Workspace
        # domain it hosts) its owner takes the account over: the password and every session stop working.
        # For other domains Google's word is weaker, so the owner must sign in with the password instead.
        domain = email.rsplit("@", 1)[1]
        if domain not in ("gmail.com", "googlemail.com") and profile.get("hd") != domain:
            return done("/signin?error=google-password")
        user.password_hash = ""
        db.execute(delete(AuthSession).where(AuthSession.user_id == user.id))
        db.commit()
        log.info("google sign-in took over password account %s", user.id)
    response = done(_safe_next(next_path))
    start_session(db, user, response, s)
    return response
