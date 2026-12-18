from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import text
from sqlalchemy.orm import Session

from ..db import get_db
from ..errors import ApiError
from ..models import User
from ..schemas import Limits, MetaOut, Place
from ..security import current_user, reserve_quota

router = APIRouter(prefix="/api", tags=["meta"])

INTERESTS = [
    "Culture & history", "Food & drink", "Nature & outdoors", "Adventure", "Beaches",
    "Nightlife", "Shopping", "Art & museums", "Architecture", "Spirituality", "Wildlife",
    "Photography", "Wellness", "Local markets", "Festivals", "Family fun",
]
CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "SGD", "THB", "JPY", "AUD", "CAD"]


@router.get("/health")
def health():
    return {"status": "ok"}


@router.get("/health/ready")
def ready(request: Request, db: Session = Depends(get_db)):
    db.execute(text("SELECT 1"))
    return {"status": "ready", "llm_configured": request.app.state.settings.llm_configured}


@router.get("/meta", response_model=MetaOut)
def meta(request: Request):
    s = request.app.state.settings
    return MetaOut(
        llm_configured=s.llm_configured,
        llm_provider=s.llm_provider or None,
        llm_model=s.llm_model or None,
        google_auth=s.google_configured,
        interests=INTERESTS,
        currencies=CURRENCIES,
        limits=Limits(
            max_trip_days=s.max_trip_days, max_travelers=s.max_travelers,
            max_days_ahead=s.max_days_ahead, generations_per_day=s.generations_per_day,
            refinements_per_day=s.refinements_per_day,
        ),
    )


@router.get("/places", response_model=Place)
async def find_place(request: Request, q: str = Query(min_length=2, max_length=120),
                     user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Locate a city for the planner's globe preview. Cached and rate-limited like trip geocoding;
    signed-in users only, with a daily quota, so it can't be used as an open Nominatim proxy or to
    starve trip generation of the shared one-request-per-second Nominatim slot."""
    reserve_quota(db, user, "place_lookup", request.app.state.settings.place_lookups_per_day)
    place = await request.app.state.geo.city(q)
    if place is None:
        raise ApiError(404, "place_not_found", "We couldn't find that place on the map.")
    return place
