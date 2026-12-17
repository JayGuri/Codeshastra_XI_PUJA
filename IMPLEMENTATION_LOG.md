# Implementation Log

Newest entries at the bottom. Each entry: what changed, why, and how it was checked.

## 2026-12-16 — M0: audit and plan

- Inspected every file, the git history and the three other remote branches.
- Ran the baseline: frontend installs but `next build` fails; the backend cannot be imported
  (CrewAI now needs a separate Gemini extra); the UI targets a dead ngrok URL. Details in
  `PROJECT_AUDIT.md` and `TESTING_REPORT.md`.
- Confirmed the free data sources respond from this machine: Nominatim, Photon, Open-Meteo
  (forecast + archive), Wikivoyage.
- Found a local Ollama install with `qwen2.5:3b` on an RTX 3050 (4 GB) — used as the keyless LLM
  for development, tests and evals.
- Wrote `PROJECT_AUDIT.md`, `ARCHITECTURE.md`, `MASTER_PLAN.md`; ran two review passes over the
  plan (see "Plan review" in `MASTER_PLAN.md`).

## 2026-12-16 — M1–M6: backend rebuilt (A1)

- Replaced the CrewAI agent folder with a pinned FastAPI project (`backend/`): settings, SQLAlchemy +
  Alembic (migrations run at startup), argon2id + hashed session cookies, Origin check, login
  throttles, atomic daily AI quotas.
- Grounding services: Nominatim (cities), Photon (places near the destination), Open-Meteo
  (forecast, or last year's weather labelled "historical"), Wikivoyage extract. All cached or
  degrading to warnings.
- Planner: outline call, then one call per day (each told the places already used), verification of
  every place, code-side validation (time order, overlaps, repeats) and budget arithmetic; saved as
  versions. Refinement rewrites only the changed days.
- Trips, sharing, versions, community (atomic seat check), journal with re-encoded photos.
- Eval harness (`python -m evals.run`, 5 cases) run against local Ollama; results in
  `TESTING_REPORT.md`.
- Security review fixes: organizer notes blanked on clone, per-email login ceiling, quota race,
  proxy headers trusted only from the compose network.

## 2026-12-17 — M7: frontend rebuilt (A2), Cesium globe restored (A1)

- A2 built the Next.js 16 + TypeScript app: planner wizard, live progress, trip workspace, chat
  refinement, versions, sharing, community, journal, about and error pages, with types generated
  from the backend's OpenAPI document. A2 stopped at its rate limit; its unfinished fix for route
  ids reaching API paths unencoded was reviewed, finished (trip page) and committed.
- The owner asked to keep the original app's Cesium look. The MapLibre map was replaced with a
  self-hosted CesiumJS globe (`Globe.tsx`): satellite imagery without a key (Sentinel-2 cloudless
  2016 over Natural Earth II, OpenStreetMap streets at city level; a Cesium ion token adds terrain,
  aerial imagery and 3D buildings), a glowing raised arc from origin to destination, numbered
  stops, and the camera flying orbit → route → stops.
- Restored the original workflow on the planner: typing the origin and destination flies the globe
  to the route (new `GET /api/places`, signed-in, cached). The same preview shows while a plan is
  generated. The home hero is a slowly turning globe.
- Photon blocked this machine after bursts, leaving places unchecked. The geocoder now sends Photon
  one request at a time and, after a failure, checks places with a bounded Nominatim search for
  five minutes.
- Added the missing frontend Dockerfile (standalone output); compose passes the optional ion token
  as a build arg.

## 2026-12-17 — Ready for free hosting: Vercel + Render + Neon

- The owner asked for a free deployment on Vercel. The API can't run as a Vercel function (planning
  runs for minutes in the background), so the web app goes on Vercel, the API on Render's free plan
  (`render.yaml`) and the database on Neon's free Postgres.
- Render's free plan has no disk, so journal photos moved into the database (`photos.data`, loaded
  only when a photo is served). A migration copies photos saved on disk by earlier versions into the
  table and leaves the files alone; its downgrade writes them back out.
