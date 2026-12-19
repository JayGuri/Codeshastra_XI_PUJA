"""Generation and refinement pipeline. See ARCHITECTURE.md §7."""

import asyncio
import contextlib
import logging
import re
import unicodedata
from datetime import timedelta
from difflib import SequenceMatcher

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from ..config import Settings
from ..models import Trip, TripVersion
from ..schemas import (
    BudgetBreakdown,
    BudgetSummary,
    ChangedDayDraft,
    Day,
    DayDraft,
    DayOutlineDraft,
    GettingThere,
    Item,
    ItemDraft,
    Itinerary,
    Lodging,
    OutlineDraft,
    Place,
    Progress,
    RefinementDraft,
    Source,
    TripRequest,
)
from . import prompts
from .geo import Geocoder, GeoUnavailable
from .guide import fetch_guide
from .llm import LLM, LLMError, LLMQuotaError
from .media import picture
from .weather import daily_weather

log = logging.getLogger("puja.planner")


class PlanningError(Exception):
    """A failure whose message is safe to show to the traveller."""


# ── Pure helpers (unit-tested) ─────────────────────────────────────────────────


def _minutes(hhmm: str) -> int:
    h, m = hhmm.split(":")
    return int(h) * 60 + int(m)


def _hhmm(minutes: int) -> str:
    minutes = min(minutes, 23 * 60 + 45)
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


def place_key(name: str) -> str:
    """'Café Chocolatti, Calangute' and 'Cafe Chocolatti, Anjuna' are one place: drop the area after
    the comma, accents, punctuation and a leading 'the'."""
    s = unicodedata.normalize("NFKD", name.split(",")[0]).encode("ascii", "ignore").decode().lower()
    s = " ".join(re.sub(r"[^a-z0-9]+", " ", s).split())
    return s.removeprefix("the ")


def same_place(a: str, b: str) -> bool:
    """Exact after normalising, one name extending the other ('Fat Fish' / 'Fat Fish Goa'), or a
    near spelling ('Club Cabana' / 'Club Cubana')."""
    a, b = place_key(a), place_key(b)
    return (a == b or a.startswith(b + " ") or b.startswith(a + " ")
            or SequenceMatcher(None, a, b).ratio() >= 0.85)


def repeated_items(drafts: list[ItemDraft], used: list[str], stays: list[str]) -> list[ItemDraft]:
    """Items that revisit a place from another day or earlier today. Transport, rest and the group's
    own lodging (breakfast at the hotel every morning) may repeat."""
    seen, out = list(used), []
    for d in drafts:
        if d.category in ("transport", "rest") or any(same_place(d.place_name, s) for s in stays):
            continue
        if any(same_place(d.place_name, s) for s in seen):
            out.append(d)
        else:
            seen.append(d.place_name)
    return out


def _named_meal(d: ItemDraft) -> ItemDraft:
    """A meal's title names where it is ('Hearty Breakfast' becomes 'Breakfast at Cafe X')."""
    place = d.place_name.split(",")[0].strip()
    if d.category != "food" or place_key(place) in place_key(d.title):
        return d
    m = _minutes(d.start_time)
    meal = "Breakfast" if m < 11 * 60 else "Lunch" if m < 16 * 60 else "Dinner"
    return d.model_copy(update={"title": f"{meal} at {place}"[:100]})


def build_items(day_no: int, drafts: list[ItemDraft], used: list[str] = (), stays: list[str] = ()) -> list[Item]:
    """Drop repeated places, name every meal's venue, sort by time and push overlapping items later
    so the schedule is feasible."""
    dupes = repeated_items(drafts, list(used), list(stays))
    unique = [_named_meal(d) for d in drafts if not any(d is x for x in dupes)]
    ordered = sorted(unique, key=lambda d: _minutes(d.start_time))
    items, cursor = [], 0
    for i, d in enumerate(ordered, 1):
        start = max(_minutes(d.start_time), cursor)
        cursor = start + d.duration_minutes
        items.append(Item(id=f"d{day_no}-{i}", start_time=_hhmm(start), **d.model_dump(
            exclude={"start_time"})))
    return items


