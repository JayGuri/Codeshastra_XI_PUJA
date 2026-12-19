import json
from datetime import date

import httpx
import pytest
import respx

from app.config import Settings
from app.schemas import DayDraft, LatLng
from app.services.geo import Geocoder
from app.services.guide import trim
from app.services.llm import LLM, LLMError, LLMQuotaError, inline_refs
from app.services.weather import daily_weather

S = dict(_env_file=None, llm_model="m", llm_api_key="k")
ITEM = {"start_time": "9:00", "duration_minutes": 60, "title": "t", "place_name": "p", "category": "sight",
        "description": "d", "est_cost_per_person": 1}


def test_inline_refs_removes_defs():
    schema = inline_refs(DayDraft.model_json_schema())
    assert "$defs" not in json.dumps(schema) and "$ref" not in json.dumps(schema)


@respx.mock
async def test_anthropic_forced_tool_call():
    route = respx.post("https://api.anthropic.com/v1/messages").respond(json={
        "content": [{"type": "tool_use", "name": "day_plan", "input": {"items": [ITEM, ITEM]}}], "usage": {}})
    async with httpx.AsyncClient() as http:
        out = await LLM(Settings(llm_provider="anthropic", **S), http).json("sys", "user", DayDraft, "day_plan")
    body = json.loads(route.calls[0].request.content)
    assert body["tool_choice"] == {"type": "tool", "name": "day_plan"}
    assert route.calls[0].request.headers["x-api-key"] == "k"
    assert out.items[0].start_time == "09:00"


@respx.mock
async def test_openai_compatible_repairs_invalid_output_once():
    bad = {"choices": [{"message": {"content": '{"items": []}'}}]}
    good = {"choices": [{"message": {"content": "```json\n" + json.dumps({"items": [ITEM, ITEM]}) + "\n```"}}]}
    route = respx.post("http://ollama/v1/chat/completions").mock(side_effect=[
        httpx.Response(200, json=bad), httpx.Response(200, json=good)])
    async with httpx.AsyncClient() as http:
        llm = LLM(Settings(llm_provider="openai", llm_base_url="http://ollama/v1", **S), http)
        out = await llm.json("sys", "user", DayDraft, "day_plan")
    assert len(out.items) == 2
    second = json.loads(route.calls[1].request.content)
    assert "previous answer was invalid" in second["messages"][1]["content"]
    assert second["response_format"]["type"] == "json_schema"


@respx.mock
async def test_llm_gives_up_after_client_error():
    respx.post("http://ollama/v1/chat/completions").respond(401, json={})
    async with httpx.AsyncClient() as http:
        llm = LLM(Settings(llm_provider="openai", llm_base_url="http://ollama/v1", **S), http)
        with pytest.raises(LLMError):
            await llm.json("sys", "user", DayDraft, "day_plan")


@respx.mock
async def test_weather_uses_archive_for_far_future_dates():
    route = respx.get("https://archive-api.open-meteo.com/v1/archive").respond(json={"daily": {
        "time": ["2026-03-02"], "weather_code": [61], "temperature_2m_max": [20.0],
        "temperature_2m_min": [10.0], "precipitation_sum": [3.2]}})
    async with httpx.AsyncClient() as http:
        out = await daily_weather(http, Settings(_env_file=None), 1, 2, date(2027, 3, 1), date(2027, 3, 1),
                                  today=date(2026, 12, 16))
    assert route.calls[0].request.url.params["start_date"] == "2026-03-02"
    w = out[date(2027, 3, 1)]
    assert w.summary == "Light rain" and w.source == "historical"


@respx.mock
async def test_weather_failure_is_graceful():
    respx.get("https://api.open-meteo.com/v1/forecast").mock(side_effect=httpx.ConnectTimeout("x"))
    async with httpx.AsyncClient() as http:
        out = await daily_weather(http, Settings(_env_file=None), 1, 2, date(2026, 12, 20), date(2026, 12, 21),
                                  today=date(2026, 12, 16))
    assert out == {}


def test_guide_trim_keeps_useful_sections():
    text = "Intro.\n== History ==\nOld stuff\n== See ==\nHawa Mahal\n=== Forts ===\nAmber\n== Go next ==\nAgra"
    out = trim(text)
    assert "Hawa Mahal" in out and "Amber" in out and "Old stuff" not in out and "Agra" not in out


def test_migrations_round_trip(tmp_path):
    from alembic import command

    from app.main import Config, Path  # reuse the same config wiring

    cfg = Config(str(Path("alembic.ini").resolve()))
    cfg.set_main_option("sqlalchemy.url", f"sqlite:///{tmp_path / 'm.db'}")
    cfg.attributes["configure_logger"] = False
    command.upgrade(cfg, "head")
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")


