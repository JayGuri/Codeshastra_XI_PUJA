from tests.conftest import other_client, register

GOOD = {"email": "a@example.com", "password": "correct-horse"}


def test_register_sets_session_and_me(client):
    user = register(client)
    assert user["email"] == "a@example.com"
    assert "puja_session" in client.cookies
    assert client.get("/api/auth/me").json()["id"] == user["id"]


def test_duplicate_email_is_case_insensitive(client):
    register(client)
    r = client.post("/api/auth/register", json={"email": "A@Example.com", "name": "X", "password": "another-pass"})
    assert r.status_code == 409 and r.json()["error"]["code"] == "email_taken"


def test_validation_errors_do_not_echo_password(client):
    r = client.post("/api/auth/register", json={"email": "bad", "name": "", "password": "short-pw"})
    assert r.status_code == 422
    assert "short-pw" not in r.text
    fields = {d["field"] for d in r.json()["error"]["details"]}
    assert {"email", "name"} <= fields


def test_login_logout_and_wrong_password(app, client):
    register(client)
    client.post("/api/auth/logout")
    assert client.get("/api/auth/me").status_code == 401
    assert client.post("/api/auth/login", json={"email": "a@example.com", "password": "nope"}).status_code == 401
    assert client.post("/api/auth/login", json=GOOD).status_code == 200
    assert client.get("/api/auth/me").status_code == 200


def test_logout_revokes_token_server_side(app, client):
    register(client)
    token = client.cookies.get("puja_session")
    client.post("/api/auth/logout")
    with other_client(app) as c2:
        c2.cookies.set("puja_session", token)
        assert c2.get("/api/auth/me").status_code == 401


def test_login_throttled_after_repeated_failures(client):
    register(client, email="t@example.com")
    for _ in range(5):
        client.post("/api/auth/login", json={"email": "t@example.com", "password": "wrong"})
    r = client.post("/api/auth/login", json={"email": "t@example.com", "password": "correct-horse"})
    assert r.status_code == 429


def test_cross_origin_writes_blocked(client):
    r = client.post("/api/auth/register", headers={"Origin": "https://evil.example"},
                    json={"email": "e@example.com", "name": "E", "password": "correct-horse"})
    assert r.status_code == 403


def test_delete_account_removes_data(client, ready_trip):
    assert client.delete("/api/auth/me").status_code == 204
    assert client.get("/api/auth/me").status_code == 401
    assert client.post("/api/auth/login", json=GOOD).status_code == 401


def test_health_and_meta(client):
    assert client.get("/api/health").json() == {"status": "ok"}
    assert client.get("/api/health/ready").json()["llm_configured"] is True
    meta = client.get("/api/meta").json()
    assert "INR" in meta["currencies"] and meta["limits"]["max_trip_days"] == 14


def test_place_lookup_needs_sign_in_and_reports_misses(client):
    assert client.get("/api/places", params={"q": "Jaipur"}).status_code == 401
    register(client)
    r = client.get("/api/places", params={"q": "Jaipur"})
    assert r.status_code == 200 and r.json()["lat"] == 26.9
    r = client.get("/api/places", params={"q": "Nowhere Land"})
    assert r.status_code == 404 and r.json()["error"]["code"] == "place_not_found"
    client.app.state.settings.place_lookups_per_day = 2
    r = client.get("/api/places", params={"q": "Jaipur"})
    assert r.status_code == 429 and "place lookups" in r.json()["error"]["message"]


def test_proxy_secret_keeps_direct_callers_out(app, client, settings):
    settings.proxy_secret = "from-the-web-app"
    assert client.get("/api/health").status_code == 200  # platform health checks need no secret
    blocked = client.get("/api/meta")
    assert blocked.status_code == 403 and blocked.json()["error"]["code"] == "forbidden"
    assert client.get("/api/meta", headers={"X-Proxy-Secret": "wrong"}).status_code == 403
    assert client.get("/api/meta", headers={"X-Proxy-Secret": "from-the-web-app"}).status_code == 200


def test_hosted_postgres_urls_use_psycopg():
    from app.config import Settings

    url = Settings(database_url="postgres://u:p%40ss@db.example/app?sslmode=require", _env_file=None).database_url
    assert url == "postgresql+psycopg://u:p%40ss@db.example/app?sslmode=require"


def test_session_answers_signed_out_visitors_without_an_error(client):
    """The web app checks this on every page; a 401 there shows as a console error for every visitor."""
    r = client.get("/api/auth/session")
    assert r.status_code == 200 and r.json() is None
    register(client)
    assert client.get("/api/auth/session").json()["email"]
