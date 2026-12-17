# Safarnama polish: free, reliable and good-looking

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Make every page reliable on free hosting, give the globe crisp imagery that suits the light theme, and remove the remaining rough edges in the interface.

**Architecture:** Three independent tasks:
- **Backend:** the AI client tries a list of free OpenAI-compatible providers in order.
- **Frontend globe:** changes to how the viewer is configured.
- **Frontend UI:** a pass over every page, with screenshot review and repeated fixes.

**Tech Stack:** FastAPI + httpx, Next.js 16 + Tailwind 4, CesiumJS 1.148.

## Global Constraints
- The running cost must stay at zero.
  - Only free tiers or keyless services: Gemini, Groq and Cerebras free API keys, Esri, OSRM, Wikipedia and Open-Meteo.
  - No new paid service and no new npm or pip dependency.
- No fake data. When a service fails, the app says so plainly.
- Commits must not include co-author lines.

## Review Focus
- **Every AI provider is rate-limited:** the user gets the plain quota message, not a crash. Pinned by `test_llm_falls_back_on_quota`.
- **A fallback provider is configured but its key is wrong (401):** the next provider is tried. Same test, with a 401 case.
- **No WebGL:** the planner still works, and a fallback message replaces the globe. This already exists; I'll check it manually.
- **Mobile at 390 px wide:** the planner, trip page and community pages don't scroll sideways. Checked with screenshots.
- **Long place names on the globe labels:** labels are cut short with an ellipsis. Checked with screenshots.

---

### Task 1: AI fallback chain (backend)
**Files:**
- Modify `backend/app/config.py`, adding `llm_fallbacks: str = ""`. It holds JSON: a list of `{"base_url", "model", "api_key"}` entries.
- Modify `backend/app/services/llm.py`.
- Add a test to `backend/tests/test_services.py`.

**How it works:**
- `LLM._call` tries the primary provider, then each fallback in order.
- It moves on to the next provider on a quota error (429), an authentication error (401/403), a server error (5xx) or a network failure.
- A schema error (a badly formed answer) is retried on the same provider and does not trigger a switch.

- [ ] Write `test_llm_falls_back_on_quota`. Using respx, the primary returns 429 every time and the fallback returns valid JSON. Assert that the result comes from the fallback.
- [ ] Implement the chain. Send `reasoning_effort` only to Gemini Flash.
- [ ] Run `ruff`; all of `pytest` must pass.
- [ ] Document free keys in `render.yaml` and `docs/DEPLOY.md`:
  - `LLM_FALLBACKS='[{"base_url":"https://api.groq.com/openai/v1","model":"llama-3.3-70b-versatile","api_key":"..."}]'`

### Task 2: Globe quality
**Files:** `frontend/src/lib/cesium.ts` and `frontend/src/components/Globe.tsx`.

- [ ] Draw at full screen sharpness: `useBrowserRecommendedResolution: false`, `resolutionScale = min(devicePixelRatio, 2)`, `msaaSamples: 4`, and FXAA on.
- [ ] Imagery: Esri World Imagery (keyless, up to zoom 19) replaces EOX Sentinel (zoom 14). Tune it to match the cream theme: saturation 0.75, brightness 1.05, gamma 1.05.
- [ ] Labels: draw at twice the size and scale down by half so text is sharp. Cut long names to 28 characters.
- [ ] Planner page: the globe fills its panel. Remove the empty card.
- [ ] Check with screenshots: the globe edge is smooth, and city-level streets are sharp.

### Task 3: Interface pass, with review and repeats
- [ ] Form fields: white background, visible border, a terracotta focus ring.
- [ ] Footer credits: correct the wording.
- [ ] Take screenshots of home, plan, trips, trip page, community, community detail, journal, sign-in and about, at 1440 px and 390 px wide. Fix what looks wrong, take them again, and repeat until clean.
- [ ] Check that lint, tsc, vitest and the build pass, then commit and push.
