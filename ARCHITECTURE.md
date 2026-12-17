# PUJA Travels — Architecture

This is the target architecture adopted in the December 2026 rebuild. Decisions and the reasons
for them are recorded inline; `IMPLEMENTATION_LOG.md` records when each landed.

## 1. System overview

```
 Browser ──► Next.js (frontend/, port 3000)
               │  pages, UI, Cesium globe
               │  /api/* is proxied to the backend (same origin → httpOnly cookie auth, no CORS)
               ▼
            FastAPI (backend/, port 8000)
               ├─ routers: auth · trips · community · journal · meta · health
               ├─ planner pipeline (in-process asyncio tasks)
               │     ├─ geocoding   → Photon / Nominatim (OpenStreetMap)
               │     ├─ weather     → Open-Meteo forecast / historical archive
               │     ├─ guide text  → Wikivoyage (MediaWiki API)
               │     └─ LLM         → Anthropic Messages API  |  any OpenAI-compatible API
               │                       (Gemini, OpenAI, Groq, OpenRouter, local Ollama)
               └─ SQLAlchemy 2 + Alembic → SQLite (default) or PostgreSQL
                     (journal photos stored as re-encoded WebP, EXIF stripped)
```

All external data sources are free and keyless. Only the LLM needs a credential, and a local
Ollama model works with none.

## 2. Key decisions

| Decision | Why |
|---|---|
| **Replace CrewAI with an explicit pipeline** | The six "agents" were prompts with personas; the real work (weather, places, arithmetic) was guessed. A pipeline lets code supply facts and check the model, runs in seconds instead of minutes, and is testable. |
| **Structured itinerary (Pydantic schema) instead of markdown** | Days, items, costs and coordinates become data the UI can map, total, diff and edit. Rendered as text, so model output can never inject HTML. |
| **Outline call + one call per day** | Small outputs are more reliable (especially on small local models), long trips don't hit output-token limits, days can run concurrently, and the UI can show each day as it lands. |
| **Verify every place** with a location-biased geocoder | Catches hallucinated or wrong-city places; the UI marks them "unverified" instead of pinning them somewhere wrong. |
| **Budget computed in code** | The model estimates per-item costs; totals, per-category breakdown and over/under-budget status are arithmetic. |
| **Refinement returns only changed days** | Unchanged days cannot drift; every change is a new version that can be restored. |
| **Two LLM adapters** (Anthropic native, OpenAI-compatible) over raw `httpx` | Covers Claude, Gemini, OpenAI, Groq, OpenRouter and Ollama with ~150 lines and no SDK lock-in. Forced tool use (Anthropic) / `json_schema` response format (others) for structured output. |
| **No LLM configured → honest 503** | `/api/meta` reports `llm_configured: false`; the UI shows setup steps. No canned itineraries. |
| **In-process background tasks + polling** | Generation takes 10–90 s. A task per trip writes progress to the DB; the client polls `GET /api/trips/{id}`. Works through any proxy. Ceiling: one backend process (see §7). |
| **Self-hosted CesiumJS globe, token optional** instead of Cesium-from-CDN with a committed ion token + Google Maps | Keeps the original app's 3D look (satellite globe, glowing route, fly-in) while working with no key: Natural Earth II imagery ships with CesiumJS and OpenStreetMap streets fade in near the ground; a Cesium ion token adds world terrain, aerial imagery and 3D buildings. One component instead of three copies. Long legs drawn as great-circle arcs (driving directions across oceans were the old failure). |
| **Session cookie auth** (argon2id + random token, hashed at rest) instead of JWT | Revocable on logout, nothing sensitive in the browser, simple. |
| **SQLite default, Postgres-ready** | Zero setup for a demo; `DATABASE_URL` switches to Postgres for real deployment. Alembic migrations from day one. |
| **TypeScript frontend, types generated from OpenAPI** | Pydantic schemas are the single source of truth for the contract. |

## 3. Backend layout

```text
backend/
  app/
    main.py            app factory: settings, migrations at startup, stale-job recovery,
                       shared HTTP client, request id + JSON logs, Origin check, security headers
    config.py          pydantic-settings; every variable documented in .env.example
    db.py              engine (SQLite WAL + foreign keys), session dependency
    models.py          SQLAlchemy models (UTC-aware timestamps)
    schemas.py         API contract + itinerary + lenient LLM "draft" models
    errors.py          one error shape, no internals in responses
    security.py        argon2id, hashed session tokens, login throttling, atomic AI quotas
    routers/           auth, trips (incl. refinement, versions, sharing), community, journal, meta
    services/
      llm.py           Anthropic + OpenAI-compatible adapters, $ref inlining, retries, repair retry
      geo.py           Nominatim (1 req/s) + Photon, DB cache; GeoUnavailable ≠ not found
      weather.py       Open-Meteo forecast / archive, WMO codes
      guide.py         Wikivoyage extract, section-aware trimming
      prompts.py       all prompt text; untrusted text fenced in <data> blocks
      planner.py       generation + refinement pipeline, time fixing, de-duplication, budget, warnings
      photos.py        capped reads, Pillow decode, WebP re-encode without metadata
  migrations/          Alembic
  tests/               pytest: API, auth, authz, pipeline with fake LLM, wire formats, migrations
  evals/               live quality evaluation (cases.json → metrics report)
```

