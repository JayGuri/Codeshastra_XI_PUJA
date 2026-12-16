# PUJA Travels — Project Audit

Audit date: 2026-12-16. Baseline commit: `45cf655` (main). Last real change before this
audit: April 2025 (Codeshastra XI hackathon).

## 1. What the project is

**Intended product.** PUJA Travels is an AI travel planner. A traveller enters where they
start, where they are going, the dates, the group (solo, couple, family, friends), interests,
a travel class (budget / economy / luxury) and a total budget in rupees. A team of AI agents
researches attractions, weather, lodging and budget, then writes a day-by-day itinerary. The
trip is shown on an interactive 3D globe, and the traveller can refine the plan by chatting.
Two supporting ideas round it out:

- **Community** — discover and join group trips with like-minded travellers.
- **Scrapbook** — pin places you visited on the globe and attach photos.

**What it actually is today.** A demo that only worked during the hackathon, on one laptop,
through an ngrok tunnel that no longer exists. Every user-facing feature is either broken,
static, or lost on refresh.

## 2. Inventory

| Area | Contents |
|---|---|
| `agent/` | FastAPI app (`api.py`), CrewAI agents (`agents.py`) and tasks (`tasks.py`), a Streamlit copy of the same flow (`main.py`), DuckDuckGo search tool, an unused Google Maps tool, committed sample outputs (`city_report.md`, `travel_plan.md/json`, `weather_report.md`) |
| `frontend/` | Next.js 15.2.4 (App Router, JavaScript), Tailwind 4, framer-motion, Cesium loaded from CDN, react-markdown + rehype-raw |
| Pages | `/` (globe + form/chat), `/community`, `/about`, `/scrapbook`, `/route-test` (dev scratch), plus a stray empty `pages/routeTesting.js` |
| Root | `README.md`, `test_api.py` (manual script), a stray v3 `tailwind.config.js` |
| Tests / CI / Docker | None |

Other remote branches (`Udit`, `Pakshal-Udit`, `fast-implementation`) were compared with main.
The only unmerged work is a prompt rewording of `agents.py` (`09679b2`); nothing worth porting.

## 3. Running it (what happened)

| Step | Result |
|---|---|
| `npm ci` (frontend) | Succeeds, 494 packages, ~8 min (the repo lives in OneDrive, which slows `node_modules` I/O a lot) |
| `next build` | **Fails**: `pages/routeTesting.js` is an empty file inside a stray Pages Router directory, so Next aborts with "page without a React Component as default export" |
| `npm audit --omit=dev` | **12 vulnerabilities: 3 critical, 5 high, 4 moderate** (Next 15.2.4 advisories, sharp/libvips, source-map-js …) |
| Backend install (`pip install -r requirements.txt`, unpinned) | See §3.1 |
| Generate an itinerary from the UI | **Impossible**: the frontend posts to a hard-coded, dead `https://3ddc-…ngrok-free.app` URL |
| Backend LLM calls | Impossible without both an OpenAI and a Gemini key, and the configured models (`gpt-3.5-turbo`, `gemini-2.0-flash`) are retired |

### 3.1 Backend install

Recorded in `TESTING_REPORT.md` → "Baseline". (Unpinned `crewai` + `langchain-*` resolve to
2026 versions whose APIs differ from what the 2025 code was written against.)

## 4. Feature status

| Feature | Status | Notes |
|---|---|---|
| Trip form | Partial | Works as a form, but no validation: end date can precede start, relationship and class are optional and sent as empty strings |
| AI itinerary generation | **Broken** | Dead backend URL; see §5 for the pipeline's own bugs |
| Chat refinement | **Broken** | Same dead URL; regenerates the whole plan as markdown, no history or undo |
| "Transport" quick action | **Crashes** | Calls `setShowTransportModal`, which is never defined → `ReferenceError` |
| 3D globe | Partial | Renders with a committed Cesium token; route line uses OSRM *driving* directions, so any trip across water (Mumbai → Paris) draws nothing |
| Google Earth globe | Dead code | No way to select it; hard-coded Indian cities; hard-coded API key |
| Route finder | Dead code | `activeTab` never changes |
| Community | **Fake** | Four hard-coded trips, simulated loading with `setTimeout`, no join action, fixed `ml-[320px]` layout breaks on mobile |
| Scrapbook | Partial | Add places + photos, but nothing persists; object URLs are created on every render and never revoked |
| About | Misleading | Claims "Join over 5k+ travellers" |
| Login | **Missing** | Navbar links to `/login`, which 404s |
| Download itinerary | Removed | Last commit removed it; `react-to-pdf` is still installed |

## 5. AI implementation review

The pipeline is six CrewAI agents run sequentially: location → weather → persona → budget →
lodging → planner. Each tool-using agent runs DuckDuckGo searches in a ReAct loop.

**Correctness bugs**

1. `budget_task(context, agent, luxury, budget)` is called as `(…, budget, luxury)`; the budget
   and travel class are swapped in the prompt.
2. `interests` is collected from the user and **never passed to any task**. The core
   personalization input is ignored.
3. The budget prompt still contains literal placeholders — "Destination: (if provided, otherwise
   general allocation)", "Trip Duration: Number of days" — the agent is never told the
   destination, duration, group size or relationship.
4. `lodging_task` is a copy-paste of the persona prompt; it never mentions the destination, budget
   or dates.
