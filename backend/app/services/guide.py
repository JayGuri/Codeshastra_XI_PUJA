"""Travel-guide grounding text from Wikivoyage (CC BY-SA), trimmed to the useful sections."""

import logging
import re

import httpx

from ..config import Settings

log = logging.getLogger("puja.guide")

KEEP = {"understand", "get around", "see", "do", "eat", "drink", "sleep", "buy", "stay safe"}
MAX_CHARS = 9000


def trim(extract: str, limit: int = MAX_CHARS) -> str:
    parts = re.split(r"\n(==+)\s*(.+?)\s*\1\n", extract)
    kept, keep_section = [parts[0].strip()[:1200]], False
    i = 1
    while i + 2 < len(parts) + 1:
        level, title, body = parts[i], parts[i + 1], parts[i + 2] if i + 2 < len(parts) else ""
        if len(level) == 2:
            keep_section = title.strip().lower() in KEEP
        if keep_section and body.strip():
            kept.append(f"## {title}\n{body.strip()}")
        i += 3
    text = "\n\n".join(k for k in kept if k)
    return text[:limit]


async def fetch_guide(http: httpx.AsyncClient, s: Settings, place: str) -> tuple[str, str] | None:
    try:
        r = await http.get(s.wikivoyage_api, params={
            "action": "query", "prop": "extracts", "explaintext": 1, "redirects": 1,
            "titles": place, "format": "json", "formatversion": 2,
        })
        r.raise_for_status()
        page = r.json()["query"]["pages"][0]
    except (httpx.HTTPError, ValueError, KeyError, IndexError) as exc:
        log.warning("wikivoyage failed: %s", type(exc).__name__)
        return None
    extract = page.get("extract")
    if page.get("missing") or not extract:
        return None
    title = page["title"]
    return trim(extract), f"https://en.wikivoyage.org/wiki/{title.replace(' ', '_')}"
