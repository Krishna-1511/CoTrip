from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

import bcrypt
import jwt
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token

from app.core.config import get_settings
from app.core.exceptions import AppError


PASSWORD_STRENGTH_ERROR = (
    "Password must be at least 8 characters and include an uppercase letter, "
    "a lowercase letter, a number, and a special character"
)


def password_strength_error(password: str) -> str | None:
    """Return the registration password policy error, if any."""
    meets_requirements = (
        len(password) >= 8
        and any("A" <= character <= "Z" for character in password)
        and any("a" <= character <= "z" for character in password)
        and any("0" <= character <= "9" for character in password)
        and any(
            not (
                "A" <= character <= "Z"
                or "a" <= character <= "z"
                or "0" <= character <= "9"
            )
            for character in password
        )
    )
    return None if meets_requirements else PASSWORD_STRENGTH_ERROR


def hash_password(plain_password: str) -> str:
    """Hash a plaintext password using bcrypt."""
    salt = bcrypt.gensalt(rounds=10)
    return bcrypt.hashpw(plain_password.encode("utf-8"), salt).decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify a plaintext password against a stored bcrypt hash (Node `bcryptjs` compatible)."""
    try:
        return bcrypt.checkpw(
            plain_password.encode("utf-8"),
            hashed_password.encode("utf-8"),
        )
    except (ValueError, TypeError):
        return False


def create_access_token(user_id: str) -> str:
    """Sign a JWT with payload `{"id": user_id}` matching the existing Express contract."""
    settings = get_settings()
    if not settings.jwt_secret:
        raise AppError(500, "JWT_SECRET is not configured on the server")

    expire = datetime.now(timezone.utc) + timedelta(days=settings.jwt_expire_days)
    payload = {
        "id": str(user_id),
        "exp": expire,
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> dict[str, Any]:
    """Decode and validate a JWT access token."""
    settings = get_settings()
    if not settings.jwt_secret:
        raise AppError(500, "JWT_SECRET is not configured on the server")

    try:
        return jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=[settings.jwt_algorithm],
        )
    except jwt.PyJWTError as exc:
        raise AppError(401, "Not authorized, token failed") from exc


def verify_google_id_token(token: str) -> dict[str, Any]:
    """Verify a Google OAuth ID token against `GOOGLE_CLIENT_ID`."""
    settings = get_settings()
    if not settings.google_client_id:
        raise AppError(500, "Google authentication is not configured on the server")

    try:
        payload = google_id_token.verify_oauth2_token(
            token,
            google_requests.Request(),
            settings.google_client_id,
        )
    except Exception as exc:  # noqa: BLE001
        raise AppError(401, "Google authentication failed") from exc

    if not payload.get("email") or not payload.get("email_verified"):
        raise AppError(400, "Google account email could not be verified")

    return payload
