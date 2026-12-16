from fastapi import APIRouter, Depends, File, Request, Response, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..errors import ApiError, not_found
from ..models import JournalEntry, Photo, Trip, User
from ..schemas import EntryIn, EntryOut, EntryPatch, LatLng, PhotoOut
from ..security import current_user
from ..services import photos as photo_svc
from .trips import owned_trip

router = APIRouter(prefix="/api", tags=["journal"])
MAX_PHOTOS_PER_ENTRY = 12


def entry_out(e: JournalEntry) -> EntryOut:
    return EntryOut(
        id=e.id, trip_id=e.trip_id, place_name=e.place_name,
        location=LatLng(lat=e.lat, lng=e.lng) if e.lat is not None else None,
        note=e.note, visited_on=e.visited_on, created_at=e.created_at,
        photos=[PhotoOut(id=p.id, url=f"/api/photos/{p.id}", width=p.width, height=p.height) for p in e.photos],
    )


def owned_entry(db: Session, entry_id: str, user: User) -> JournalEntry:
    entry = db.get(JournalEntry, entry_id)
    if entry is None or db.get(Trip, entry.trip_id).owner_id != user.id:
        raise not_found("Journal entry")
    return entry


def owned_photo(db: Session, photo_id: str, user: User) -> Photo:
    photo = db.get(Photo, photo_id)
    if photo is None:
        raise not_found("Photo")
    owned_entry(db, photo.entry_id, user)
    return photo


async def _locate(request: Request, db: Session, trip: Trip, place: str) -> LatLng | None:
    from .trips import current_itinerary

    itin = current_itinerary(db, trip)
    geo = request.app.state.geo
    if itin:
        return await geo.near(place, itin.destination)
    city = await geo.city(place)
    return LatLng(lat=city.lat, lng=city.lng) if city else None


@router.get("/trips/{trip_id}/journal", response_model=list[EntryOut])
def list_entries(trip_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    trip = owned_trip(db, trip_id, user)
    rows = db.scalars(select(JournalEntry).where(JournalEntry.trip_id == trip.id)
                      .order_by(JournalEntry.visited_on, JournalEntry.created_at))
    return [entry_out(e) for e in rows]


@router.post("/trips/{trip_id}/journal", status_code=201, response_model=EntryOut)
async def add_entry(trip_id: str, body: EntryIn, request: Request, user: User = Depends(current_user),
                    db: Session = Depends(get_db)):
    trip = owned_trip(db, trip_id, user)
    loc = await _locate(request, db, trip, body.place_name)
    entry = JournalEntry(trip_id=trip.id, place_name=body.place_name, note=body.note, visited_on=body.visited_on,
                         lat=loc.lat if loc else None, lng=loc.lng if loc else None)
    db.add(entry)
    db.commit()
    return entry_out(entry)


@router.patch("/journal/{entry_id}", response_model=EntryOut)
async def edit_entry(entry_id: str, body: EntryPatch, request: Request, user: User = Depends(current_user),
                     db: Session = Depends(get_db)):
    entry = owned_entry(db, entry_id, user)
    fields = body.model_dump(exclude_unset=True)
    if "place_name" in fields and fields["place_name"] != entry.place_name:
        loc = await _locate(request, db, db.get(Trip, entry.trip_id), fields["place_name"])
        entry.lat, entry.lng = (loc.lat, loc.lng) if loc else (None, None)
    for k, v in fields.items():
        if v is not None or k == "visited_on":
            setattr(entry, k, v)
    db.commit()
    return entry_out(entry)


@router.delete("/journal/{entry_id}", status_code=204)
def delete_entry(entry_id: str, request: Request, user: User = Depends(current_user),
                 db: Session = Depends(get_db)) -> Response:
    entry = owned_entry(db, entry_id, user)
    files = [p.filename for p in entry.photos]
    db.delete(entry)
    db.commit()
    photo_svc.delete_files(request.app.state.settings.upload_dir, files)
    return Response(status_code=204)


@router.post("/journal/{entry_id}/photos", status_code=201, response_model=PhotoOut)
async def upload_photo(entry_id: str, request: Request, file: UploadFile = File(...),
                       user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = request.app.state.settings
    entry = owned_entry(db, entry_id, user)
    if len(entry.photos) >= MAX_PHOTOS_PER_ENTRY:
        raise ApiError(409, "too_many_photos", f"An entry can hold up to {MAX_PHOTOS_PER_ENTRY} photos")
    data = await photo_svc.read_capped(file, s.max_photo_bytes)
    webp, width, height = photo_svc.process(data)
    name = photo_svc.save(s.upload_dir, webp)
    photo = Photo(entry_id=entry.id, filename=name, width=width, height=height, bytes=len(webp))
    db.add(photo)
    db.commit()
    return PhotoOut(id=photo.id, url=f"/api/photos/{photo.id}", width=width, height=height)


@router.get("/photos/{photo_id}")
def get_photo(photo_id: str, request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)):
    photo = owned_photo(db, photo_id, user)
    path = request.app.state.settings.upload_dir / photo.filename
    if not path.exists():
        raise not_found("Photo")
    return FileResponse(path, media_type="image/webp", headers={"Cache-Control": "private, max-age=86400"})


@router.delete("/photos/{photo_id}", status_code=204)
def delete_photo(photo_id: str, request: Request, user: User = Depends(current_user),
                 db: Session = Depends(get_db)) -> Response:
    photo = owned_photo(db, photo_id, user)
    name = photo.filename
    db.delete(photo)
    db.commit()
    photo_svc.delete_files(request.app.state.settings.upload_dir, [name])
    return Response(status_code=204)
