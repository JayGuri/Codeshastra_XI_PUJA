"""App factory: settings, database, shared HTTP client, AI planner, middleware and routers."""

import asyncio
import contextvars
import json
import logging
import secrets
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path

import httpx
from alembic import command
from alembic.config import Config
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from sqlalchemy import update

from . import errors
from .config import Settings, get_settings
from .db import make_engine, make_sessionmaker
from .models import Trip
from .routers import auth, community, journal, meta, trips
from .schemas import Progress
from .services.geo import Geocoder
from .services.llm import LLM
from .services.planner import Planner

request_id: contextvars.ContextVar[str] = contextvars.ContextVar("request_id", default="-")
log = logging.getLogger("puja")
UNSAFE = {"POST", "PUT", "PATCH", "DELETE"}


class _JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        out = {"ts": self.formatTime(record), "level": record.levelname, "logger": record.name,
               "msg": record.getMessage(), "request_id": request_id.get()}
        if record.exc_info:
            out["exc"] = self.formatException(record.exc_info)
        return json.dumps(out)


def configure_logging(s: Settings) -> None:
    handler = logging.StreamHandler()
    handler.setFormatter(_JsonFormatter() if s.json_logs else
                         logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s"))
    root = logging.getLogger()
    root.handlers = [handler]
    root.setLevel(s.log_level)
    logging.getLogger("httpx").setLevel(logging.WARNING)


def forbidden(message: str) -> JSONResponse:
    return JSONResponse({"error": {"code": "forbidden", "message": message, "details": None}}, status_code=403)


def run_migrations(database_url: str, revision: str = "head") -> None:
    cfg = Config(str(Path(__file__).resolve().parent.parent / "alembic.ini"))
    cfg.set_main_option("script_location", str(Path(__file__).resolve().parent.parent / "migrations"))
    cfg.set_main_option("sqlalchemy.url", database_url.replace("%", "%%"))  # ConfigParser interpolation
    cfg.attributes["configure_logger"] = False
    command.upgrade(cfg, revision)


def create_app(settings: Settings | None = None) -> FastAPI:
    s = settings or get_settings()
    configure_logging(s)
    engine = make_engine(s.database_url)
    sm = make_sessionmaker(engine)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        s.data_dir.mkdir(parents=True, exist_ok=True)
        await asyncio.to_thread(run_migrations, s.database_url)
        with sm() as db:  # generation tasks don't survive a restart
            msg = "The server restarted while planning. Please retry."
            db.execute(update(Trip).where(Trip.status == "generating").values(
                status="failed", error=msg, progress=Progress(stage="failed", message=msg).model_dump()))
            db.commit()
        async with httpx.AsyncClient(headers={"User-Agent": s.http_user_agent},
                                     timeout=s.http_timeout_s, follow_redirects=True) as http:
            app.state.http = http
            app.state.loop = asyncio.get_running_loop()
            app.state.geo = Geocoder(http, s, sm)
            app.state.llm = LLM(s, http) if s.llm_configured else None
            app.state.planner = Planner(app.state.llm, app.state.geo, http, s, sm)
            log.info("started env=%s llm=%s", s.app_env, app.state.llm.label if app.state.llm else "none")
            yield
            for task in list(app.state.tasks):
                task.cancel()
        engine.dispose()

    app = FastAPI(title="PUJA Travels API", version="1.0.0", lifespan=lifespan,
                  openapi_url="/api/openapi.json", docs_url="/api/docs", redoc_url=None)
    app.state.settings, app.state.engine, app.state.sessionmaker = s, engine, sm
    app.state.tasks = set()
    errors.install(app)

    @app.middleware("http")
    async def guard_and_log(request: Request, call_next):
        rid = request.headers.get("x-request-id") or uuid.uuid4().hex[:12]
        request_id.set(rid)
        path = request.url.path
        if (s.proxy_secret and path.startswith("/api/") and not path.startswith("/api/health")
                and not secrets.compare_digest(request.headers.get("x-proxy-secret", "").encode(),
                                               s.proxy_secret.encode())):
            return forbidden("Requests must come through the PUJA Travels web app")
        if request.method in UNSAFE and path.startswith("/api/"):
            origin = (request.headers.get("origin") or "").rstrip("/")
            cross = request.headers.get("sec-fetch-site") == "cross-site"
            if (origin and origin not in s.origins) or (cross and not origin):
                return forbidden("Cross-site request blocked")
        started = time.monotonic()
        response = await call_next(request)
        response.headers["X-Request-ID"] = rid
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["X-Frame-Options"] = "DENY"
        if path.startswith("/api/") and not path.startswith("/api/health"):
            log.info("%s %s %s %.0fms", request.method, request.url.path, response.status_code,
                     (time.monotonic() - started) * 1000)
        return response

    for r in (meta.router, auth.router, trips.router, community.router, journal.router):
        app.include_router(r)
    return app


app = create_app()