def compute_budget(req: TripRequest, days: list[Day], lodging: list[Lodging],
                   getting_there: GettingThere | None) -> BudgetSummary:
    n = req.travelers
    sums = {"transport": 0.0, "food": 0.0, "activities": 0.0, "other": 0.0}
    bucket = {"transport": "transport", "food": "food", "sight": "activities",
              "activity": "activities", "nightlife": "activities", "shopping": "other",
              "rest": "other"}
    for d in days:
        for it in d.items:
            sums[bucket[it.category]] += it.est_cost_per_person * n
    if getting_there:
        sums["transport"] += getting_there.est_cost_per_person * n
    lodging_total = (lodging[0].est_cost_per_night * req.nights) if lodging else 0.0
    breakdown = BudgetBreakdown(lodging=round(lodging_total), **{k: round(v) for k, v in sums.items()})
    total = float(sum(breakdown.model_dump().values()))
    return BudgetSummary(
        currency=req.currency, total_budget=req.budget, estimated_total=total,
        status="over" if total > req.budget else "under", breakdown=breakdown,
        per_person=round(total / n),
    )


def collect_warnings(itin_days: list[Day], lodging: list[Lodging], budget: BudgetSummary,
                     extra: list[str]) -> list[str]:
    warnings = list(extra)
    places = [i for d in itin_days for i in d.items if i.category != "transport"]
    unverified = sum(not i.verified and i.location is None and not i.unchecked for i in places)
    unchecked = sum(i.unchecked for i in places)
    if unchecked:
        warnings.append(f"The map service was unavailable, so {unchecked} place{'s' if unchecked != 1 else ''} "
                        "could not be checked.")
    first_day: dict[str, int] = {}
    repeats = set()
    for d in itin_days:
        for i in d.items:
            key = i.place_name.strip().lower()
            if i.category in ("sight", "activity") and first_day.setdefault(key, d.day) != d.day:
                repeats.add(i.place_name)
    if repeats:
        warnings.append(f"Visited on more than one day: {', '.join(sorted(repeats))}. Ask the planner to swap them.")
    if unverified:
        warnings.append(f"{unverified} place{'s' if unverified != 1 else ''} could not be found "
                        "on the map near the destination — double-check before you go.")
    if budget.status == "over":
        over = budget.estimated_total - budget.total_budget
        warnings.append(f"Estimated cost is {over:,.0f} {budget.currency} over your budget. "
                        "Ask the planner to make it cheaper.")
    return warnings


def normalise_outline(plan: OutlineDraft, req: TripRequest) -> OutlineDraft:
    """Exactly one outline entry per trip day, numbered 1..N, whatever the model returned."""
    by_day = {d.day: d for d in plan.days}
    days = [by_day.get(n) or DayOutlineDraft(day=n, theme=f"Explore {req.destination}",
                                             area=req.destination)
            for n in range(1, req.days + 1)]
    return plan.model_copy(update={"days": days})


# ── Pipeline ───────────────────────────────────────────────────────────────────


