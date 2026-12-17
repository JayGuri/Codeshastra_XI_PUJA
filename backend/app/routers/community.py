from datetime import date

from fastapi import APIRouter, Depends, Query, Request, Response
from sqlalchemy import and_, extract, func, literal, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..db import get_db
from ..errors import ApiError, not_found
from ..models import Listing, ListingMember, Trip, User, utcnow
from ..schemas import (
    BudgetTier,
    GroupType,
    Itinerary,
    ListingDetail,
    ListingIn,
    ListingOut,
    ListingPage,
    Organizer,
    Progress,
    TripOut,
)
from ..security import current_user, optional_user
from .trips import current_itinerary, save_version, trip_out

router = APIRouter(prefix="/api/community", tags=["community"])
PAGE_SIZE = 12


def _status(listing: Listing) -> str:
    if listing.start_date < utcnow().date():
        return "departed"
    return "full" if 1 + len(listing.members) >= listing.capacity else "open"


def listing_out(listing: Listing, user: User | None) -> ListingOut:
    member_ids = {m.user_id for m in listing.members}
    return ListingOut(
        id=listing.id, trip_id=listing.trip_id, title=listing.title, description=listing.description,
        organizer=Organizer(id=listing.organizer.id, name=listing.organizer.name),
        destination=listing.destination, country=listing.country, start_date=listing.start_date,
        end_date=listing.end_date, days=(listing.end_date - listing.start_date).days + 1,
        group_type=listing.group_type, budget_tier=listing.budget_tier, capacity=listing.capacity,
        seats_taken=1 + len(member_ids), price_per_person=listing.price_per_person,
        currency=listing.currency, status=_status(listing),
        joined=bool(user and user.id in member_ids),
        is_organizer=bool(user and user.id == listing.organizer_id), created_at=listing.created_at,
        cover=(listing.itinerary_snapshot or {}).get("cover"),
    )


def _get(db: Session, listing_id: str) -> Listing:
    listing = db.get(Listing, listing_id)
    if listing is None:
        raise not_found("Group trip")
    return listing


@router.get("", response_model=ListingPage)
def browse(
    q: str | None = Query(default=None, max_length=80),
    group_type: GroupType | None = None,
    budget_tier: BudgetTier | None = None,
    month: int | None = Query(default=None, ge=1, le=12),
    min_price: float | None = Query(default=None, ge=0),
    max_price: float | None = Query(default=None, ge=0),
    include_past: bool = False,
    page: int = Query(default=1, ge=1),
    user: User | None = Depends(optional_user),
    db: Session = Depends(get_db),
):
    conds = []
    if not include_past:
        conds.append(Listing.start_date >= date.today())
    if q:
        like = f"%{q.lower()}%"
        conds.append(or_(func.lower(Listing.title).like(like), func.lower(Listing.destination).like(like),
                         func.lower(Listing.country).like(like)))
    if group_type:
        conds.append(Listing.group_type == group_type)
    if budget_tier:
        conds.append(Listing.budget_tier == budget_tier)
    if month:
        conds.append(extract("month", Listing.start_date) == month)
    if min_price is not None:
        conds.append(Listing.price_per_person >= min_price)
    if max_price is not None:
        conds.append(Listing.price_per_person <= max_price)
    where = and_(*conds) if conds else True
    total = db.scalar(select(func.count()).select_from(Listing).where(where)) or 0
    rows = db.scalars(select(Listing).where(where).order_by(Listing.start_date, Listing.created_at)
                      .offset((page - 1) * PAGE_SIZE).limit(PAGE_SIZE)).all()
    return ListingPage(items=[listing_out(x, user) for x in rows], total=total, page=page, page_size=PAGE_SIZE)


