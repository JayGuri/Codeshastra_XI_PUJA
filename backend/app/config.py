"""Settings, read from the environment (and backend/.env in development).

Every variable is documented in backend/.env.example.
"""

import json
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # Empty variables (a blank field on a host dashboard) keep the default instead of wiping it.
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", env_ignore_empty=True)

    app_env: Literal["development", "production", "test"] = "development"
    database_url: str = "sqlite:///./data/puja.db"
    data_dir: Path = Path("./data")
    allowed_origins: str = "http://localhost:3000"
    # When set, every /api request except /api/health must carry this value in X-Proxy-Secret.
    # The Next.js proxy adds it, so the API only answers traffic that came through the web app.
    proxy_secret: str = ""
    session_days: int = 30
    # "Continue with Google" (off until both are set). Create an OAuth client of type "Web application"
    # in Google Cloud and register <PUBLIC_URL>/api/auth/google/callback as its redirect URI.
    google_client_id: str = ""
    google_client_secret: str = ""
    # The web app's public address, for OAuth redirects. Defaults to the first ALLOWED_ORIGINS entry.
    public_url: str = ""
    cookie_secure: bool | None = None  # default: True in production
    log_json: bool | None = None  # default: True in production
    log_level: str = "INFO"

    # LLM: "anthropic" or "openai" (any OpenAI-compatible API: OpenAI, Gemini, Groq,
    # OpenRouter, Ollama…). Empty provider = AI features report "not configured".
    llm_provider: Literal["", "anthropic", "openai"] = ""
    llm_model: str = ""
    llm_api_key: str = ""
    llm_base_url: str = ""
    llm_timeout_s: float = 180
    llm_concurrency: int = Field(default=3, ge=1, le=8)
    llm_max_tokens: int = 8192
    llm_temperature: float = 0.4
    # Free backups tried in order when the primary refuses (quota, bad key, outage). JSON list of
    # OpenAI-compatible endpoints: [{"base_url": "...", "model": "...", "api_key": "..."}]
    llm_fallbacks: str = ""

    # Free data sources (override to self-hosted instances if you outgrow the public ones)
    photon_url: str = "https://photon.komoot.io"
    nominatim_url: str = "https://nominatim.openstreetmap.org"
    open_meteo_url: str = "https://api.open-meteo.com"
    open_meteo_archive_url: str = "https://archive-api.open-meteo.com"
    wikivoyage_api: str = "https://en.wikivoyage.org/w/api.php"
    wikipedia_api: str = "https://en.wikipedia.org/w/api.php"
    # Wikimedia refuses agents without a contact URL (403); set HTTP_USER_AGENT to name your own site.
    http_user_agent: str = "Safarnama/1.0 (https://www.mediawiki.org/wiki/API:Etiquette; self-hosted trip planner)"
    http_timeout_s: float = 15

    # Product limits
    max_trip_days: int = 14
    max_travelers: int = 20
    max_days_ahead: int = 365
    generations_per_day: int = 10
    refinements_per_day: int = 60
    place_lookups_per_day: int = 100
    max_photo_bytes: int = 8 * 1024 * 1024
    verify_radius_km: float = 60

    @field_validator("llm_fallbacks")
    @classmethod
    def _fallbacks_are_json(cls, v: str) -> str:
        if v.strip():
            items = json.loads(v)
            if not isinstance(items, list) or not all(
                    isinstance(i, dict) and {"base_url", "model", "api_key"} <= i.keys() for i in items):
                raise ValueError('LLM_FALLBACKS must be a JSON list of {"base_url", "model", "api_key"}')
        return v

    @field_validator("database_url")
    @classmethod
    def _psycopg_driver(cls, url: str) -> str:
        # Hosted Postgres (Neon, Supabase, Render) hands out postgres:// URLs; use the psycopg 3 driver.
        for prefix in ("postgres://", "postgresql://"):
            if url.startswith(prefix):
                return "postgresql+psycopg://" + url.removeprefix(prefix)
        return url

    @property
    def is_production(self) -> bool:
        return self.app_env == "production"

    @property
    def origins(self) -> set[str]:
        return {o.strip().rstrip("/") for o in self.allowed_origins.split(",") if o.strip()}

    @property
    def secure_cookies(self) -> bool:
        return self.is_production if self.cookie_secure is None else self.cookie_secure

    @property
    def json_logs(self) -> bool:
        return self.is_production if self.log_json is None else self.log_json

    @property
    def google_configured(self) -> bool:
        return bool(self.google_client_id and self.google_client_secret)

    @property
    def site_url(self) -> str:
        first = next((o.strip() for o in self.allowed_origins.split(",") if o.strip()), "")
        return (self.public_url or first).rstrip("/")

    @property
    def llm_configured(self) -> bool:
        if not (self.llm_provider and self.llm_model):
            return False
        if self.llm_provider == "anthropic":
            return bool(self.llm_api_key)
        # OpenAI-compatible: a local server (Ollama) needs no key, hosted ones do.
        return bool(self.llm_base_url) or bool(self.llm_api_key)


@lru_cache
def get_settings() -> Settings:
    return Settings()
