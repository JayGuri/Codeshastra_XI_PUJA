import asyncio
import secrets

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..errors import ApiError, not_found
from ..models import Trip, TripMessage, TripVersion, User, utcnow
from ..schemas import (
    Itinerary,
    MessageIn,
    MessageOut,
    Progress,
    RefineOut,
    SharedTripOut,
    TripOut,
    TripPatch,
    TripRequest,
    TripSummary,
    VersionOut,
)
from ..security import current_user, reserve_quota
from ..services.llm import LLMError
from ..services.planner import PlanningError

router = APIRouter(prefix="/api", tags=["trips"])


# ── helpers ────────────────────────────────────────────────────────────────────


def owned_trip(db: Session, trip_id: str, user: User) -> Trip:
    trip = db.get(Trip, trip_id)
    if trip is None or trip.owner_id != user.id:  # 404 either way: don't reveal existence
        raise not_found("Trip")
    return trip


def current_itinerary(db: Session, trip: Trip) -> Itinerary | None:
    if trip.current_version is None:
        return None
    v = db.scalar(select(TripVersion).where(TripVersion.trip_id == trip.id,
                                            TripVersion.number == trip.current_version))
    return Itinerary.model_validate(v.itinerary) if v else None


def summary(trip: Trip, cover: dict | None = None) -> TripSummary:
    r = trip.request
    return TripSummary(id=trip.id, title=trip.title, status=trip.status, origin=r["origin"],
                       destination=r["destination"], start_date=r["start_date"], end_date=r["end_date"],
                       travelers=r["travelers"], created_at=trip.created_at, updated_at=trip.updated_at,
                       cover=cover)


def trip_out(db: Session, trip: Trip) -> TripOut:
    it = current_itinerary(db, trip)
    cover = it.cover.model_dump() if it and it.cover else None
    return TripOut(**summary(trip, cover).model_dump(), request=TripRequest.model_validate(trip.request),
                   progress=Progress.model_validate(trip.progress or {}), error=trip.error,
                   itinerary=it, version=trip.current_version,
                   share_id=trip.share_id, listing_id=trip.listing.id if trip.listing else None)


def message_out(m: TripMessage) -> MessageOut:
    return MessageOut(id=m.id, role=m.role, content=m.content, version=m.version, created_at=m.created_at)


def save_version(db: Session, trip: Trip, itinerary: Itinerary, source: str, summary_text: str) -> int:
    last = db.scalar(select(TripVersion.number).where(TripVersion.trip_id == trip.id)
                     .order_by(TripVersion.number.desc()).limit(1)) or 0
    db.add(TripVersion(trip_id=trip.id, number=last + 1, source=source,
                       itinerary=itinerary.model_dump(mode="json"), summary=summary_text[:800]))
    trip.current_version = last + 1
    trip.updated_at = utcnow()
    return last + 1


def start_generation(request: Request, trip_id: str) -> None:
    state = request.app.state
    # Endpoints run in a worker thread; hand the job to the server's event loop.
    task = asyncio.run_coroutine_threadsafe(state.planner.generate(trip_id), state.loop)
    state.tasks.add(task)
    task.add_done_callback(state.tasks.discard)


def validate_request(req: TripRequest, request: Request) -> None:
    s = request.app.state.settings
    today = utcnow().date()
    problems = []
    if req.start_date < today:
        problems.append({"field": "start_date", "message": "Start date can't be in the past"})
    if (req.start_date - today).days > s.max_days_ahead:
        problems.append({"field": "start_date", "message": f"Plan at most {s.max_days_ahead} days ahead"})
    if req.days > s.max_trip_days:
        problems.append({"field": "end_date", "message": f"Trips can be at most {s.max_trip_days} days"})
    if req.travelers > s.max_travelers:
        problems.append({"field": "travelers", "message": f"At most {s.max_travelers} travellers"})
    if problems:
        raise ApiError(422, "validation_error", "Some fields need attention", problems)


def require_llm(request: Request) -> None:
    if not request.app.state.settings.llm_configured:
        raise ApiError(503, "llm_unavailable",
                       "The AI planner isn't configured on this server yet. See the README to add a provider.")


# ── trips ──────────────────────────────────────────────────────────────────────


@router.post("/trips", status_code=202, response_model=TripOut)
def create_trip(body: TripRequest, request: Request, user: User = Depends(current_user),
                db: Session = Depends(get_db)):
    require_llm(request)
    validate_request(body, request)
    reserve_quota(db, user, "generation", request.app.state.settings.generations_per_day)
    trip = Trip(owner_id=user.id, title=f"{body.destination} trip"[:120], status="generating",
                request=body.model_dump(mode="json"), progress=Progress().model_dump())
    db.add(trip)
    db.commit()
    start_generation(request, trip.id)
    return trip_out(db, trip)


@router.get("/trips", response_model=list[TripSummary])
def list_trips(user: User = Depends(current_user), db: Session = Depends(get_db)):
    trips = db.scalars(select(Trip).where(Trip.owner_id == user.id).order_by(Trip.created_at.desc())).all()
    # Cover photos for the cards. ponytail: one query per trip; batch it if a user ever has hundreds.
    covers = {}
    for t in trips:
        if t.current_version:
            it = db.scalar(select(TripVersion.itinerary).where(
                TripVersion.trip_id == t.id, TripVersion.number == t.current_version))
            covers[t.id] = (it or {}).get("cover")
    return [summary(t, covers.get(t.id)) for t in trips]


