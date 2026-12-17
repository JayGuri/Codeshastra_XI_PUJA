# PUJA Travels — Master Plan

Goal: turn the hackathon demo into a working, deployable AI travel planner **without changing
what it is**: describe a trip → get a personalised day-by-day plan on a globe → refine it by
chatting → share it, travel it with others (community), and keep memories of it (journal).

Read with `PROJECT_AUDIT.md` (problems) and `ARCHITECTURE.md` (target design and API contract).
A box is ticked only when its acceptance criteria are met and the named checks pass.

## Product scope

**Who it is for:** independent travellers — mostly Indian travellers planning domestic and
international trips in rupees, as in the original — who want a realistic plan they can trust
and adjust, not a wall of text.

**In scope (all derived from the original features)**

| Original | Becomes |
|---|---|
| Trip form (from, to, dates, people, relationship, class, budget ₹, interests) | Validated multi-step planner; adds pace, currency and free-text notes (diet, mobility, must-sees) |
| 6-agent CrewAI crew → markdown | Grounded, structured, verified pipeline (ARCHITECTURE §7) with live progress |
| Globe with origin → destination pins | MapLibre globe: great-circle flight arc, numbered stops per day, verified vs unverified |
| Chat to modify | Targeted refinement → versioned changes, restore any version |
| Download button (removed) | Share link (read-only page) + print-friendly view |
| Community (fake) | Publish a trip as a group trip; browse, filter, join/leave with real seat limits, clone a plan |
| Scrapbook (ephemeral) | Per-trip journal: places, notes, photos, pinned on the globe, persisted |
| Login link (404) | Accounts: sign up, sign in, sign out |
| About (fabricated stats) | Honest about page: how it works, data sources, team |

**Out of scope (deliberately):** booking/payments, real-time prices, social features beyond
group trips, mobile apps, multi-city routing optimisation, OAuth providers.

## Agents and ownership

Two agents in total.

| Agent | Owns | Never edits |
|---|---|---|
| **A1 — orchestrator / backend** (main session) | `backend/`, root docs, `docker-compose.yml`, `.github/`, `.env.example`, `README.md`, final QA and merges | `frontend/src/**` while A2 is active |
| **A2 — frontend / UI-UX** (one subagent, own git worktree + branch `frontend-rebuild`) | `frontend/` entirely | `backend/`, root docs (sends notes to A1 instead) |

Contract: `ARCHITECTURE.md` §5–6 plus the live `/api/openapi.json`. A2 generates TS types from
it. Contract changes go through A1. A2 merges `main` into its branch to pick up backend work.
A1 merges `frontend-rebuild` back when A2 is done, then runs integration QA.

## Milestones

### M0 — Audit and plan ✅
- [x] Full repository audit, baseline build/run attempts recorded (`PROJECT_AUDIT.md`, `TESTING_REPORT.md`)
- [x] Target architecture and API contract (`ARCHITECTURE.md`)
- [x] This plan, reviewed critically (see "Plan review" below)

### M1 — Clean foundation (A1) ✅
Problems: failing build, dead code, committed secrets, unpinned deps, two entry points.
- [x] `git mv agent backend`; delete CrewAI code, Streamlit app, sample outputs, `test_api.py`, stray root Tailwind config
- [x] Remove hard-coded Cesium token and Google Maps key from the tree (A2 removes the components); note in README that both must be revoked
- [x] `backend/pyproject.toml` with pinned deps, ruff + pytest config
- [x] `.env.example` documenting every variable; root `.gitignore` covering envs, venvs, db files, uploads
- **Accept:** `ruff check` clean; `pytest` runs; `git grep` finds no tokens/keys.