5. `lodging_agent`, `budget_agent`, `transport_agent` set only `function_calling_llm`, so their
   main LLM silently falls back to CrewAI's default OpenAI model. Two providers and two keys
   are required for one request.
6. `transport_agent` is defined but never used.
7. Tasks write `output_file`s (`travel_plan.md` …) to the working directory, so concurrent
   requests overwrite each other's files.

**Design problems**

- **Output is an unstructured markdown blob.** Nothing downstream can read it: no coordinates,
  no per-item costs, no days. `extract_locations` tries to recover places by splitting lines on
  the substrings `"at"` and `"visit"`, which match inside "Cathedral", "that", "Saturday" — it
  returns garbage, and the frontend ignores it anyway.
- **No grounding, no verification.** Weather, prices and places come from model memory or from
  scraped search snippets. Nothing checks that a suggested place exists or is in the destination
  city. The budget total is whatever the model writes; nothing adds it up.
- **Slow and blocking.** `crew.kickoff()` is synchronous inside an `async` endpoint, so one
  generation (minutes) blocks the whole server. The UI masks this with loading messages that
  rotate every 15 s regardless of real progress.
- **Refinement rewrites everything.** "Add a restaurant to day 2" re-generates the entire plan;
  unchanged days drift, and nothing records what changed.
- **Prompt-injection → XSS.** Model output (which includes scraped web text) is rendered with
  `rehype-raw`, i.e. as live HTML in the page.
- **No evaluation.** No test cases, no metrics, no way to tell whether a prompt change helped.

**Verdict:** the agent "crew" is role-play around one prompt. It needs to be rebuilt as a
pipeline in which deterministic code supplies real data (geocoding, weather, guide text) and
checks the model's output (schema, dates, place existence, arithmetic).

## 6. Backend & data

- **Storage:** `itinerary_storage: Dict[str, str]` in process memory — lost on restart,
  unbounded, and anyone who knows an ID can read or overwrite any itinerary.
- **No database, no users, no auth, no ownership.**
- **Validation:** dates must be `MM-DD-YYYY` strings; `people` and `budget` are free strings;
  no range checks.
- **Errors:** every exception becomes HTTP 500 with `str(e)`, leaking internals.
- **CORS:** `allow_origins=["*"]` together with `allow_credentials=True`.
- `main.py` is a second (Streamlit) entry point; `streamlit` is not in requirements.
- `tools/google_maps_tool.py` references an undefined `GOOGLE_MAPS_API_KEY` and is unused.
- `requirements.txt` is entirely unpinned.
- `test_api.py` is not a test: it needs a live server and sends `YYYY-MM-DD` dates that the API
  rejects with 422.

## 7. Frontend

- **Secrets committed to git:** a Cesium ion token (in `lib/cesium-config.jsx`,
  `CesiumGlobe.jsx`, `RouteFinder.jsx`, `ScrapbookComponent.jsx`) and a Google Maps API key
  (`GoogleEarthGlobe.jsx`). They are in history; **the owner must revoke them** — deleting them
  from the tree is not enough.
- Cesium is loaded three times from a CDN (v1.104) while the npm `cesium@1.128` and `resium`
  packages sit unused. Unused deps: `cesium`, `resium`, `react-to-pdf`, `react-range` (used only
  by the fake filter sidebar).
- `Logo` loads `/images/logo.png` but the folder is `public/Images` → 404 on case-sensitive
  hosts (Linux, Vercel).
- Layout: the chat panel is `fixed w-[40%] h-screen` and overlaps the globe, whose width
  animation depends on a `showChat` state that the home page never sets. Not usable on mobile.
- Accessibility: modals have no focus trap, no Escape, no `aria-modal`; options are clickable
  `div`s; a white icon on a white header; low-contrast grey-on-grey text.
- Styling: v3-style `tailwind.config.js` files are ignored by Tailwind 4; the typography plugin
  is never loaded.
- Visual identity: black + purple/pink "aurora" gradient + glassmorphism — the generic template look.

## 8. Developer experience

No tests, linters in CI, type checking, Docker, health checks or env documentation. The README
describes a project layout that does not exist, has broken (escaped) code fences, and points to
a LICENSE file that is not in the repo.

## 9. Keep / replace

| Keep | Replace |
|---|---|
| The product idea and flow: form → AI itinerary → globe → chat refinement | CrewAI crew → grounded, validated, structured pipeline |
| Next.js + React + Tailwind | JavaScript → TypeScript; Cesium + Google Maps → MapLibre globe (no token) |
| FastAPI + Pydantic | In-memory dict → SQL database with migrations, users, ownership |
| Interests, group type, travel class, budget in INR | Markdown blob → typed itinerary (days, items, coordinates, costs) |
| Community trips and the scrapbook, made real | Fake community data; non-persistent scrapbook |
| Lucide icons, team photos (About page) | Generic dark/aurora visual style |

## 10. Most critical problems (ranked)

1. Nothing works end to end: dead backend URL, failing production build, retired models.
2. Leaked credentials in git history (Cesium, Google Maps).
3. AI output is unstructured, unverified and ignores the user's interests.
4. No persistence, users or authorization; any ID can be read or modified.
5. Critical dependency vulnerabilities (Next 15.2.4).
6. Community and scrapbook are fake or ephemeral.
7. No tests, CI, or deployment path.