## 4. Data model

```
users            id, email (unique, lower-cased), name, password_hash, created_at
sessions         id, user_id → users, token_hash (unique), expires_at, created_at
trips            id, owner_id → users, title, status (generating|ready|failed),
                 request (JSON), progress (JSON), error, current_version_id,
                 share_id (unique, nullable), created_at, updated_at
trip_versions    id, trip_id → trips, number, itinerary (JSON), source
                 (generated|refined|restored|cloned), summary, created_at
                 UNIQUE(trip_id, number)
trip_messages    id, trip_id → trips, role (user|assistant), content, version_id, created_at
listings         id, trip_id → trips (unique), organizer_id → users, title, description,
                 capacity, price_per_person, currency, depart_date, status (open|closed),
                 itinerary_snapshot (JSON), created_at
listing_members  listing_id → listings, user_id → users, joined_at   PK(listing_id, user_id)
journal_entries  id, trip_id → trips, place_name, lat, lng, note, visited_on, created_at
photos           id, entry_id → journal_entries, data (WebP, deferred load), width, height, bytes, created_at
geocode_cache    key (unique), result (JSON), created_at
```

Deletes cascade from a trip to its versions, messages, listing, journal and photos. Photos live in
the database (no disk needed on free hosts); the browser shrinks photos over 4 MB before upload. Indexes on every foreign key and on `listings(status, depart_date)`.

## 5. Itinerary schema (stored per version)

```jsonc
{
  "title": "Pink City Long Weekend",
  "summary": "…",
  "origin":      { "name": "Mumbai", "country": "India", "lat": 19.07, "lng": 72.87 },
  "destination": { "name": "Jaipur", "country": "India", "lat": 26.91, "lng": 75.81 },
  "start_date": "2027-02-12", "end_date": "2027-02-14",
  "travelers": 2, "currency": "INR",
  "getting_there": { "mode": "train", "summary": "…", "est_cost_per_person": 1800, "duration_hours": 18 },
  "days": [{
    "day": 1, "date": "2027-02-12", "theme": "Old City bazaars", "area": "Pink City",
    "weather": { "summary": "Clear", "temp_min_c": 9, "temp_max_c": 24, "precip_mm": 0, "source": "historical" },
    "items": [{
      "id": "d1-1", "start_time": "09:00", "duration_minutes": 90,
      "title": "Hawa Mahal at opening", "place_name": "Hawa Mahal",
      "category": "sight",          // sight|food|activity|transport|shopping|nightlife|rest
      "description": "…", "est_cost_per_person": 200,
      "location": { "lat": 26.92, "lng": 75.82 }, "verified": true
    }]
  }],
  "lodging": [{ "name": "…", "area": "…", "est_cost_per_night": 4500, "why": "…", "location": null, "verified": false }],
  "budget": {                      // computed by code, never by the model
    "currency": "INR", "total_budget": 30000, "estimated_total": 27450, "status": "under",
    "breakdown": { "transport": 7200, "lodging": 9000, "food": 4800, "activities": 5650, "other": 800 }
  },
  "tips": ["…"], "packing": ["…"],
  "warnings": ["2 places could not be verified on the map"],
  "sources": [{ "label": "Wikivoyage: Jaipur", "url": "https://en.wikivoyage.org/wiki/Jaipur" }]
}
```

Cost conventions: item costs are per person; lodging cost is per night for the whole group;
`getting_there.est_cost_per_person` is the round trip.

## 6. API contract

All routes are under `/api`. JSON in and out. Errors use one shape:
`{"error": {"code": "not_found", "message": "Trip not found", "details": …}}`.
Authenticated routes read the `puja_session` httpOnly cookie. State-changing requests must come
from an allowed `Origin` (CSRF defence; same-origin via the Next.js proxy satisfies this).