### M2 — Backend core: config, DB, auth (A1) ✅
- [x] Settings via pydantic-settings; app factory; request-id + JSON logging; uniform error shape; Origin check
- [x] SQLAlchemy models (ARCHITECTURE §4), Alembic initial migration, SQLite WAL + foreign keys on
- [x] Auth: register / login / logout / me; argon2id; hashed session tokens; cookie flags; login throttling
- [x] Health + readiness + meta endpoints
- **Accept:** API tests for every auth path (success, duplicate email, wrong password, throttling, expired session, logout revokes); migration upgrade/downgrade round-trip test.

### M3 — Grounding services (A1) ✅
- [x] `geo.py`: Photon search with location bias + bounding radius, Nominatim for cities, DB cache, 1 req/s politeness, identifying User-Agent
- [x] `weather.py`: forecast ≤ 16 days ahead, else same dates last year from the archive ("typical"), WMO code → text
- [x] `guide.py`: Wikivoyage extract, redirects, keep See/Do/Eat/Drink/Sleep/Get around, cap length
- [x] Every service degrades gracefully (timeout → `None` + warning, never crashes the pipeline)
- **Accept:** unit tests with mocked HTTP (respx) for success, not-found, timeout, cache hit; one recorded live smoke run.

### M4 — AI pipeline (A1) ✅
- [x] `llm.py`: Anthropic adapter (forced tool use) + OpenAI-compatible adapter (`json_schema`), `$ref` inlining, retries with backoff on 429/5xx, timeouts, token usage logging; provider chosen by env
- [x] `prompts.py`: outline, day, refinement prompts; untrusted data fenced; interests, group type, pace, class, budget and notes all used (fixes audit bugs 1–4)
- [x] `planner.py`: locate → research → outline → days (bounded concurrency) → verify → validate → save; progress after each step; one repair retry on schema failure; stale-job recovery at startup
- [x] Validation (in `planner.py`, not a separate module): time ordering/overlaps, date/day-count match, budget arithmetic & status, verification warnings
- [x] Refinement: changed-days patch, re-verify, new version, reply-only path
- **Accept:** pipeline tests with a fake LLM (happy path, invalid-then-repaired JSON, LLM failure → trip `failed` with safe message, unverified places flagged, over-budget flagged, refinement changes only targeted day). Live end-to-end run against local Ollama recorded in `TESTING_REPORT.md`.

