# Testing Report

Every result here was produced by actually running the command shown. Environment: Windows 11,
Node 20.19.3, Python 3.12.4, Ollama with `qwen2.5:3b` (RTX 3050 4 GB). No cloud LLM key is
available in this environment.

## Baseline (original code, commit `45cf655`)

| Check | Command | Result |
|---|---|---|
| Frontend install | `npm ci` | ✅ 494 packages (~8 min, OneDrive folder) |
| Frontend build | `npx next build` | ❌ `Build optimization failed: found page without a React Component as default export in pages/routeTesting` |
| Frontend audit | `npm audit --omit=dev` | ❌ 12 vulnerabilities (3 critical, 5 high, 4 moderate) |
| Backend install | `pip install -r agent/requirements.txt` (fresh venv) | ✅ installs (unpinned → 2026 versions) |
| Backend import | `python -c "import api"` | ❌ `ImportError: Google Gen AI native provider not available, to install: uv add "crewai[google-genai]"` raised from `agents.py:35` |
| Existing tests | — | None exist. `test_api.py` is a manual script that needs a live server and sends dates the API rejects |
| UI → API | — | ❌ Frontend posts to a dead ngrok URL |

Conclusion: no user journey worked at the start of the rebuild.
