"""Pydantic models: the API contract and the itinerary format.

Everything the frontend sees is defined here; its TypeScript types are generated from the
OpenAPI document these models produce. The `*Draft` models at the bottom are what the LLM is
asked to return; code turns drafts into the public `Itinerary`.
"""

from __future__ import annotations

import re
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, BeforeValidator, ConfigDict, EmailStr, Field, model_validator

GroupType = Literal["solo", "couple", "family", "friends"]
BudgetTier = Literal["budget", "comfort", "luxury"]
Pace = Literal["relaxed", "balanced", "packed"]
Category = Literal["sight", "food", "activity", "transport", "shopping", "nightlife", "rest"]
TravelMode = Literal["flight", "train", "bus", "car", "ferry", "other"]
TripStatus = Literal["generating", "ready", "failed"]
Stage = Literal[
    "queued", "locating", "researching", "outlining", "planning_days", "verifying",
    "finalizing", "done", "failed",
]
VersionSource = Literal["generated", "refined", "restored", "cloned"]

HHMM = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
Money = Annotated[float, Field(ge=0, le=100_000_000)]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


# ── Errors ─────────────────────────────────────────────────────────────────────


class ErrorBody(BaseModel):
    code: str
    message: str
    details: object | None = None


class ErrorResponse(BaseModel):
    error: ErrorBody


# ── Auth ───────────────────────────────────────────────────────────────────────


class RegisterIn(Strict):
    email: EmailStr
    name: str = Field(min_length=1, max_length=60)
    password: str = Field(min_length=8, max_length=128)


class LoginIn(Strict):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class UserOut(BaseModel):
    id: str
    email: str
    name: str
    created_at: datetime


# ── Meta ───────────────────────────────────────────────────────────────────────


class Limits(BaseModel):
    max_trip_days: int
    max_travelers: int
    max_days_ahead: int
    generations_per_day: int
    refinements_per_day: int


class MetaOut(BaseModel):
    llm_configured: bool
    llm_provider: str | None
    llm_model: str | None
    google_auth: bool = False
    interests: list[str]
    currencies: list[str]
    limits: Limits


# ── Trip request ───────────────────────────────────────────────────────────────


class TripRequest(Strict):
    origin: str = Field(min_length=2, max_length=120, examples=["Mumbai"])
    destination: str = Field(min_length=2, max_length=120, examples=["Jaipur"])
    start_date: date
    end_date: date
    travelers: int = Field(ge=1, le=20)
    group_type: GroupType
    budget_tier: BudgetTier
    budget: float = Field(gt=0, le=100_000_000, description="Total budget for the whole group")
    currency: str = Field(default="INR", pattern=r"^[A-Z]{3}$")
    pace: Pace = "balanced"
    interests: list[Annotated[str, Field(min_length=2, max_length=40)]] = Field(
        min_length=1, max_length=8
    )
    notes: str = Field(default="", max_length=1000,
                       description="Requirements the plan must follow: who is going, diets, likes, dislikes")

    @model_validator(mode="after")
    def _dates_in_order(self) -> TripRequest:
        if self.end_date < self.start_date:
            raise ValueError("end_date must be on or after start_date")
        return self

    @property
    def days(self) -> int:
        return (self.end_date - self.start_date).days + 1

    @property
    def nights(self) -> int:
        return max(self.days - 1, 0)


# ── Itinerary (public) ─────────────────────────────────────────────────────────


class LatLng(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)


class Place(LatLng):
    name: str
    country: str | None = None


class Weather(BaseModel):
    summary: str
    temp_min_c: float | None
    temp_max_c: float | None
    precip_mm: float | None
    source: Literal["forecast", "historical"]


class Picture(BaseModel):
    """A Wikipedia lead image; `page_url` credits the article it came from."""

    url: str
    page_url: str
    title: str


class Item(BaseModel):
    id: str
    start_time: str
    duration_minutes: int
    title: str
    place_name: str
    category: Category
    description: str
    est_cost_per_person: float
    location: LatLng | None = None
    verified: bool = False
    unchecked: bool = Field(default=False, description="Map service was unavailable; existence not checked")
    tip: str = ""
    getting_here: str = ""
    image: Picture | None = None


class Day(BaseModel):
    day: int
    date: date
    theme: str
    area: str
    weather: Weather | None = None
    items: list[Item]


