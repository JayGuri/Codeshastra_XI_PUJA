from urllib.parse import parse_qs, urlparse

import pytest
import respx
from fastapi.testclient import TestClient

from app.main import create_app
from tests.conftest import ORIGIN, register

TOKEN_URL = "https://oauth2.googleapis.com/token"
USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo"


@pytest.fixture
def google(settings):
    s = settings.model_copy(update={"google_client_id": "cid.apps.googleusercontent.com",
                                    "google_client_secret": "shh"})
    with TestClient(create_app(s), headers={"Origin": ORIGIN}) as c:
        yield c


def start(c, next_path="/plan"):
    r = c.get("/api/auth/google/start", params={"next": next_path}, follow_redirects=False)
    assert r.status_code == 302
    q = parse_qs(urlparse(r.headers["location"]).query)
    assert q["client_id"] == ["cid.apps.googleusercontent.com"]
    assert q["redirect_uri"] == [f"{ORIGIN}/api/auth/google/callback"]
    return q["state"][0]


def profile(**over):
    return {"sub": "g-1", "email": "Ravi@Example.com", "email_verified": True, "name": "Ravi Kumar", **over}


def finish(c, state):
    return c.get("/api/auth/google/callback", params={"code": "c0de", "state": state}, follow_redirects=False)


@respx.mock
def test_google_sign_in_creates_an_account_and_returns_to_next(google):
    state = start(google)
    token = respx.post(TOKEN_URL).respond(json={"access_token": "at", "id_token": "x"})
    respx.get(USERINFO_URL).respond(json=profile())
    r = finish(google, state)
    assert r.status_code == 302 and r.headers["location"] == "/plan"
    assert b"code_verifier" in token.calls[0].request.content  # PKCE
    me = google.get("/api/auth/session").json()
    assert me["email"] == "ravi@example.com" and me["name"] == "Ravi Kumar"
    # the account has no usable password
    google.post("/api/auth/logout")
    r = google.post("/api/auth/login", json={"email": "ravi@example.com", "password": "anything-at-all"})
    assert r.status_code == 401


@respx.mock
def test_google_takes_over_an_unverified_password_account_with_that_email(google, settings):
    """Pre-hijacking: anyone can register someone else's address (emails aren't verified). When the
    real owner proves it through Google, the squatter's password and sessions must stop working."""
    squatter = TestClient(google.app, headers={"Origin": ORIGIN})
    register(squatter, email="ravi@gmail.com", name="Ravi")
    assert squatter.get("/api/auth/session").json()

    state = start(google)
    respx.post(TOKEN_URL).respond(json={"access_token": "at"})
    respx.get(USERINFO_URL).respond(json=profile(email="Ravi@gmail.com"))
    finish(google, state)
    assert google.get("/api/auth/session").json()["email"] == "ravi@gmail.com"

    assert squatter.get("/api/auth/session").json() is None  # old sessions are gone
    r = squatter.post("/api/auth/login", json={"email": "ravi@gmail.com", "password": "correct-horse"})
    assert r.status_code == 401  # and the password no longer works


@respx.mock
def test_google_does_not_take_over_a_password_account_outside_googles_domains(google, settings):
    owner = TestClient(google.app, headers={"Origin": ORIGIN})
    register(owner, email="ravi@example.com", name="Ravi")
    state = start(google)
    respx.post(TOKEN_URL).respond(json={"access_token": "at"})
    respx.get(USERINFO_URL).respond(json=profile())
    r = finish(google, state)
    assert r.headers["location"] == "/signin?error=google-password"
    assert google.get("/api/auth/session").json() is None
    assert owner.get("/api/auth/session").json()  # untouched


@respx.mock
@pytest.mark.parametrize("case", ["bad_state", "unverified", "google_error"])
def test_google_sign_in_refuses_forged_or_unverified_logins(google, case):
    state = start(google)
    respx.post(TOKEN_URL).respond(json={"access_token": "at"})
    respx.get(USERINFO_URL).respond(json=profile(email_verified=case != "unverified"))
    params = {
        "bad_state": {"code": "c", "state": "forged"},
        "unverified": {"code": "c", "state": state},
        "google_error": {"error": "access_denied", "state": state},
    }[case]
    r = google.get("/api/auth/google/callback", params=params, follow_redirects=False)
    assert r.status_code == 302 and r.headers["location"].startswith("/signin?error=google")
    assert google.get("/api/auth/session").json() is None


@respx.mock
@pytest.mark.parametrize("target", ["https://evil.example", "//evil.example", "/\\evil.example"])
def test_next_cannot_leave_the_site(google, target):
    state = start(google, next_path=target)
    respx.post(TOKEN_URL).respond(json={"access_token": "at"})
    respx.get(USERINFO_URL).respond(json=profile())
    assert finish(google, state).headers["location"] == "/"


def test_google_is_off_until_configured(client):
    assert client.get("/api/meta").json()["google_auth"] is False
    assert client.get("/api/auth/google/start", follow_redirects=False).status_code == 404
