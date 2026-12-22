from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import List
from urllib.parse import urlparse

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    """Application settings loaded from environment variables / `.env`."""

    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = "development"
    port: int = 5000
    mongo_uri: str = "mongodb://127.0.0.1:27017/project-tripper"
    jwt_secret: str = ""
    jwt_algorithm: str = "HS256"
    jwt_expire_days: int = 30
    google_client_id: str = ""
    client_url: str = ""
    max_body_bytes: int = 2 * 1024 * 1024  # 2 MB (matches Express JSON limit)
    nominatim_base_url: str = "https://nominatim.openstreetmap.org"
    nominatim_user_agent: str = "Tripper/1.0"
    osrm_base_url: str = "https://router.project-osrm.org"
    open_meteo_base_url: str = "https://api.open-meteo.com/v1/forecast"
    openai_api_key: str = ""
    openai_api_base_url: str = "https://api.openai.com/v1"
    openai_model: str = "gpt-4.1-mini"
    ai_provider: str = "ollama"
    ollama_base_url: str = "http://127.0.0.1:11434"
    ollama_model: str = "llama3.2:3b"
    ai_provider_timeout_seconds: float = Field(default=12.0, ge=1, le=60)
    trip_media_storage_path: str = ""
    trip_media_max_file_bytes: int = Field(default=20 * 1024 * 1024, ge=1, le=100 * 1024 * 1024)

    @model_validator(mode="after")
    def validate_production_secrets(self) -> Settings:
        if self.app_env.strip().lower() in {"prod", "production"}:
            if len(self.jwt_secret) < 32:
                raise ValueError(
                    "JWT_SECRET must be configured with at least 32 characters in production"
                )
            mongo = urlparse(self.mongo_uri)
            if (
                mongo.scheme not in {"mongodb", "mongodb+srv"}
                or not mongo.hostname
                or mongo.hostname.lower() in {"localhost", "127.0.0.1", "::1"}
            ):
                raise ValueError("MONGO_URI must point to a reachable production MongoDB in production")
            origins = [origin.strip() for origin in self.client_url.split(",") if origin.strip()]
            parsed_origins = [urlparse(origin) for origin in origins]
            if not origins or any(
                parsed.scheme != "https"
                or not parsed.hostname
                or parsed.hostname.lower() in {"localhost", "127.0.0.1", "::1"}
                or parsed.path not in {"", "/"}
                or parsed.query
                or parsed.fragment
                or parsed.username
                or parsed.password
                for parsed in parsed_origins
            ):
                raise ValueError("CLIENT_URL must contain one or more HTTPS frontend origins in production")
        return self

    @property
    def allowed_origins(self) -> List[str]:
        is_production = self.app_env.strip().lower() in {"prod", "production"}
        base = [] if is_production else [
            "http://localhost:5173",
            "http://localhost:5174",
            "http://localhost:5175",
        ]
        extras = [
            origin.strip().rstrip("/")
            for origin in (self.client_url or "").split(",")
            if origin.strip()
        ]
        # Preserve order while deduplicating
        return list(dict.fromkeys([*base, *extras]))

    @property
    def database_name(self) -> str:
        """Extract DB name from MONGO_URI path, falling back to `project-tripper`."""
        parsed = urlparse(self.mongo_uri)
        path = (parsed.path or "").lstrip("/")
        if path:
            return path.split("/")[0]
        return "project-tripper"


@lru_cache
def get_settings() -> Settings:
    return Settings()