class Lodging(BaseModel):
    name: str
    area: str
    est_cost_per_night: float
    why: str
    location: LatLng | None = None
    verified: bool = False


class GettingThere(BaseModel):
    mode: TravelMode
    summary: str
    est_cost_per_person: float = Field(description="Round trip, per person")
    duration_hours: float | None = None


class BudgetBreakdown(BaseModel):
    transport: float
    lodging: float
    food: float
    activities: float
    other: float


class BudgetSummary(BaseModel):
    currency: str
    total_budget: float
    estimated_total: float
    status: Literal["under", "over"]
    breakdown: BudgetBreakdown
    per_person: float


class Source(BaseModel):
    label: str
    url: str


class Itinerary(BaseModel):
    title: str
    summary: str
    origin: Place
    destination: Place
    start_date: date
    end_date: date
    travelers: int
    currency: str
    getting_there: GettingThere | None
    days: list[Day]
    lodging: list[Lodging]
    budget: BudgetSummary
    tips: list[str]
    packing: list[str]
    warnings: list[str]
    sources: list[Source]
    cover: Picture | None = None


# ── Trips ──────────────────────────────────────────────────────────────────────


class Progress(BaseModel):
    stage: Stage = "queued"
    message: str = "Waiting to start"
    completed_days: int = 0
    total_days: int = 0


class TripSummary(BaseModel):
    id: str
    title: str
    status: TripStatus
    origin: str
    destination: str
    start_date: date
    end_date: date
    travelers: int
    created_at: datetime
    updated_at: datetime
    cover: Picture | None = None


class TripOut(TripSummary):
    request: TripRequest
    progress: Progress
    error: str | None
    itinerary: Itinerary | None
    version: int | None
    share_id: str | None
    listing_id: str | None


class TripPatch(Strict):
    title: str | None = Field(default=None, min_length=1, max_length=120)
    shared: bool | None = None


class MessageIn(Strict):
    content: str = Field(min_length=1, max_length=1000)


class MessageOut(BaseModel):
    id: str
    role: Literal["user", "assistant"]
    content: str
    version: int | None
    created_at: datetime


class RefineOut(BaseModel):
    user_message: MessageOut
    assistant_message: MessageOut
    changed: bool
    trip: TripOut


class VersionOut(BaseModel):
    number: int
    source: VersionSource
    summary: str
    created_at: datetime
    is_current: bool


class SharedTripOut(BaseModel):
    title: str
    owner_name: str
    itinerary: Itinerary
    updated_at: datetime


# ── Community ──────────────────────────────────────────────────────────────────


class ListingIn(Strict):
    trip_id: str
    title: str = Field(min_length=3, max_length=120)
    description: str = Field(min_length=10, max_length=1000)
    capacity: int = Field(ge=2, le=50, description="Total seats including the organizer")
    price_per_person: float = Field(ge=0, le=10_000_000)


class Organizer(BaseModel):
    id: str
    name: str


class ListingOut(BaseModel):
    id: str
    trip_id: str
    title: str
    description: str
    organizer: Organizer
    destination: str
    country: str | None
    start_date: date
    end_date: date
    days: int
    group_type: GroupType
    budget_tier: BudgetTier
    capacity: int
    seats_taken: int
    price_per_person: float
    currency: str
    status: Literal["open", "full", "departed"]
    joined: bool
    is_organizer: bool
    created_at: datetime
    cover: Picture | None = None


class ListingDetail(ListingOut):
    itinerary: Itinerary
    members: list[Organizer] | None = Field(
        default=None, description="Only visible to the organizer"
    )


class ListingPage(BaseModel):
    items: list[ListingOut]
    total: int
    page: int
    page_size: int


# ── Journal ────────────────────────────────────────────────────────────────────


class EntryIn(Strict):
    place_name: str = Field(min_length=2, max_length=120)
    note: str = Field(default="", max_length=2000)
    visited_on: date | None = None


class EntryPatch(Strict):
    place_name: str | None = Field(default=None, min_length=2, max_length=120)
    note: str | None = Field(default=None, max_length=2000)
    visited_on: date | None = None


class PhotoOut(BaseModel):
    id: str
    url: str
    width: int
    height: int