| Method & path | Auth | Purpose |
|---|---|---|
| `GET /api/health` | – | liveness |
| `GET /api/health/ready` | – | DB reachable; LLM configured flag |
| `GET /api/meta` | – | `llm_configured`, provider/model, interest options, currencies, limits |
| `POST /api/auth/register` | – | `{email, name, password}` → user, sets cookie |
| `POST /api/auth/login` | – | `{email, password}` → user, sets cookie (throttled) |
| `POST /api/auth/logout` | ✓ | revokes session |
| `GET /api/auth/me` | ✓ | current user (401 if none) |
| `DELETE /api/auth/me` | ✓ | delete account and all of its data |
| `POST /api/trips` | ✓ | `TripRequest` → `202` trip in `generating` |
| `GET /api/trips` | ✓ | my trips (summaries) |
| `GET /api/trips/{id}` | ✓ owner | trip + progress + current itinerary |
| `PATCH /api/trips/{id}` | ✓ owner | `{title?, shared?}` — `shared: true` creates a `share_id` |
| `DELETE /api/trips/{id}` | ✓ owner | delete trip and everything under it |
| `POST /api/trips/{id}/retry` | ✓ owner | re-run a failed generation |
| `GET /api/trips/{id}/messages` | ✓ owner | refinement chat history |
| `POST /api/trips/{id}/messages` | ✓ owner | `{content}` → `{reply, trip}`; new version if anything changed |
| `GET /api/trips/{id}/versions` | ✓ owner | version list |
| `POST /api/trips/{id}/versions/{n}/restore` | ✓ owner | restore → new version |
| `GET /api/shared/{share_id}` | – | read-only public view of a shared trip |
| `GET /api/community` | – | listings; filters `q, group_type, budget_tier, month, min_price, max_price, page` |
| `POST /api/community` | ✓ | publish one of my ready trips as a group trip |
| `GET /api/community/{id}` | – | listing + itinerary snapshot + seats + `joined` |
| `DELETE /api/community/{id}` | ✓ organizer | remove listing |
| `POST /api/community/{id}/join` · `DELETE …/join` | ✓ | join / leave (seat limit enforced in the DB transaction) |
| `POST /api/community/{id}/clone` | ✓ | copy the itinerary into my trips |
| `GET/POST /api/trips/{id}/journal` | ✓ owner | journal entries (place is geocoded) |
| `PATCH/DELETE /api/journal/{entry_id}` | ✓ owner | edit / delete entry |
| `POST /api/journal/{entry_id}/photos` | ✓ owner | multipart upload (JPEG/PNG/WebP, ≤ 8 MB) |
| `GET /api/photos/{id}` · `DELETE /api/photos/{id}` | ✓ owner | serve / delete |

The live OpenAPI document is at `/api/openapi.json`; the frontend generates its TypeScript types
from it (`npm run gen:api`).

## 7. Generation pipeline

1. **Locate** — geocode origin and destination (fail fast with a clear message if not found).
2. **Research** (concurrent) — weather for each date (forecast within 16 days, otherwise the same
   dates last year, labelled "typical"); Wikivoyage guide text trimmed to See/Do/Eat/Drink/Sleep.
3. **Outline** — one LLM call: title, summary, per-day theme and area, lodging options,
   getting-there, tips, packing.
4. **Days** — one LLM call per day (bounded concurrency `LLM_CONCURRENCY`), each given the outline,
   that day's weather, the interests, pace, group and per-day spending guide.
5. **Verify** — geocode each place near the destination (radius ≈ 60 km); attach coordinates or
   mark unverified.
6. **Validate** — sort and de-overlap times, check dates and day count, compute budget, collect
   warnings.
7. **Save** — write version 1; status `ready`.

Each LLM response is validated against its Pydantic schema; on failure the call is retried once
with the validation errors appended. Progress (`stage`, `message`, `completed_days`,
`total_days`) is written to `trips.progress` after every step.

**Refinement**: the model receives the current itinerary and the request and returns
`{reply, changed_days[], lodging?, tips?}`. Changed days are re-verified, the budget recomputed,
and a new version saved. A question that needs no change returns only a reply.

**Untrusted input** (user notes, guide text) is placed inside delimited blocks and described to the
model as data. Output is schema-validated and rendered as text.

**Scaling ceiling**: tasks run in the API process. Stale `generating` trips are marked failed at
startup. Moving to a queue (arq/RQ + Redis) is the upgrade path if more than one backend process
is needed.

## 8. Frontend

Next.js (App Router) + TypeScript + Tailwind CSS 4. Data via TanStack Query over a typed client
generated from OpenAPI. CesiumJS globe (self-hosted from `public/cesium`, loaded on demand). Pages: landing, sign in / sign up,
plan (new trip wizard), trips (mine), trip detail (timeline + globe + chat + versions + share),
shared trip, community (browse / detail / publish), journal (per trip), about.

## 9. Security

argon2id password hashing; session tokens stored as SHA-256 hashes; `httpOnly`, `SameSite=Lax`,
`Secure` in production; Origin check on unsafe methods; ownership checks on every trip-scoped
route (404, not 403, to avoid leaking existence); login throttling; per-user generation and
refinement quotas; uploads validated by decoding with Pillow, re-encoded, EXIF stripped; with
`PROXY_SECRET` set the API answers only requests relayed by the web app's proxy, which is also what
makes the forwarded client IP trustworthy; secrets only from environment; errors never echo internals.

## 10. Operations

`docker compose up` runs backend + frontend with a named volume for the database. The free hosted
setup (Vercel web app, Render API, Neon Postgres) is described in the README and `render.yaml`.
Health checks on both. Structured JSON logs with request ids in production. Backups: SQLite
`.backup` of the volume, or `pg_dump` for Postgres (see README).