@respx.mock
async def test_place_check_falls_back_to_bounded_nominatim_when_photon_fails(tmp_path):
    from app.db import make_engine, make_sessionmaker
    from app.main import run_migrations

    url = f"sqlite:///{tmp_path / 'g.db'}"
    run_migrations(url)
    photon = respx.get("https://photon.komoot.io/api/").mock(return_value=httpx.Response(429))
    nominatim = respx.get("https://nominatim.openstreetmap.org/search").mock(
        return_value=httpx.Response(200, json=[{"lat": "26.92", "lon": "75.82"}]))
    jaipur = LatLng(lat=26.91, lng=75.79)
    async with httpx.AsyncClient() as http:
        geo = Geocoder(http, Settings(), make_sessionmaker(make_engine(url)))
        assert await geo.near("Hawa Mahal", jaipur) == LatLng(lat=26.92, lng=75.82)
        assert await geo.near("City Palace", jaipur) is not None
    assert photon.call_count == 1  # backed off after the first failure
    params = nominatim.calls[0].request.url.params
    assert params["bounded"] == "1" and len(params["viewbox"].split(",")) == 4



def test_drafted_lists_lose_repeats():
    from typing import Annotated

    from pydantic import BaseModel

    from app.schemas import _unique_clip

    class M(BaseModel):
        packing: Annotated[list[str], _unique_clip(3)]

    m = M(packing=["Sunscreen", "light jacket", "sunscreen ", "Light Jacket", "Hat", "Scarf"])
    assert m.packing == ["Sunscreen", "light jacket", "Hat"]


@respx.mock
async def test_place_photo_only_from_an_article_near_the_place():
    from app.schemas import LatLng
    from app.services.media import picture

    page = lambda i, title, lat, lng: {"index": i, "title": title, "fullurl": f"https://en.wikipedia.org/wiki/{title}",  # noqa: E731
                                       "thumbnail": {"source": f"https://upload.wikimedia.org/{title}.jpg"},
                                       "coordinates": [{"lat": lat, "lon": lng}]}
    respx.get("https://en.wikipedia.org/w/api.php").respond(json={"query": {"pages": [
        page(1, "Namesake_far_away", 40.7, -74.0), page(2, "Hawa_Mahal", 26.9239, 75.8267)]}})
    async with httpx.AsyncClient() as http:
        got = await picture(http, Settings(_env_file=None), "Hawa Mahal", LatLng(lat=26.92, lng=75.82))
        assert got and got.title == "Hawa_Mahal"
        assert await picture(http, Settings(_env_file=None), "Hawa Mahal", LatLng(lat=19.07, lng=72.87)) is None


@respx.mock
@pytest.mark.parametrize("status", [429, 401, 503])
async def test_llm_falls_back_on_quota(status):
    """A refused primary (quota, bad key, outage) hands the call to the next free provider."""
    primary = respx.post("https://gemini/v1/chat/completions").respond(status, json={})
    good = {"choices": [{"message": {"content": json.dumps({"items": [ITEM, ITEM]})}}]}
    backup = respx.post("https://groq/v1/chat/completions").respond(json=good)
    fallbacks = json.dumps([{"base_url": "https://groq/v1", "model": "llama", "api_key": "g"}])
    async with httpx.AsyncClient() as http:
        llm = LLM(Settings(llm_provider="openai", llm_base_url="https://gemini/v1",
                           llm_fallbacks=fallbacks, **S), http)
        out = await llm.json("sys", "user", DayDraft, "day_plan")
    assert len(out.items) == 2
    assert primary.call_count == 1  # no slow retries while a backup is available
    sent = json.loads(backup.calls[0].request.content)
    assert sent["model"] == "llama" and backup.calls[0].request.headers["authorization"] == "Bearer g"


@respx.mock
async def test_llm_falls_back_to_json_mode_when_schema_is_refused():
    """Groq's llama-3.3 and others answer 400 to response_format json_schema: ask for plain JSON."""
    good = {"choices": [{"message": {"content": json.dumps({"items": [ITEM, ITEM]})}}]}
    route = respx.post("https://groq/v1/chat/completions").mock(side_effect=[
        httpx.Response(400, json={"error": {"message": "This model does not support response format `json_schema`"}}),
        httpx.Response(200, json=good)])
    async with httpx.AsyncClient() as http:
        llm = LLM(Settings(llm_provider="openai", llm_base_url="https://groq/v1", **S), http)
        out = await llm.json("sys", "user", DayDraft, "day_plan")
    assert len(out.items) == 2
    retry = json.loads(route.calls[1].request.content)
    assert retry["response_format"] == {"type": "json_object"}
    assert '"items"' in retry["messages"][0]["content"]  # the schema moves into the prompt