class EntryOut(BaseModel):
    id: str
    trip_id: str
    place_name: str
    location: LatLng | None
    note: str
    visited_on: date | None
    photos: list[PhotoOut]
    created_at: datetime


# ── LLM drafts (what the model returns; never exposed directly) ────────────────
# Lenient on purpose: extra keys are ignored, long text and lists are clipped and "₹1,200"
# parses as 1200. A cosmetic slip should not cost a retry; a structural one still fails.


def _clip(n: int):
    return BeforeValidator(lambda v: v[:n] if isinstance(v, str | list) else v)


def _unique_clip(n: int):
    """Drop repeated strings (models repeat list items), ignoring case, then keep the first n."""
    def run(v: object) -> object:
        if not isinstance(v, list):
            return v
        seen: set[str] = set()
        out = [x for x in v if not isinstance(x, str) or not (x.strip().lower() in seen or seen.add(x.strip().lower()))]
        return out[:n]
    return BeforeValidator(run)


def _money(v: object) -> object:
    if isinstance(v, str):
        digits = re.sub(r"[^\d.]", "", v.replace(",", ""))
        return float(digits) if digits else 0.0
    return v


def _hhmm(v: object) -> object:
    if not isinstance(v, str):
        return v
    v = v.strip().upper()
    m = re.match(r"^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$", v)
    if not m:
        raise ValueError("start_time must be HH:MM (24-hour)")
    h, mins, ampm = int(m.group(1)), int(m.group(2) or 0), m.group(3)
    if ampm == "PM" and h < 12:
        h += 12
    if ampm == "AM" and h == 12:
        h = 0
    out = f"{h:02d}:{mins:02d}"
    if not HHMM.match(out):
        raise ValueError("start_time must be HH:MM (24-hour)")
    return out


Text = lambda n: Annotated[str, _clip(n)]  # noqa: E731
Cost = Annotated[float, BeforeValidator(_money), Field(ge=0, le=100_000_000)]


class Draft(BaseModel):
    model_config = ConfigDict(extra="ignore", str_strip_whitespace=True)


class LodgingDraft(Draft):
    name: Text(120)
    area: Text(120)
    est_cost_per_night: Cost = Field(description="Whole group, per night")
    why: Text(300)


class GettingThereDraft(Draft):
    mode: TravelMode
    summary: Text(400)
    est_cost_per_person: Cost = Field(description="Round trip, per person")
    duration_hours: float | None = Field(default=None, ge=0, le=200)


class DayOutlineDraft(Draft):
    day: int = Field(ge=1)
    theme: Text(80)
    area: Text(120)


class OutlineDraft(Draft):
    title: Text(80)
    summary: Text(600)
    getting_there: GettingThereDraft | None = Field(
        default=None, description="null when origin and destination are the same city"
    )
    days: list[DayOutlineDraft]
    lodging: Annotated[list[LodgingDraft], _clip(3)] = Field(min_length=1)
    tips: Annotated[list[Text(240)], _unique_clip(8)] = Field(default_factory=list)
    packing: Annotated[list[Text(80)], _unique_clip(12)] = Field(default_factory=list)


class ItemDraft(Draft):
    start_time: Annotated[str, BeforeValidator(_hhmm)] = Field(description="24-hour HH:MM")
    duration_minutes: int = Field(ge=15, le=720)
    title: Text(100)
    place_name: Text(120) = Field(description="Real, specific, searchable name of the place")
    category: Category
    description: Text(400)
    est_cost_per_person: Cost
    tip: Text(200) = Field(default="", description="One insider tip: best time, what to order, how to skip queues")
    getting_here: Text(120) = Field(
        default="", description="How to get here from the previous stop, e.g. '10 min walk'; empty for the first stop"
    )


class DayDraft(Draft):
    items: Annotated[list[ItemDraft], _clip(10)] = Field(min_length=2)


class ChangedDayDraft(Draft):
    day: int = Field(ge=1)
    theme: Text(80)
    area: Text(120)
    items: Annotated[list[ItemDraft], _clip(10)] = Field(min_length=1)


class RefinementDraft(Draft):
    reply: Text(800) = Field(description="Short answer to the traveller")
    changed_days: list[ChangedDayDraft] = Field(
        default_factory=list, description="Only the days that change; empty if none"
    )