- Postgres support: hosted `postgres://` URLs are switched to the psycopg 3 driver, which is now a
  dependency. The whole API test suite runs on Postgres with `TEST_DATABASE_URL`, and CI does so
  against Postgres 17. Two things SQLite had let through were fixed: a placeholder trip title could
  exceed its 120-character column, and the community join's seat check now locks the listing row.
- `PROXY_SECRET`: the Next.js proxy sends it and the API refuses `/api` requests without it (health
  checks excepted). Only the proxy can reach the API, so the client IP it forwards can be trusted
  for login throttling (`FORWARDED_ALLOW_IPS=*` on Render, `TRUSTED_IP_HEADER=x-real-ip` on Vercel).
- Vercel limits: the proxy route may run 120 s (a sleeping Render service takes about a minute to
  wake), and photos over 4 MB are scaled to 2400 px and re-encoded in the browser before upload,
  because Vercel refuses request bodies over 4.5 MB.
- The Docker image listens on `$PORT` (Render sets it); Alembic escapes `%` in database URLs, and
  the Alembic CLI reads the same settings as the app.

## 2026-12-17 — Safarnama: visual redesign and planner upgrade

- **New name:** Safarnama ("the story of a journey"). New logo, favicon and titles.
- **Theme (revised same day):** a light, warm "travel journal" theme. Cream paper, slate ink, a terracotta accent with deep teal, and earthy day colours. The globe floats on the page with no starfield, over a light street map. Glows, gradient text and aurora were dropped as too generic.
- **Globe:**
  - Custom canvas beacons, numbered and coloured per day, replace the default pins. Origin and destination use teardrop pins.
  - Day routes glow and follow real roads (OSRM), falling back to straight lines when OSRM is unavailable.
  - Dark Esri street canvas at city level. CARTO's tiles now require an API key.
  - The camera moves only when the trip or day changes.
- **Itinerary as a visual guide:**
  - Each day has its own colour and timeline. Each stop is a card with a Wikipedia photo, category icon, an insider tip and how to get there.
  - Clicking a card flies the globe to that stop. Clicking a beacon scrolls the plan to the stop.
  - The trip header uses the destination's photo as its cover.
- **Planner (AI agents):**
  - New system prompt, framed as a local expert friend.
  - Days must flow geographically.
  - Each item gets a `tip` and a `getting_here`.
  - Photos are matched to places only when the Wikipedia article's coordinates are within 3 km of the stop (40 km for the destination cover), so a namesake elsewhere never shows.
- **Fix:** Wikimedia started returning 403 to our User-Agent, which silently disabled the Wikivoyage guides. The default User-Agent now carries a contact URL, as Wikimedia's policy asks. Operators should set `HTTP_USER_AGENT` to name their own site.

## 2026-12-18 — Free and reliable, sharper globe, friendlier pages

- **AI never stops at one provider:** `LLM_FALLBACKS` lists free OpenAI-compatible backups such as Groq or Cerebras.
  - They are tried in order when the primary refuses: quota (429), a bad key, or an outage.
  - The list is checked when the API starts.
- **Blank variables no longer wipe defaults:** a variable left blank on a host dashboard keeps its default (`env_ignore_empty`). Before this fix, a blank `HTTP_USER_AGENT` sent no User-Agent at all, and Nominatim and Wikipedia refuse such requests.
- **Globe:**
  - Renders at the screen's real pixel density with 4× MSAA and FXAA.
  - Keyless Esri World Imagery, sharp down to street level, replaces Sentinel-2 (zoom 14).
  - Imagery is softened to sit with the cream theme.
  - Labels are drawn at 2× for sharpness, and long names are shortened.
  - The panel has a warm backdrop, and the drag hint moved off the labels.
- **Pages:**
  - The trip header is a full photo band with the title over it, plus an "at a glance" line.
  - Share and Journal stay visible; everything else sits under a More menu.
  - Trip and community cards show the destination photo (the API returns `cover` on both).
  - Form fields are white with a terracotta focus ring.
  - Main actions use one terracotta style throughout.