### M5 — Trips, community, journal APIs (A1) ✅
- [x] Trips CRUD, retry, messages, versions + restore, share link + public view; per-user quotas
- [x] Community: publish (ready trips only, snapshot), list with filters + pagination, detail, join/leave with seat limit in one transaction, organizer delete, clone
- [x] Journal: entries with geocoding, photo upload (Pillow verify, re-encode, EXIF strip, size/type limits), serve, delete with file cleanup
- [x] Ownership on every route (404 for others' resources)
- **Accept:** API tests for each route incl. authorization (user B cannot read/modify user A's trip, entry, photo), full-trip seat limit, oversize/non-image upload rejected, cascade delete removes files.

### M6 — AI evaluation harness (A1)
- [x] `evals/cases.json`: 5 diverse requests (fewer than the ~10 planned) (domestic/international, solo→family, tight/loose budget, 1–7 days, notes like "vegetarian", "wheelchair")
- [x] `python -m evals.run` scores each plan (JSON report; no Markdown export): schema valid, day count, dates, interest coverage, verified-place rate, budget adherence, time sanity, latency, tokens → Markdown + JSON report
- **Accept:** harness runs against Ollama; results and analysis recorded in `TESTING_REPORT.md`; prompt changes justified by eval deltas.

### M7 — Frontend rebuild (A2) — runs in parallel from M1
- [x] Next.js 16 + TypeScript + Tailwind 4 upgrade; remove the CDN Cesium build and its committed token (Cesium kept, self-hosted, at the owner's request), Google Maps, react-to-pdf, react-range, rehype-raw; zero `npm audit` high/critical
- [x] Visual identity and design tokens (not the generic dark/aurora look); typography, colour, spacing, motion rules
- [x] `/api` proxy to backend (runtime-configurable backend URL); generated API types; TanStack Query; auth context; route protection
- [x] Pages: landing, sign in/up, planner wizard with validation, live generation progress, trip detail (timeline, globe, budget breakdown, weather, lodging, tips, warnings, chat, versions, share, print), my trips, shared trip, community list/detail/publish, journal with photos, about, 404
- [ ] Loading, empty, error and success states on every data view; setup banner when `llm_configured` is false
- [ ] Responsive (360 px → desktop), keyboard navigable, visible focus, labelled controls, reduced-motion respected
- **Accept:** `npm run lint`, `tsc --noEmit`, component tests (Vitest), `next build` all pass; screenshots at mobile/tablet/desktop reviewed.

### M8 — Integration, E2E and QA (A1, after A2 merges)
- [ ] Merge `frontend-rebuild`; run both services; Playwright E2E for: sign up → plan trip (real Ollama) → see progress → view plan on globe → refine → restore version → share link (logged out) → publish to community → second user joins → journal entry + photo
- [ ] Visual pass of every page at 3 widths; fix inconsistencies; console free of errors
- [ ] Security pass: dependency audits (pip-audit, npm audit), secret scan, authz tests, headers
- **Accept:** E2E green against the real stack; issues found are fixed or listed as known limitations.

### M9 — Delivery (A1)
- [x] Dockerfiles (backend, frontend), `docker-compose.yml` with volumes + health checks — both images built from clean and run; `docker compose up` itself not yet run
- [x] GitHub Actions CI: backend lint + tests (SQLite and Postgres 17), frontend lint + typecheck + tests + build
- [x] Free hosting: Vercel (web) + Render (API, `render.yaml`) + Neon (Postgres); photos in the database, `PROXY_SECRET`, photo shrink under Vercel's body limit, README guide
- [x] README rewrite: what it is, screenshots, quick start (Docker and manual), env vars, LLM options incl. Ollama, testing, deployment, backups, credits/licences (OSM, Wikivoyage CC BY-SA, Open-Meteo, OpenFreeMap)
- [ ] Final docs pass: ARCHITECTURE, IMPLEMENTATION_LOG, TESTING_REPORT reflect reality
- **Accept:** a fresh clone can be run by following the README alone.

## Dependencies between milestones

M1 → M2 → M3 → M4 → M5 → M6 (backend chain). M7 starts after M1 using the contract; live
integration from M5 onward. M8 needs M5 + M7. M9 last.

## Tools, services and dependencies

- Backend: Python 3.12, FastAPI, SQLAlchemy 2, Alembic, pydantic-settings, httpx, argon2-cffi,
  Pillow, uvicorn; dev: pytest, pytest-asyncio, respx, ruff, pip-audit.
- Frontend: Next.js 16, React 19, TypeScript, Tailwind 4, TanStack Query, openapi-typescript,
  maplibre-gl; dev: Vitest + Testing Library, Playwright, ESLint.
- External (free, keyless): OpenStreetMap Nominatim + Photon, Open-Meteo, Wikivoyage, OpenFreeMap tiles.
- LLM: Anthropic (`ANTHROPIC_API_KEY`) or any OpenAI-compatible endpoint (Gemini, OpenAI, Groq,
  OpenRouter, local Ollama). Development and E2E use local Ollama (`qwen2.5:3b`) because no cloud
  key is available in this environment.

## Plan review (challenge pass)

Questions asked of the first draft, and what changed:

1. **Is the AI meaningful or decorative?** The first draft had a single "generate itinerary"
   call. That is the old problem with a schema bolted on. Changed to: grounding data from real
   sources, per-day generation, place verification, code-computed budgets and an eval harness
   with measurable criteria. Without these the AI cannot be trusted with money or a map.
2. **Will a 3B local model cope?** Probably poorly with one giant schema. That is a second reason
   for outline + per-day calls with small schemas, plus one repair retry. The eval harness will
   show where the small model fails; the cloud providers are the production path.
3. **SSE vs polling?** SSE through the Next.js proxy can buffer and needs reconnect logic.
   Progress changes a handful of times per minute, so polling every ~1.5 s is simpler and
   robust. Chose polling.
4. **Does the community feature make sense without real users?** It is part of the original
   concept, so it stays, but only with real data: listings are created from real trips by real
   accounts. No seed data is shipped as if it were real users.
5. **Next.js rewrites are build-time.** A rewrite to `BACKEND_URL` baked at build would break
   Docker images built once and run anywhere. Requirement added to M7: the proxy must read the
   backend URL at runtime (route handler or middleware).
6. **Background tasks die with the process.** Accepted for a single-process deployment, with
   startup recovery (stale `generating` → `failed`, user can retry). Documented ceiling.
7. **Geocoder etiquette.** Public Nominatim allows 1 request/s and requires an identifying
   User-Agent; verifying ~25 places per trip must not hammer it. Photon for POIs, a DB cache, and
   a global 1 req/s limiter for Nominatim. Base URLs configurable for self-hosting.
8. **Cost control.** Generation is the expensive path: per-user daily quotas, max trip length
   14 days, max 20 travellers, prompt sizes capped (guide text trimmed).
9. **Data loss on migration.** There is no existing persistent data (the old store was an
   in-memory dict), so the new schema starts clean. Alembic from the first migration so future
   changes are safe.
10. **OneDrive.** `npm install` takes ~8 minutes in this folder; A2 works in its own worktree and
    must expect slow installs. Recorded for developers in the README.

### Second review (before implementation)

Re-read against the code and the users. Gaps found and folded into the milestones:

| # | Gap | Resolution (milestone) |
|---|---|---|
| 11 | Refinement could be asked to change dates, destination or trip length, which a day-patch cannot express | Refinement may not change those; the model is told, the server rejects day numbers outside the trip, and the reply suggests planning a new trip (M4) |
| 12 | Sync vs async DB access was undecided; the pipeline is async and SQLite locks on concurrent writers | Sync SQLAlchemy sessions (simple, testable); the pipeline's few writes are short; SQLite in WAL mode with `busy_timeout`; one writer process (M2) |
| 13 | Costs are model estimates but the UI could present them as quotes | Every cost is labelled an estimate; budget panel says how it is computed (M4, M7) |
| 14 | Dates in the past or years ahead make weather and planning meaningless | `start_date` today … +365 days, length 1–14 days, validated server- and client-side (M4) |
| 15 | No way for a user to delete their account and data | `DELETE /api/auth/me` deletes the user, trips, listings, memberships, photos (M2/M5) |
| 16 | Password reset needs an email service that does not exist | Out of scope; listed as a known limitation |
| 17 | Uvicorn has no body-size limit; a large upload could exhaust memory | Uploads read in chunks with a hard cap; reject early on `Content-Length` (M5) |
| 18 | Logs could capture emails, passwords or users' free-text notes | Never log request bodies; log ids, stages, timings and token counts only (M2) |
| 19 | The LLM adapters' wire formats were untested | respx tests asserting request shape and parsing for both adapters, incl. malformed and refusal responses (M4) |
| 20 | The map is not accessible and fails without WebGL | The timeline list carries all information; the map is supplementary with a no-WebGL fallback message (M7) |
| 21 | Most users will be on phones; a split globe/chat layout does not fit | Trip page on mobile uses tabs (Plan · Map · Chat); desktop uses split view (M7) |
| 22 | Rupee amounts need Indian digit grouping | `Intl.NumberFormat('en-IN', {style:'currency'})` for INR, locale-aware for others (M7) |
| 23 | A visitor to a public demo sees nothing before signing up | Landing page can link a real shared plan (`NEXT_PUBLIC_FEATURED_SHARE_ID`, generated by the real pipeline, not hand-written) (M9) |
| 24 | Retry of a failed generation could bypass quotas | Retries count against the daily generation quota (M5) |