@router.post("", status_code=201, response_model=ListingDetail)
def publish(body: ListingIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    trip = db.get(Trip, body.trip_id)
    if trip is None or trip.owner_id != user.id:
        raise not_found("Trip")
    itin = current_itinerary(db, trip)
    if trip.status != "ready" or itin is None:
        raise ApiError(409, "not_ready", "Only finished plans can be published")
    if itin.start_date < date.today():
        raise ApiError(409, "departed", "This trip has already started")
    if trip.listing is not None:
        raise ApiError(409, "already_published", "This trip is already published")
    req = trip.request
    listing = Listing(
        trip_id=trip.id, organizer_id=user.id, title=body.title, description=body.description,
        capacity=body.capacity, price_per_person=body.price_per_person, currency=itin.currency,
        destination=itin.destination.name[:120], country=(itin.destination.country or "")[:80] or None,
        start_date=itin.start_date, end_date=itin.end_date, group_type=req["group_type"],
        budget_tier=req["budget_tier"], itinerary_snapshot=itin.model_dump(mode="json"),
    )
    db.add(listing)
    db.commit()
    return detail(listing.id, user, db)


@router.get("/{listing_id}", response_model=ListingDetail)
def detail(listing_id: str, user: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    listing = _get(db, listing_id)
    db.refresh(listing)
    base = listing_out(listing, user)
    members = ([Organizer(id=m.user.id, name=m.user.name) for m in listing.members]
               if base.is_organizer else None)
    return ListingDetail(**base.model_dump(), itinerary=Itinerary.model_validate(listing.itinerary_snapshot),
                         members=members)


@router.delete("/{listing_id}", status_code=204)
def remove(listing_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> Response:
    listing = _get(db, listing_id)
    if listing.organizer_id != user.id:
        raise ApiError(403, "forbidden", "Only the organizer can remove this group trip")
    db.delete(listing)
    db.commit()
    return Response(status_code=204)


@router.post("/{listing_id}/join", response_model=ListingDetail)
def join(listing_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    listing = _get(db, listing_id)
    if listing.organizer_id == user.id:
        raise ApiError(409, "is_organizer", "You're organising this trip")
    if any(m.user_id == user.id for m in listing.members):
        return detail(listing_id, user, db)
    status = _status(listing)
    if status != "open":
        raise ApiError(409, status, "This trip is full" if status == "full" else "This trip has departed")
    # Lock the listing row (Postgres; SQLite has a single writer anyway), then check the seat count and
    # insert in one statement, so two people can't take the last seat.
    db.execute(select(Listing.id).where(Listing.id == listing.id).with_for_update())
    taken = select(func.count()).select_from(ListingMember).where(ListingMember.listing_id == listing.id)
    result = db.execute(
        ListingMember.__table__.insert().from_select(
            ["listing_id", "user_id", "joined_at"],
            select(literal(listing.id), literal(user.id), literal(utcnow(), ListingMember.joined_at.type))
            .where(taken.scalar_subquery() + 1 < listing.capacity),
        )
    )
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
    if result.rowcount == 0:
        raise ApiError(409, "full", "This trip is full")
    db.expire_all()
    return detail(listing_id, user, db)


@router.delete("/{listing_id}/join", response_model=ListingDetail)
def leave(listing_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    listing = _get(db, listing_id)
    member = db.get(ListingMember, {"listing_id": listing.id, "user_id": user.id})
    if member:
        db.delete(member)
        db.commit()
        db.expire_all()
    return detail(listing_id, user, db)


@router.post("/{listing_id}/clone", status_code=201, response_model=TripOut)
def clone(listing_id: str, request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)):
    listing = _get(db, listing_id)
    itin = Itinerary.model_validate(listing.itinerary_snapshot)
    # The organizer's private notes are not part of what they published.
    source = {**listing.trip.request, "notes": ""}
    trip = Trip(owner_id=user.id, title=itin.title, status="ready", request=source,
                progress=Progress(stage="done", message="Copied from the community",
                                  completed_days=len(itin.days), total_days=len(itin.days)).model_dump())
    db.add(trip)
    db.flush()
    save_version(db, trip, itin, "cloned", f"Copied from “{listing.title}”")
    db.commit()
    return trip_out(db, trip)