@respx.mock
async def test_llm_reports_quota_when_backup_also_fails(monkeypatch):
    """Primary out of quota and the backup broken: say quota, and keep each provider's reason."""
    async def no_sleep(s):
        pass
    monkeypatch.setattr("app.services.llm.asyncio.sleep", no_sleep)
    respx.post("https://gemini/v1/chat/completions").respond(429, json={})
    respx.post("https://groq/v1/chat/completions").respond(401, json={"error": {"message": "Invalid API Key"}})
    fallbacks = json.dumps([{"base_url": "https://groq/v1", "model": "llama", "api_key": "g"}])
    async with httpx.AsyncClient() as http:
        llm = LLM(Settings(llm_provider="openai", llm_base_url="https://gemini/v1",
                           llm_fallbacks=fallbacks, **S), http)
        with pytest.raises(LLMQuotaError) as err:
            await llm.json("sys", "user", DayDraft, "day_plan")
    assert "Invalid API Key" in str(err.value) and "m:" in str(err.value)


@respx.mock
async def test_bad_key_is_not_retried_in_json_mode():
    """A 400 for a bad key is not a schema refusal: fail fast instead of sending it twice."""
    route = respx.post("https://gemini/v1/chat/completions").respond(
        400, json=[{"error": {"code": 400, "message": "Please pass a valid API key"}}])
    async with httpx.AsyncClient() as http:
        llm = LLM(Settings(llm_provider="openai", llm_base_url="https://gemini/v1", **S), http)
        with pytest.raises(LLMError):
            await llm.json("sys", "user", DayDraft, "day_plan")
    assert route.call_count == 1


@respx.mock
async def test_gpt_oss_reasons_briefly():
    """gpt-oss spends thousands of hidden tokens thinking; Groq's free tier allows 8000 a minute."""
    good = {"choices": [{"message": {"content": json.dumps({"items": [ITEM, ITEM]})}}]}
    route = respx.post("https://groq/v1/chat/completions").respond(json=good)
    async with httpx.AsyncClient() as http:
        llm = LLM(Settings(llm_provider="openai", llm_base_url="https://groq/v1",
                           **{**S, "llm_model": "openai/gpt-oss-120b"}), http)
        await llm.json("sys", "user", DayDraft, "day_plan")
    assert json.loads(route.calls[0].request.content)["reasoning_effort"] == "low"


@respx.mock
async def test_llm_waits_out_a_per_minute_limit_on_every_provider(monkeypatch):
    """Both providers rate-limited: wait and go round again instead of failing the trip."""
    waits = []

    async def no_sleep(s):
        waits.append(s)
    monkeypatch.setattr("app.services.llm.asyncio.sleep", no_sleep)
    good = {"choices": [{"message": {"content": json.dumps({"items": [ITEM, ITEM]})}}]}
    primary = respx.post("https://gemini/v1/chat/completions").mock(
        side_effect=[httpx.Response(429, json={}), httpx.Response(200, json=good)])
    respx.post("https://groq/v1/chat/completions").respond(429, json={})
    fallbacks = json.dumps([{"base_url": "https://groq/v1", "model": "llama", "api_key": "g"}])
    async with httpx.AsyncClient() as http:
        llm = LLM(Settings(llm_provider="openai", llm_base_url="https://gemini/v1",
                           llm_fallbacks=fallbacks, **S), http)
        out = await llm.json("sys", "user", DayDraft, "day_plan")
    assert len(out.items) == 2 and primary.call_count == 2
    assert 31 in waits  # no hint: the default wait, plus a second of slack


@respx.mock
async def test_llm_uses_the_providers_retry_hint_and_skips_waiting_on_daily_limits(monkeypatch):
    waits = []

    async def no_sleep(s):
        waits.append(s)
    monkeypatch.setattr("app.services.llm.asyncio.sleep", no_sleep)
    good = {"choices": [{"message": {"content": json.dumps({"items": [ITEM, ITEM]})}}]}
    minute = {"error": {"message": "You exceeded your current quota. Please retry in 12.5s."}}
    respx.post("https://gemini/v1/chat/completions").mock(
        side_effect=[httpx.Response(429, json=minute), httpx.Response(200, json=good)])
    async with httpx.AsyncClient() as http:
        llm = LLM(Settings(llm_provider="openai", llm_base_url="https://gemini/v1", **S), http)
        await llm.json("sys", "user", DayDraft, "day_plan")
    assert waits == [12.5]

    waits.clear()
    daily = {"error": {"message": "Quota exceeded for GenerateRequestsPerDayPerProjectPerModel-FreeTier"}}
    respx.post("https://gemini/v1/chat/completions").mock(return_value=httpx.Response(429, json=daily))
    async with httpx.AsyncClient() as http:
        llm = LLM(Settings(llm_provider="openai", llm_base_url="https://gemini/v1", **S), http)
        with pytest.raises(LLMQuotaError) as err:
            await llm.json("sys", "user", DayDraft, "day_plan")
    assert err.value.daily and waits == []  # waiting a minute can't fix a daily limit
