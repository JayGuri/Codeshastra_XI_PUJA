from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..db import get_db
from ..errors import ApiError
from ..models import JournalEntry, Photo, Trip, User
from ..schemas import LoginIn, RegisterIn, UserOut
from ..security import (
    LoginThrottle,
    current_user,
    end_session,
    hash_password,
    start_session,
    verify_password,
)
from ..services.photos import delete_files

router = APIRouter(prefix="/api/auth", tags=["auth"])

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


@router.delete("/me", status_code=204)
def delete_account(
    request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)
) -> Response:
    filenames = db.scalars(
        select(Photo.filename)
        .join(JournalEntry, Photo.entry_id == JournalEntry.id)
        .join(Trip, JournalEntry.trip_id == Trip.id)
        .where(Trip.owner_id == user.id)
    ).all()
    db.delete(user)  # cascades to sessions, trips, listings, memberships, journal, usage
    db.commit()
    delete_files(request.app.state.settings.upload_dir, filenames)
    response = Response(status_code=204)
    end_session(db, request, response)
    return response