@router.get("/trips/{trip_id}", response_model=TripOut)
def get_trip(trip_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return trip_out(db, owned_trip(db, trip_id, user))


@router.patch("/trips/{trip_id}", response_model=TripOut)
def patch_trip(trip_id: str, body: TripPatch, user: User = Depends(current_user),
               db: Session = Depends(get_db)):
    trip = owned_trip(db, trip_id, user)
    if body.title is not None:
        trip.title = body.title
    if body.shared is True and not trip.share_id:
        if trip.status != "ready":
            raise ApiError(409, "not_ready", "Only finished plans can be shared")
        trip.share_id = secrets.token_urlsafe(12)
    elif body.shared is False:
        trip.share_id = None
    db.commit()
    return trip_out(db, trip)


@router.delete("/trips/{trip_id}", status_code=204)
def delete_trip(trip_id: str, request: Request, user: User = Depends(current_user),
                db: Session = Depends(get_db)) -> Response:
    db.delete(owned_trip(db, trip_id, user))  # journal entries and photos go with it
    db.commit()
    return Response(status_code=204)


@router.post("/trips/{trip_id}/retry", status_code=202, response_model=TripOut)
def retry_trip(trip_id: str, request: Request, user: User = Depends(current_user),
               db: Session = Depends(get_db)):
    require_llm(request)
    trip = owned_trip(db, trip_id, user)
    if trip.status != "failed":
        raise ApiError(409, "not_failed", "Only failed plans can be retried")
    reserve_quota(db, user, "generation", request.app.state.settings.generations_per_day)
    trip.status, trip.error, trip.progress = "generating", None, Progress().model_dump()
    db.commit()
    start_generation(request, trip.id)
    return trip_out(db, trip)


# ── refinement chat ────────────────────────────────────────────────────────────


@router.get("/trips/{trip_id}/messages", response_model=list[MessageOut])
def list_messages(trip_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    trip = owned_trip(db, trip_id, user)
    msgs = db.scalars(select(TripMessage).where(TripMessage.trip_id == trip.id).order_by(TripMessage.created_at))
    return [message_out(m) for m in msgs]


@router.post("/trips/{trip_id}/messages", response_model=RefineOut)
async def refine_trip(trip_id: str, body: MessageIn, request: Request, user: User = Depends(current_user),
                      db: Session = Depends(get_db)):
    require_llm(request)
    trip = owned_trip(db, trip_id, user)
    if trip.status != "ready":
        raise ApiError(409, "not_ready", "Wait for the plan to finish before refining it")
    reserve_quota(db, user, "refinement", request.app.state.settings.refinements_per_day)
    itin = current_itinerary(db, trip)
    history = [(m.role, m.content) for m in db.scalars(
        select(TripMessage).where(TripMessage.trip_id == trip.id).order_by(TripMessage.created_at))]
    try:
        reply, updated = await request.app.state.planner.refine(
            TripRequest.model_validate(trip.request), itin, body.content, history)
    except (LLMError, PlanningError) as exc:
        raise ApiError(503, "llm_unavailable",
                       "The AI planner couldn't answer right now. Please try again.") from exc
    version = save_version(db, trip, updated, "refined", reply) if updated else None
    user_msg = TripMessage(trip_id=trip.id, role="user", content=body.content)
    db.add(user_msg)
    db.flush()
    bot_msg = TripMessage(trip_id=trip.id, role="assistant", content=reply, version=version)
    db.add(bot_msg)
    db.commit()
    return RefineOut(user_message=message_out(user_msg), assistant_message=message_out(bot_msg),
                     changed=updated is not None, trip=trip_out(db, trip))


# ── versions & sharing ─────────────────────────────────────────────────────────


@router.get("/trips/{trip_id}/versions", response_model=list[VersionOut])
def list_versions(trip_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    trip = owned_trip(db, trip_id, user)
    versions = db.scalars(select(TripVersion).where(TripVersion.trip_id == trip.id)
                          .order_by(TripVersion.number.desc()))
    return [VersionOut(number=v.number, source=v.source, summary=v.summary, created_at=v.created_at,
                       is_current=v.number == trip.current_version) for v in versions]


@router.post("/trips/{trip_id}/versions/{number}/restore", response_model=TripOut)
def restore_version(trip_id: str, number: int, user: User = Depends(current_user),
                    db: Session = Depends(get_db)):
    trip = owned_trip(db, trip_id, user)
    v = db.scalar(select(TripVersion).where(TripVersion.trip_id == trip.id, TripVersion.number == number))
    if v is None:
        raise not_found("Version")
    if number == trip.current_version:
        raise ApiError(409, "already_current", "That version is already the current one")
    save_version(db, trip, Itinerary.model_validate(v.itinerary), "restored", f"Restored version {number}")
    db.commit()
    return trip_out(db, trip)


@router.get("/shared/{share_id}", response_model=SharedTripOut)
def shared_trip(share_id: str, db: Session = Depends(get_db)):
    trip = db.scalar(select(Trip).where(Trip.share_id == share_id))
    itin = current_itinerary(db, trip) if trip else None
    if itin is None:
        raise not_found("Shared plan")
    return SharedTripOut(title=trip.title, owner_name=trip.owner.name, itinerary=itin, updated_at=trip.updated_at)
