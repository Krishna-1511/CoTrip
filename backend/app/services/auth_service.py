from __future__ import annotations

from typing import Any

from app.core.exceptions import AppError
from app.core.security import (
    create_access_token,
    hash_password,
    password_strength_error,
    verify_google_id_token,
    verify_password,
)
from app.core.serializers import serialize_user
from app.repositories import user_repository


def _username_from_google_payload(payload: dict[str, Any]) -> str:
    name = (payload.get("name") or "").strip()
    if name:
        return name
    email = (payload.get("email") or "").strip()
    if email and "@" in email:
        return email.split("@")[0]
    return "Tripper User"


async def register_user(*, username: str, email: str, password: str) -> dict[str, Any]:
    clean_username = (username or "").strip()
    clean_email = (email or "").strip().lower()

    if not clean_username or not clean_email or not password:
        raise AppError(400, "Please provide all fields")

    password_error = password_strength_error(password)
    if password_error:
        raise AppError(400, password_error)

    existing = await user_repository.find_by_email(clean_email)
    if existing:
        raise AppError(400, "Email already in use")

    user = await user_repository.create_user(
        username=clean_username,
        email=clean_email,
        password=hash_password(password),
    )

    token = create_access_token(str(user["_id"]))
    return {
        "user": serialize_user(user),
        "token": token,
    }


async def login_user(*, email: str, password: str) -> dict[str, Any]:
    clean_email = (email or "").strip().lower()
    if not clean_email or not password:
        raise AppError(400, "Please provide all fields")

    user = await user_repository.find_by_email(clean_email)
    if not user:
        raise AppError(400, "Invalid credentials")

    if not user.get("password"):
        raise AppError(400, "This account uses Google sign-in. Continue with Google.")

    if not verify_password(password, user["password"]):
        raise AppError(400, "Invalid credentials")

    token = create_access_token(str(user["_id"]))
    return {
        "user": serialize_user(user),
        "token": token,
    }


async def google_login_user(*, id_token: str) -> dict[str, Any]:
    if not id_token:
        raise AppError(400, "Google token is required")

    payload = verify_google_id_token(id_token)
    clean_email = payload["email"].strip().lower()

    user = await user_repository.find_by_email(clean_email)
    if not user:
        user = await user_repository.create_user(
            username=_username_from_google_payload(payload),
            email=clean_email,
            google_id=payload.get("sub"),
            profile_pic=payload.get("picture"),
        )
    else:
        updates: dict[str, Any] = {}
        if not user.get("googleId") and payload.get("sub"):
            updates["googleId"] = payload["sub"]
        if not user.get("profilePic") and payload.get("picture"):
            updates["profilePic"] = payload["picture"]
        if updates:
            updated = await user_repository.update_user_fields(user["_id"], updates)
            if updated:
                user = updated

    token = create_access_token(str(user["_id"]))
    return {
        "user": serialize_user(user),
        "token": token,
    }
