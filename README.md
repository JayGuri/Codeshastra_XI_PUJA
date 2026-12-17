# Safarnama

An AI travel planner that you can actually trust with a map and a budget.

*Safarnama* is Urdu and Hindi for "the story of a journey". The project began as **PUJA Travels** at the Codeshastra XI hackathon (2025).

Describe a trip — where from, where to, dates, who's going, interests, pace and a budget (₹ by
default) — and Safarnama builds a day-by-day plan, pins it on a 3D globe and lets you refine it
by chatting. Every change is a version you can restore. Share a read-only link, publish the plan as
a **community group trip** others can join, and keep a **journal** of places and photos.

Originally built at the Codeshastra XI hackathon (2025) by Jay Guri, Ayush Patel, Pakshal Jain and
Udit Sevak; rebuilt into a production-ready app in December 2026 (see `PROJECT_AUDIT.md` for where it
started and `ARCHITECTURE.md` for how it works now).

## Why the AI is more than a chat call

| Step | What happens | Done by |
|---|---|---|
| Locate | Origin and destination geocoded (OpenStreetMap Nominatim) | code |
| Research | Real daily weather (Open-Meteo forecast, or the same dates last year) and travel-guide text (Wikivoyage) | code |
| Outline | Title, per-day themes and areas, lodging, getting there, tips, packing | LLM, schema-constrained |
| Days | One call per day with that day's weather, the interests, pace, group, a spending guide and the places already used | LLM, schema-constrained |
| Verify | Every place looked up near the destination (Photon); unfound places are flagged, not pinned | code |
| Validate | Times sorted and de-overlapped, duplicates dropped, budget totalled per category, warnings raised | code |
| Refine | The model returns only the days that change; they're re-verified and saved as a new version | LLM + code |

Model output is validated against Pydantic schemas (one repair retry with the errors) and rendered as
text, never HTML. Costs are labelled as estimates. `backend/evals` scores plans on measurable criteria.

## Quick start (Docker)

```bash
cp backend/.env.example backend/.env    # choose an AI provider (see below)
docker compose up --build               # → http://localhost:3000
```

Data (the SQLite database, journal photos included) lives in the `puja-data` volume.

## Quick start (manual)

Requirements: Python 3.12+, Node 20.9+.

```bash
# backend
cd backend
python -m venv .venv && source .venv/bin/activate     # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
cp .env.example .env
uvicorn app.main:app --reload --port 8000             # migrations run at startup; docs at /api/docs

# frontend (new terminal)
cd frontend
npm ci
npm run dev                                           # http://localhost:3000, proxies /api to :8000
```

> The repo may sit in a synced folder (OneDrive/Dropbox); `npm ci` is much slower there.

## Choosing an AI provider

Set these in `backend/.env` (all options are documented in `backend/.env.example`):

| Provider | Settings |
|---|---|
| Anthropic Claude | `LLM_PROVIDER=anthropic` `LLM_MODEL=claude-sonnet-5-5` `LLM_API_KEY=…` |
| Google Gemini | `LLM_PROVIDER=openai` `LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai` `LLM_MODEL=<current Gemini model>` `LLM_API_KEY=…` |
| OpenAI / Groq / OpenRouter | `LLM_PROVIDER=openai` with that service's base URL, model and key |
| Local, free (Ollama) | `ollama pull qwen2.5:3b`, then `LLM_PROVIDER=openai` `LLM_BASE_URL=http://127.0.0.1:11434/v1` `LLM_MODEL=qwen2.5:3b` `LLM_CONCURRENCY=1` |

With no provider configured the app still runs; planning endpoints return a clear 503 and the UI
explains how to set one up. A small local model works end to end but plans noticeably worse than a
hosted model (see `TESTING_REPORT.md`). For hosted providers raise `LLM_CONCURRENCY` to 3.

**Data sources.** Nominatim and Wikimedia require an identifying User-Agent with contact details:
set `HTTP_USER_AGENT="PUJA-Travels/1.0 (contact: you@example.com)"`. Without it Wikivoyage may refuse
requests; planning still works and the plan says the guide was unavailable. For heavy use, point
`PHOTON_URL` / `NOMINATIM_URL` at self-hosted instances.

