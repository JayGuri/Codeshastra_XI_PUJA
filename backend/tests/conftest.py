import os
import time
from datetime import date, timedelta

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text

from app.config import Settings
from app.main import create_app
from app.schemas import DayDraft, LatLng, OutlineDraft, Place, RefinementDraft

ORIGIN = "http://localhost:3000"
START = date.today() + timedelta(days=40)


def trip_body(**over):
    body = {"origin": "Mumbai", "destination": "Jaipur", "start_date": str(START),
            "end_date": str(START + timedelta(days=2)), "travelers": 2, "group_type": "couple",
            "budget_tier": "comfort", "budget": 40000, "currency": "INR", "pace": "balanced",
            "interests": ["Culture & history", "Food & drink"], "notes": "vegetarian"}
    body.update(over)
    return body


class FakeLLM:
    """Returns canned drafts by call name; records prompts. `fail` names raise LLMError."""

    label = "fake:test"

    def __init__(self):
        self.calls: list[tuple[str, str]] = []
        self.refinement: dict | None = None
        self.fail: set[str] = set()
        self.same_every_day = False  # True: behave like a model that ignores "don't repeat places"

    async def json(self, system, user, model, name):
        from app.services.llm import LLMError

        self.calls.append((name, user))
        if name in self.fail:
            raise LLMError("boom")
        if name == "outline":
            n = int(user.split(" days, ")[0].rsplit("(", 1)[1])
            return OutlineDraft.model_validate({
                "title": "Pink City Escape", "summary": "Forts, food and bazaars.",
                "getting_there": {"mode": "train", "summary": "Overnight train", "est_cost_per_person": 2000},
                "days": [{"day": i, "theme": f"Theme {i}", "area": "Old City"} for i in range(1, n + 1)],
                "lodging": [{"name": "Hotel Real", "area": "C-Scheme", "est_cost_per_night": 5000, "why": "Central"}],
                "tips": ["Bargain politely"], "packing": ["Sunscreen"]})
        if name == "day_plan":
            n = int(user.split("Plan DAY ")[1].split(" ")[0])
            pre = "" if self.same_every_day else ["", "Zephyr ", "Quokka "][(n - 1) % 3]  # distinct places per day
            return DayDraft.model_validate({"items": [
                {"start_time": "13:00", "duration_minutes": 60, "title": "Lunch", "place_name": f"{pre}Real Cafe",
                 "category": "food", "description": "Thali", "est_cost_per_person": 500},
                {"start_time": "09:00", "duration_minutes": 240, "title": "Fort", "place_name": f"{pre}Amber Fort",
                 "category": "sight", "description": "Views", "est_cost_per_person": 1000},
                {"start_time": "15:00", "duration_minutes": 60, "title": "Mystery",
                 "place_name": f"{pre}Imaginary Palace", "category": "sight", "description": "?",
                 "est_cost_per_person": 0},
                {"start_time": "17:00", "duration_minutes": 60, "title": "Fort again",
                 "place_name": f"{pre}amber fort", "category": "sight", "description": "dup",
                 "est_cost_per_person": 999},
                {"start_time": "19:00", "duration_minutes": 60, "title": "Bazaar", "place_name": f"{pre}Flaky Bazaar",
                 "category": "shopping", "description": "x", "est_cost_per_person": 0},
            ]})
        if name == "refinement":
            return RefinementDraft.model_validate(self.refinement or {"reply": "Sure!", "changed_days": []})
        raise AssertionError(name)


class FakeGeo:
    async def city(self, name):
        if "nowhere" in name.lower():
            return None
        return Place(name=name, country="India", lat=26.9, lng=75.8)

    async def near(self, name, center):
        if "flaky" in name.lower():
            from app.services.geo import GeoUnavailable

            raise GeoUnavailable
        return None if "imaginary" in name.lower() else LatLng(lat=center.lat + 0.01, lng=center.lng)


@pytest.fixture
def settings(tmp_path):
    # TEST_DATABASE_URL=postgresql://… runs the suite against Postgres; each test starts from an empty schema.
    url = os.environ.get("TEST_DATABASE_URL")
    if url:
        url = Settings(database_url=url, _env_file=None).database_url
        engine = create_engine(url)
        with engine.begin() as conn:
            conn.execute(text("DROP SCHEMA public CASCADE; CREATE SCHEMA public"))
        engine.dispose()
    return Settings(app_env="test", database_url=url or f"sqlite:///{tmp_path / 't.db'}", data_dir=tmp_path,
                    allowed_origins=ORIGIN, llm_provider="openai", llm_model="fake",
                    llm_base_url="http://llm.test/v1", llm_concurrency=1, _env_file=None)


@pytest.fixture
def app(settings):
    return create_app(settings)


@pytest.fixture
def fake_llm():
    return FakeLLM()


@pytest.fixture
def client(app, fake_llm):
    with TestClient(app, headers={"Origin": ORIGIN}) as c:
        app.state.planner.llm = fake_llm
        app.state.planner.geo = app.state.geo = FakeGeo()
        # Weather and guide lookups never leave the machine: each gets an instant 503 (the plan
        # notes they were unavailable). Real calls made CI depend on third-party latency.
        app.state.planner.http = httpx.AsyncClient(transport=httpx.MockTransport(lambda _: httpx.Response(503)))
        yield c


def register(client, email="a@example.com", name="Asha"):
    r = client.post("/api/auth/register", json={"email": email, "name": name, "password": "correct-horse"})
    assert r.status_code == 201, r.text
    return r.json()


def other_client(app):
    return TestClient(app, headers={"Origin": ORIGIN})


def wait_ready(client, trip_id, timeout=10):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        trip = client.get(f"/api/trips/{trip_id}").json()
        if trip["status"] != "generating":
            return trip
        time.sleep(0.05)
    raise AssertionError("generation did not finish")


@pytest.fixture
def ready_trip(client):
    register(client)
    r = client.post("/api/trips", json=trip_body())
    assert r.status_code == 202, r.text
    return wait_ready(client, r.json()["id"])
