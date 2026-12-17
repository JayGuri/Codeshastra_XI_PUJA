"""Photos of planned places from Wikipedia. A photo is kept only when its article is tagged with
coordinates close to the place, so a stop never shows a picture of a namesake somewhere else."""

import asyncio
import logging

import httpx

from ..config import Settings
from ..schemas import LatLng, Picture
from .geo import distance_km

log = logging.getLogger("safarnama.media")
_slots = asyncio.Semaphore(4)  # be gentle with the public API


async def picture(http: httpx.AsyncClient, s: Settings, name: str, near: LatLng,
                  radius_km: float = 3) -> Picture | None:
    params = {
        "action": "query", "format": "json", "formatversion": 2, "redirects": 1,
        "generator": "search", "gsrsearch": name, "gsrlimit": 4,
        "prop": "pageimages|coordinates|info", "piprop": "thumbnail", "pithumbsize": 960, "inprop": "url",
    }
    try:
        async with _slots:
            r = await http.get(s.wikipedia_api, params=params)
        r.raise_for_status()
        pages = r.json().get("query", {}).get("pages", [])
    except (httpx.HTTPError, ValueError) as exc:
        log.info("wikipedia photo lookup failed: %s", type(exc).__name__)
        return None
    for p in sorted(pages, key=lambda p: p.get("index", 99)):
        thumb, coords = p.get("thumbnail"), p.get("coordinates")
        if not thumb or not coords:
            continue
        if distance_km(LatLng(lat=coords[0]["lat"], lng=coords[0]["lon"]), near) <= radius_km:
            return Picture(url=thumb["source"], page_url=p["fullurl"], title=p["title"])
    return None
