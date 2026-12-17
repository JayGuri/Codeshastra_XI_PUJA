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
