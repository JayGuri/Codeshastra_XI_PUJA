"""Geocoding via OpenStreetMap: Nominatim for cities, Photon for places near a point.

Results (including "not found") are cached in the database. Public Nominatim allows one
request per second, so calls to it are serialised.
"""

import asyncio
import logging
import math
import time

import httpx
from sqlalchemy.orm import Session, sessionmaker

from ..config import Settings
from ..models import GeocodeCache
from ..schemas import LatLng, Place

log = logging.getLogger("puja.geo")


class GeoUnavailable(Exception):
    """The geocoder could not be reached; the place was not checked (not the same as not found)."""


def distance_km(a: LatLng, b: LatLng) -> float:
    la1, lo1, la2, lo2 = map(math.radians, (a.lat, a.lng, b.lat, b.lng))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(h))


class Geocoder:
    def __init__(self, http: httpx.AsyncClient, settings: Settings, sm: sessionmaker[Session]):
        self.http, self.s, self.sm = http, settings, sm
        self._nominatim_lock = asyncio.Lock()
        self._last_nominatim = 0.0
        self._photon_slots = asyncio.Semaphore(4)

    def _cache_get(self, key: str) -> tuple[bool, dict | None]:
        with self.sm() as db:
            row = db.get(GeocodeCache, key)
            return (row is not None, row.result if row else None)

    def _cache_put(self, key: str, result: dict | None) -> None:
        with self.sm() as db:
            db.merge(GeocodeCache(key=key, result=result))
            db.commit()

    async def city(self, name: str) -> Place | None:
        key = f"city:{name.strip().lower()}"[:400]
        hit, cached = self._cache_get(key)
        if hit:
            return Place(**cached) if cached else None
        async with self._nominatim_lock:
            wait = 1.0 - (time.monotonic() - self._last_nominatim)
            if wait > 0:
                await asyncio.sleep(wait)
            try:
                r = await self.http.get(
                    f"{self.s.nominatim_url}/search",
                    params={"q": name, "format": "jsonv2", "limit": 1, "addressdetails": 1,
                            "accept-language": "en"},
                )
                r.raise_for_status()
                rows = r.json()
            except (httpx.HTTPError, ValueError) as exc:
                log.warning("nominatim failed: %s", type(exc).__name__)
                return None
            finally:
                self._last_nominatim = time.monotonic()
        place = None
        if rows:
            row = rows[0]
            addr = row.get("address", {})
            place = Place(
                name=row.get("name") or name.strip(),
                country=addr.get("country"),
                lat=float(row["lat"]),
                lng=float(row["lon"]),
            )
        self._cache_put(key, place.model_dump() if place else None)
        return place

    async def near(self, name: str, center: LatLng) -> LatLng | None:
        """Find a named place within the verification radius of `center`."""
        key = f"poi:{center.lat:.2f},{center.lng:.2f}:{name.strip().lower()}"[:400]
        hit, cached = self._cache_get(key)
        if hit:
            return LatLng(**cached) if cached else None
        async with self._photon_slots:
            try:
                r = await self.http.get(
                    f"{self.s.photon_url}/api/",
                    params={"q": name, "lat": center.lat, "lon": center.lng, "limit": 5,
                            "lang": "en"},
                )
                r.raise_for_status()
                features = r.json().get("features", [])
            except (httpx.HTTPError, ValueError) as exc:
                log.warning("photon failed: %s", type(exc).__name__)
                raise GeoUnavailable from exc  # transient: not cached
        found = None
        for f in features:
            lng, lat = f["geometry"]["coordinates"][:2]
            point = LatLng(lat=lat, lng=lng)
            if distance_km(point, center) <= self.s.verify_radius_km:
                found = point
                break
        self._cache_put(key, found.model_dump() if found else None)
        return found
