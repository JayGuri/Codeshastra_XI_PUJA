"""Run the real planning pipeline over evals/cases.json and score each plan.

    python -m evals.run [--only name] [--out evals/reports]

Uses the LLM configured in the environment and the live geocoding/weather/guide services.
Metrics (all computed by code, never by a model):
  valid            pipeline produced an itinerary
  days_ok          one day per trip day, dates in order
  verified_rate    share of non-transport places found on the map near the destination
  unchecked        places the map service could not check (excluded from verified_rate)
  repeat_sights    sights/activities scheduled on more than one day
  budget_ratio     estimated total / budget (≤ 1.0 is within budget)
  meals_per_day    food items per day (≥ 2 expected)
  keyword_hit      a case-specific keyword (e.g. "veg" for a vegetarian) appears in the plan
  seconds          wall-clock time
"""

import argparse
import asyncio
import json
import time
from datetime import date, timedelta
from pathlib import Path

import httpx

from app.config import get_settings
from app.db import make_engine, make_sessionmaker
from app.main import run_migrations
from app.models import Trip, TripVersion, User
from app.schemas import Itinerary, TripRequest
from app.services.geo import Geocoder
from app.services.llm import LLM
from app.services.planner import Planner


def score(itin: Itinerary, req: TripRequest, keywords: list[str]) -> dict:
    places = [i for d in itin.days for i in d.items if i.category != "transport"]
    checked = [i for i in places if not i.unchecked]
    seen, repeats = {}, set()
    for d in itin.days:
        for i in d.items:
            if i.category in ("sight", "activity") and seen.setdefault(i.place_name.lower(), d.day) != d.day:
                repeats.add(i.place_name)
    text = json.dumps(itin.model_dump(mode="json")).lower()
    return {
        "days_ok": len(itin.days) == req.days and all(
            d.date == req.start_date + timedelta(days=n) for n, d in enumerate(itin.days)),
        "verified_rate": round(sum(i.verified for i in checked) / len(checked), 2) if checked else None,
        "unchecked": len(places) - len(checked),
        "repeat_sights": len(repeats),
        "budget_ratio": round(itin.budget.estimated_total / itin.budget.total_budget, 2),
        "meals_per_day": round(sum(i.category == "food" for i in places) / len(itin.days), 1),
        "keyword_hit": all(k in text for k in keywords),
    }


async def main(only: str | None, out: Path) -> None:
    s = get_settings()
    db_path = out / "eval.db"
    out.mkdir(parents=True, exist_ok=True)
    url = f"sqlite:///{db_path}"
    run_migrations(url)
    sm = make_sessionmaker(make_engine(url))
    cases = json.loads(Path(__file__).with_name("cases.json").read_text())
    start = date.today() + timedelta(days=60)
    results = []
    async with httpx.AsyncClient(headers={"User-Agent": s.http_user_agent}, timeout=s.http_timeout_s,
                                 follow_redirects=True) as http:
        planner = Planner(LLM(s, http), Geocoder(http, s, sm), http, s, sm)
        with sm() as db:
            user = db.query(User).first() or User(email="eval@local", name="Eval", password_hash="-")
            db.add(user)
            db.commit()
        for c in cases:
            if only and c["name"] != only:
                continue
            req = TripRequest(origin=c["origin"], destination=c["destination"], start_date=start,
                              end_date=start + timedelta(days=c["days"] - 1), travelers=c["travelers"],
                              group_type=c["group_type"], budget_tier=c["budget_tier"], budget=c["budget"],
                              currency=c["currency"], interests=c["interests"], notes=c["notes"])
            with sm() as db:
                trip = Trip(owner_id=user.id, title=c["name"], request=req.model_dump(mode="json"), progress={})
                db.add(trip)
                db.commit()
                trip_id = trip.id
            t0 = time.monotonic()
            await planner.generate(trip_id)
            row = {"case": c["name"], "seconds": round(time.monotonic() - t0)}
            with sm() as db:
                trip = db.get(Trip, trip_id)
                v = db.query(TripVersion).filter_by(trip_id=trip_id).first()
                if v is None:
                    row.update(valid=False, error=trip.error)
                else:
                    row.update(valid=True, **score(Itinerary.model_validate(v.itinerary), req, c["expect_keywords"]))
            print(json.dumps(row), flush=True)
            results.append(row)
    stamp = time.strftime("%Y%m%d-%H%M%S")
    (out / f"{stamp}.json").write_text(json.dumps({"model": s.llm_model, "results": results}, indent=2))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--only")
    ap.add_argument("--out", type=Path, default=Path("evals/reports"))
    a = ap.parse_args()
    asyncio.run(main(a.only, a.out))
