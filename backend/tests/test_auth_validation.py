from __future__ import annotations

from typing import Any

import pytest
import httpx
from bson import ObjectId
from pydantic import ValidationError

from app.core import config
from app.core.config import Settings
from app.core.exceptions import AppError
from app.core.security import hash_password
from app.main import create_app
from app.schemas.auth import LoginRequest, RegisterRequest
from app.services import auth_service


@pytest.mark.parametrize(
    "email",
    [
        "not-an-email",
        "person@@example.com",
        "person example@example.com",
        "@example.com",
        "person@",
    ],
)
def test_auth_requests_reject_malformed_emails(email: str):
    with pytest.raises(ValidationError):
        RegisterRequest(username="Traveler", email=email, password="StrongPass123!")

    with pytest.raises(ValidationError):
        LoginRequest(email=email, password="existing-password")


def test_auth_requests_normalize_email():
    register = RegisterRequest(
        username="Traveler",
        email="  Traveler@Example.COM ",
        password="StrongPass123!",
    )
    login = LoginRequest(email=" Traveler@Example.COM ", password="legacy7")

    assert str(register.email) == "traveler@example.com"
    assert str(login.email) == "traveler@example.com"


@pytest.mark.asyncio
async def test_register_endpoint_rejects_malformed_email():
    app = create_app()
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.post(
            "/api/auth/register",
            json={
                "username": "Traveler",
                "email": "not-an-email",
                "password": "StrongPass123!",
            },
        )

    assert response.status_code == 400
    assert "email" in response.json()["message"].lower()


@pytest.mark.parametrize(
    "password",
    [
        "short",
        "alllowercase1!",
        "ALLUPPERCASE1!",
        "NoNumber!!!",
        "NoSpecial123",
    ],
)
def test_registration_rejects_weak_passwords(password: str):
    with pytest.raises(ValidationError):
        RegisterRequest(username="Traveler", email="traveler@example.com", password=password)


@pytest.mark.asyncio
async def test_valid_registration_normalizes_email_and_stores_password_hash(monkeypatch):
    monkeypatch.setenv("JWT_SECRET", "test-secret-key-for-auth-validation")
    config.get_settings.cache_clear()
    inserted: dict[str, Any] = {}

    async def find_by_email(email: str) -> None:
        assert email == "traveler@example.com"
        return None

    async def create_user(**user_data: Any) -> dict[str, Any]:
        inserted.update(user_data)
        return {"_id": ObjectId(), **user_data}

    monkeypatch.setattr(auth_service.user_repository, "find_by_email", find_by_email)
    monkeypatch.setattr(auth_service.user_repository, "create_user", create_user)

    try:
        result = await auth_service.register_user(
            username=" Traveler ",
            email=" Traveler@Example.COM ",
            password="StrongPass123!",
        )
    finally:
        config.get_settings.cache_clear()

    assert inserted["username"] == "Traveler"
    assert inserted["email"] == "traveler@example.com"
    assert inserted["password"] != "StrongPass123!"
    assert result["token"]
    assert result["user"]["email"] == "traveler@example.com"
    assert "password" not in result["user"]


@pytest.mark.asyncio
async def test_legacy_user_can_log_in_with_existing_password(monkeypatch):
    monkeypatch.setenv("JWT_SECRET", "test-secret-key-for-auth-validation")
    config.get_settings.cache_clear()
    legacy_password = "olderpw"
    user = {
        "_id": ObjectId(),
        "username": "Legacy Traveler",
        "email": "legacy@example.com",
        "password": hash_password(legacy_password),
        "profilePic": None,
        "trips": [],
    }
    looked_up_emails: list[str] = []

    async def find_by_email(email: str) -> dict[str, Any]:
        looked_up_emails.append(email)
        return user

    monkeypatch.setattr(auth_service.user_repository, "find_by_email", find_by_email)

    try:
        result = await auth_service.login_user(
            email=" Legacy@Example.COM ",
            password=legacy_password,
        )
    finally:
        config.get_settings.cache_clear()

    assert looked_up_emails == ["legacy@example.com"]
    assert result["token"]
    assert result["user"]["email"] == "legacy@example.com"


def test_production_settings_fail_fast_without_strong_jwt_secret():
    with pytest.raises(ValidationError, match="JWT_SECRET"):
        Settings(
            _env_file=None,
            app_env="production",
            jwt_secret="",
            mongo_uri="mongodb+srv://db.example.net/tripper",
            client_url="https://tripper.example.com",
        )

    with pytest.raises(ValidationError, match="JWT_SECRET"):
        Settings(
            _env_file=None,
            app_env="production",
            jwt_secret="too-short",
            mongo_uri="mongodb+srv://db.example.net/tripper",
            client_url="https://tripper.example.com",
        )


def test_production_settings_require_external_database_and_https_frontend():
    with pytest.raises(ValidationError, match="MONGO_URI"):
        Settings(
            _env_file=None,
            app_env="production",
            jwt_secret="test-secret-key-at-least-32-characters",
            client_url="https://tripper.example.com",
        )

    with pytest.raises(ValidationError, match="CLIENT_URL"):
        Settings(
            _env_file=None,
            app_env="production",
            jwt_secret="test-secret-key-at-least-32-characters",
            mongo_uri="mongodb+srv://db.example.net/tripper",
        )

    with pytest.raises(ValidationError, match="CLIENT_URL"):
        Settings(
            _env_file=None,
            app_env="production",
            jwt_secret="test-secret-key-at-least-32-characters",
            mongo_uri="mongodb+srv://db.example.net/tripper",
            client_url="https://tripper.example.com/app",
        )


def test_production_cors_excludes_local_development_origins():
    settings = Settings(
        _env_file=None,
        app_env="production",
        jwt_secret="test-secret-key-at-least-32-characters",
        mongo_uri="mongodb+srv://db.example.net/tripper",
        client_url="https://tripper.example.com,https://www.tripper.example.com/",
    )

    assert settings.allowed_origins == [
        "https://tripper.example.com",
        "https://www.tripper.example.com",
    ]


def test_app_creation_fails_fast_for_missing_production_jwt_secret(monkeypatch):
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("JWT_SECRET", "")
    config.get_settings.cache_clear()

    try:
        with pytest.raises(ValidationError, match="JWT_SECRET"):
            create_app()
    finally:
        config.get_settings.cache_clear()


def test_development_settings_allow_unset_jwt_secret():
    settings = Settings(_env_file=None, app_env="development", jwt_secret="")

    assert settings.jwt_secret == ""


@pytest.mark.asyncio
async def test_service_rejects_weak_password_even_without_request_schema():
    with pytest.raises(AppError, match="Password must be at least 8 characters"):
        await auth_service.register_user(
            username="Traveler",
            email="traveler@example.com",
            password="password123",
        )
