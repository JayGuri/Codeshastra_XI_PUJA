"""Geocoding via OpenStreetMap: Nominatim for cities, Photon for places near a point.

Results (including "not found") are cached in the database. Public Nominatim allows one
request per second, so calls to it are serialised. Photon's public server blocks bursts, so it
gets one request at a time; after a failure it is skipped for a few minutes and places are
checked with a Nominatim search bounded to the area around the destination instead.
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


PHOTON_BACKOFF_S = 300


class Geocoder:
    def __init__(self, http: httpx.AsyncClient, settings: Settings, sm: sessionmaker[Session]):
        self.http, self.s, self.sm = http, settings, sm
        self._nominatim_lock = asyncio.Lock()
        self._last_nominatim = 0.0
        self._photon_lock = asyncio.Lock()
        self._photon_down_until = 0.0

    def _cache_get(self, key: str) -> tuple[bool, dict | None]:
        with self.sm() as db:
            row = db.get(GeocodeCache, key)
            return (row is not None, row.result if row else None)

    def _cache_put(self, key: str, result: dict | None) -> None:
        with self.sm() as db:
            db.merge(GeocodeCache(key=key, result=result))
            db.commit()

    async def _nominatim(self, params: dict) -> list[dict]:
        """One Nominatim search, at most one per second across the app."""
        async with self._nominatim_lock:
            wait = 1.0 - (time.monotonic() - self._last_nominatim)
            if wait > 0:
                await asyncio.sleep(wait)
            try:
                r = await self.http.get(f"{self.s.nominatim_url}/search",
                                        params={"format": "jsonv2", "accept-language": "en", **params})
                r.raise_for_status()
                return r.json()
            except (httpx.HTTPError, ValueError) as exc:
                log.warning("nominatim failed: %s", type(exc).__name__)
                raise GeoUnavailable from exc
            finally:
                self._last_nominatim = time.monotonic()

    async def _photon(self, name: str, center: LatLng) -> list[LatLng]:
        if time.monotonic() < self._photon_down_until:
            raise GeoUnavailable
        async with self._photon_lock:
            try:
                params = {"q": name, "lat": center.lat, "lon": center.lng, "limit": 5, "lang": "en"}
                r = await self.http.get(f"{self.s.photon_url}/api/", params=params)
                r.raise_for_status()
                return [LatLng(lat=f["geometry"]["coordinates"][1], lng=f["geometry"]["coordinates"][0])
                        for f in r.json().get("features", [])]
            except (httpx.HTTPError, ValueError, KeyError, IndexError) as exc:
                log.warning("photon failed: %s; using Nominatim for %d s", type(exc).__name__, PHOTON_BACKOFF_S)
                self._photon_down_until = time.monotonic() + PHOTON_BACKOFF_S
                raise GeoUnavailable from exc

    async def city(self, name: str) -> Place | None:
        key = f"city:{name.strip().lower()}"[:400]
        hit, cached = self._cache_get(key)
        if hit:
            return Place(**cached) if cached else None
        try:
            rows = await self._nominatim({"q": name, "limit": 1, "addressdetails": 1})
        except GeoUnavailable:
            return None  # transient: not cached
        place = None
        if rows:
            row = rows[0]
            place = Place(
                name=row.get("name") or name.strip(),
                country=row.get("address", {}).get("country"),
                lat=float(row["lat"]),
                lng=float(row["lon"]),
            )
        self._cache_put(key, place.model_dump() if place else None)
        return place

    async def near(self, name: str, center: LatLng) -> LatLng | None:
        """Find a named place within the verification radius of `center`.

        Raises GeoUnavailable when neither service answers (the place is unchecked, not missing)."""
        key = f"poi:{center.lat:.2f},{center.lng:.2f}:{name.strip().lower()}"[:400]
        hit, cached = self._cache_get(key)
        if hit:
            return LatLng(**cached) if cached else None
        try:
            points = await self._photon(name, center)
        except GeoUnavailable:
            dlat = self.s.verify_radius_km / 111
            dlng = dlat / max(math.cos(math.radians(center.lat)), 0.2)
            box = f"{center.lng - dlng},{center.lat + dlat},{center.lng + dlng},{center.lat - dlat}"
            rows = await self._nominatim({"q": name, "limit": 5, "bounded": 1, "viewbox": box})
            points = [LatLng(lat=float(r["lat"]), lng=float(r["lon"])) for r in rows]
        found = next((p for p in points if distance_km(p, center) <= self.s.verify_radius_km), None)
        self._cache_put(key, found.model_dump() if found else None)
        return found