class Planner:
    def __init__(self, llm: LLM | None, geo: Geocoder, http: httpx.AsyncClient,
                 settings: Settings, sm: sessionmaker[Session]):
        self.llm, self.geo, self.http, self.s, self.sm = llm, geo, http, settings, sm

    def _update(self, trip_id: str, **fields) -> None:
        with self.sm() as db:
            trip = db.get(Trip, trip_id)
            if trip is None:  # deleted while generating
                raise asyncio.CancelledError
            for k, v in fields.items():
                setattr(trip, k, v)
            db.commit()

    def _progress(self, trip_id: str, stage: str, message: str, done: int = 0, total: int = 0):
        self._update(trip_id, progress=Progress(stage=stage, message=message,
                                                completed_days=done, total_days=total).model_dump())

    async def generate(self, trip_id: str) -> None:
        with self.sm() as db:
            req = TripRequest.model_validate(db.get(Trip, trip_id).request)
        try:
            itinerary = await self._plan(trip_id, req)
            with self.sm() as db:
                trip = db.get(Trip, trip_id)
                if trip is None:
                    return
                number = (db.scalar(select(TripVersion.number).where(TripVersion.trip_id == trip_id)
                                    .order_by(TripVersion.number.desc()).limit(1)) or 0) + 1
                db.add(TripVersion(trip_id=trip_id, number=number, source="generated",
                                   itinerary=itinerary.model_dump(mode="json"),
                                   summary="Original plan"))
                trip.title, trip.status, trip.current_version, trip.error = (
                    itinerary.title, "ready", number, None)
                trip.progress = Progress(stage="done", message="Your plan is ready",
                                         completed_days=req.days, total_days=req.days).model_dump()
                db.commit()
        except asyncio.CancelledError:
            log.info("generation for %s cancelled", trip_id)
        except Exception as exc:
            if isinstance(exc, PlanningError):
                message = str(exc)
            elif isinstance(exc, LLMQuotaError):
                log.warning("generation %s: llm quota: %s", trip_id, exc)
                message = ("The AI planner has reached its daily limit. Please try again tomorrow."
                           if exc.daily else
                           "The AI planner is busy right now. Please press retry in a minute.")
            elif isinstance(exc, LLMError):
                log.warning("generation %s: llm error: %s", trip_id, exc)
                message = "The AI planner couldn't produce a valid plan. Please try again."
            else:
                log.exception("generation %s failed", trip_id)
                message = "Something went wrong while planning. Please try again."
            with contextlib.suppress(asyncio.CancelledError):
                self._update(trip_id, status="failed", error=message,
                             progress=Progress(stage="failed", message=message).model_dump())

    async def _plan(self, trip_id: str, req: TripRequest) -> Itinerary:
        if self.llm is None:
            raise PlanningError("No AI provider is configured on this server.")
        self._progress(trip_id, "locating", f"Finding {req.destination} on the map")
        dest, origin = await self.geo.city(req.destination), await self.geo.city(req.origin)
        if dest is None:
            raise PlanningError(f"We couldn't find “{req.destination}” on the map. "
                                "Check the spelling or try a nearby city.")
        if origin is None:
            raise PlanningError(f"We couldn't find “{req.origin}” on the map. "
                                "Check the spelling or try a nearby city.")

        self._progress(trip_id, "researching", "Checking the weather and reading the travel guide")
        weather, guide = await asyncio.gather(
            daily_weather(self.http, self.s, dest.lat, dest.lng, req.start_date, req.end_date),
            fetch_guide(self.http, self.s, dest.name),
        )
        guide_text = guide[0] if guide else None
        notes = []
        if not weather:
            notes.append("Weather data was unavailable for these dates.")
        if not guide:
            notes.append("No travel guide was found for this destination, so suggestions rely "
                         "on the AI's own knowledge — verify details.")

        self._progress(trip_id, "outlining", "Sketching the shape of your trip")
        plan = normalise_outline(
            await self.llm.json(prompts.SYSTEM, prompts.outline(req, dest.country, guide_text,
                                                                 weather), OutlineDraft, "outline"),
            req)

        lodging_cost = plan.lodging[0].est_cost_per_night * req.nights if plan.lodging else 0
        travel_cost = (plan.getting_there.est_cost_per_person * req.travelers
                       if plan.getting_there else 0)
        daily_spend = max(req.budget - lodging_cost - travel_cost, req.budget * 0.2) / (
            req.days * req.travelers)

        total, done = req.days, 0
        self._progress(trip_id, "planning_days", f"Planning day 1 of {total}", 0, total)
        slots = asyncio.Semaphore(self.s.llm_concurrency)

        used: list[str] = []  # with concurrency 1 each day sees every earlier day's places
        stays = [ld.name for ld in plan.lodging]

        async def plan_day(n: int) -> DayDraft:
            nonlocal done
            date_n = req.start_date + timedelta(days=n - 1)
            async with slots:
                prompt = prompts.day(req, dest.country, plan, n, weather.get(date_n), guide_text,
                                     daily_spend, list(used))
                draft = await self.llm.json(prompts.SYSTEM, prompt, DayDraft, "day_plan")
                # only clashes with earlier days are worth another call; same-day doubles are just dropped
                dupes = [d for d in repeated_items(draft.items, used, stays)
                         if any(same_place(d.place_name, u) for u in used)]
                if dupes:  # one more try with the clash spelled out; leftovers are dropped later
                    log.info("day %d repeated %s; asking again", n, [d.place_name for d in dupes])
                    draft = await self.llm.json(prompts.SYSTEM, prompt + prompts.no_repeats(dupes), DayDraft,
                                                "day_plan")
                for i in draft.items:
                    if (i.category not in ("transport", "rest") and not repeated_items([i], used, stays)
                            and not any(same_place(i.place_name, s) for s in stays)):
                        used.append(i.place_name)
            done += 1
            self._progress(trip_id, "planning_days", f"Planned {done} of {total} days", done, total)
            return draft

        day_drafts = await asyncio.gather(*(plan_day(n) for n in range(1, total + 1)))
        days, seen = [], []  # last line of defence: drop anything still repeated across days
        for o, dd in zip(plan.days, day_drafts, strict=True):
            items = build_items(o.day, dd.items, seen, stays)
            seen += [i.place_name for i in items if i.category not in ("transport", "rest")]
            days.append(Day(day=o.day, date=req.start_date + timedelta(days=o.day - 1), theme=o.theme,
                            area=o.area, weather=weather.get(req.start_date + timedelta(days=o.day - 1)),
                            items=items))

        self._progress(trip_id, "verifying", "Checking every place on the map and finding photos", total, total)
        days, lodging, cover = await asyncio.gather(
            self.verify_days(days, dest), self._verify_lodging(plan, dest),
            picture(self.http, self.s, dest.name, dest, radius_km=40))

        self._progress(trip_id, "finalizing", "Adding up the budget", total, total)
        getting_there = GettingThere(**plan.getting_there.model_dump()) if plan.getting_there else None
        budget = compute_budget(req, days, lodging, getting_there)
        sources = [Source(label="Map data © OpenStreetMap contributors",
                          url="https://www.openstreetmap.org/copyright")]
        if weather:
            sources.append(Source(label="Weather: Open-Meteo", url="https://open-meteo.com"))
        if guide:
            sources.append(Source(label=f"Wikivoyage: {dest.name} (CC BY-SA)", url=guide[1]))
        return Itinerary(
            title=plan.title, summary=plan.summary, origin=origin, destination=dest,
            start_date=req.start_date, end_date=req.end_date, travelers=req.travelers,
            currency=req.currency, getting_there=getting_there, days=days, lodging=lodging,
            budget=budget, tips=plan.tips, packing=plan.packing,
            warnings=collect_warnings(days, lodging, budget, notes), sources=sources, cover=cover,
        )

    async def verify_days(self, days: list[Day], dest: Place) -> list[Day]:
        async def check(item: Item) -> Item:
            if item.category == "transport" or item.verified:
                return item
            try:
                loc = await self.geo.near(item.place_name, dest)
            except GeoUnavailable:
                return item.model_copy(update={"unchecked": True})
            image = await picture(self.http, self.s, item.place_name, loc) if loc else None
            return item.model_copy(update={"location": loc, "verified": loc is not None, "unchecked": False,
                                           "image": image})

        out = []
        for d in days:
            items = await asyncio.gather(*(check(i) for i in d.items))
            out.append(d.model_copy(update={"items": list(items)}))
        return out

    async def _verify_lodging(self, plan: OutlineDraft, dest: Place) -> list[Lodging]:
        async def check(ld) -> Lodging:
            try:
                loc = await self.geo.near(ld.name, dest)
            except GeoUnavailable:
                loc = None
            return Lodging(**ld.model_dump(), location=loc, verified=loc is not None)

        return list(await asyncio.gather(*(check(ld) for ld in plan.lodging)))

    # ── Refinement ────────────────────────────────────────────────────────────

    async def refine(self, req: TripRequest, itin: Itinerary, message: str,
                     history: list[tuple[str, str]]) -> tuple[str, Itinerary | None]:
        if self.llm is None:
            raise PlanningError("No AI provider is configured on this server.")
        draft = await self.llm.json(prompts.SYSTEM, prompts.refine(req, itin, message, history),
                                    RefinementDraft, "refinement")
        changes: dict[int, ChangedDayDraft] = {
            c.day: c for c in draft.changed_days if 1 <= c.day <= len(itin.days)}
        if not changes:
            return draft.reply, None
        new_days = [
            d.model_copy(update={"theme": changes[d.day].theme, "area": changes[d.day].area,
                                 "items": build_items(d.day, changes[d.day].items)})
            if d.day in changes else d
            for d in itin.days
        ]
        new_days = await self.verify_days(new_days, itin.destination)
        budget = compute_budget(req, new_days, itin.lodging, itin.getting_there)
        base_notes = [w for w in itin.warnings
                      if not (w.endswith("double-check before you go.") or "over your budget" in w
                              or w.startswith(("The map service", "Visited on more than one day")))]
        updated = itin.model_copy(update={
            "days": new_days, "budget": budget,
            "warnings": collect_warnings(new_days, itin.lodging, budget, base_notes)})
        return draft.reply, updated


def changed_day_numbers(old: Itinerary, new: Itinerary) -> list[int]:
    return [a.day for a, b in zip(old.days, new.days, strict=True) if a != b]

