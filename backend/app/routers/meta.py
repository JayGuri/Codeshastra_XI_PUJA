from fastapi import APIRouter, Depends, Request
from sqlalchemy import text
from sqlalchemy.orm import Session

from ..db import get_db
from ..schemas import Limits, MetaOut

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
        interests=INTERESTS,
        currencies=CURRENCIES,
        limits=Limits(
            max_trip_days=s.max_trip_days, max_travelers=s.max_travelers,
            max_days_ahead=s.max_days_ahead, generations_per_day=s.generations_per_day,
            refinements_per_day=s.refinements_per_day,
        ),
    )