## Testing

```bash
cd backend && pytest -q && ruff check .          # API, pipeline (fake LLM), wire formats, migrations
python -m evals.run                               # live quality eval with the configured LLM
cd frontend && npm run lint && npx tsc --noEmit && npm test -- --run && npm run build
```

CI (`.github/workflows/ci.yml`) runs all of the above except the live eval, plus `pip-audit` and
`npm audit`. Results and known issues: `TESTING_REPORT.md`.

## Deploy for free (Vercel + Render + Neon)

The web app runs on Vercel, the API on Render's free plan and the database on Neon's free Postgres.
Journal photos are stored in the database, so nothing needs a disk.

1. **Database (Neon).** Create a project at [neon.tech](https://neon.tech) and copy its *direct*
   (not pooled) connection string, `postgresql://…/neondb?sslmode=require`. The API creates the
   tables when it first starts.
2. **AI key.** A free key from Google AI Studio (Gemini) or Groq; see the table above.
3. **API (Render).** *New → Blueprint*, pick this repo; `render.yaml` describes the service. Fill in
   `DATABASE_URL` (step 1), `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY`, and
   `HTTP_USER_AGENT="PUJA-Travels/1.0 (contact: you@example.com)"`. Leave `ALLOWED_ORIGINS` for
   step 5. Render generates `PROXY_SECRET`: copy it from the service's *Environment* tab.
4. **Web app (Vercel).** Import the repo with **Root Directory `frontend`** (Next.js preset, default
   build command, which also copies the Cesium assets). Environment variables:
   - `BACKEND_URL`: the Render URL, e.g. `https://puja-api.onrender.com`
   - `PROXY_SECRET`: the value from step 3. The API refuses requests that don't carry it.
   - `TRUSTED_IP_HEADER=x-real-ip`: Vercel sets it to the visitor's IP, used for login throttling
   - optional: `NEXT_PUBLIC_CESIUM_ION_TOKEN` (aerial imagery, terrain and 3D buildings on the
     globes), `NEXT_PUBLIC_FEATURED_SHARE_ID`
5. **Connect them.** Set Render's `ALLOWED_ORIGINS` to the Vercel URL (comma-separate several, e.g.
   with a custom domain). Preview deployments have other URLs, so writes from them are refused.

**Free-tier limits.** The API sleeps after 15 idle minutes and takes about a minute to wake; the
proxy waits up to 120 s, so the first request after a quiet spell is slow, not broken. Photos over
4 MB are shrunk in the browser because Vercel caps request bodies at 4.5 MB.

## Deployment notes

- Run one backend process (generation jobs run in-process; restart-interrupted jobs are marked
  failed and can be retried). Only the frontend should be publicly reachable: set `PROXY_SECRET` on
  both sides, or keep the API on a private network.
- Set `APP_ENV=production`, `ALLOWED_ORIGINS=https://your.domain`, and serve over HTTPS
  (cookies are `Secure` in production; `COOKIE_SECURE=true` in compose).
- PostgreSQL: set `DATABASE_URL` to any `postgres://` or `postgresql://` URL; the psycopg 3 driver
  is built in. CI runs the whole API test suite on SQLite and on Postgres 17.
- Health: `GET /api/health` (liveness), `GET /api/health/ready` (database + AI configured).
- Backups: `sqlite3 /data/puja.db ".backup '/data/backup.db'"`, or `pg_dump` for Postgres (photos
  are in the database either way). Restore by stopping the backend and loading the backup.

## Security

Session cookies (`httpOnly`, `SameSite=Lax`, hashed tokens, argon2id passwords), Origin checks on
writes, login throttling, per-user daily AI quotas, ownership checks on every trip-scoped route,
uploads decoded and re-encoded with metadata stripped. **The original hackathon code committed a
Cesium ion token and a Google Maps API key; both remain in git history and must be revoked by their
owner.** The rebuilt app needs neither.

## Credits

Map data © OpenStreetMap contributors (ODbL) · globe by CesiumJS with Natural Earth II imagery · weather by Open-Meteo
(CC BY 4.0) · guide text from Wikivoyage (CC BY-SA 4.0). MIT licensed — see `LICENSE`.
