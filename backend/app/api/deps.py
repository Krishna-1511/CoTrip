from __future__ import annotations

from typing import Any

from fastapi import Header

from app.core.exceptions import AppError
from app.core.security import decode_access_token
from app.repositories import user_repository


async def get_current_user(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    """Authenticate Bearer JWT and return the active MongoDB user doc (without password)."""
    if not authorization or not authorization.startswith("Bearer "):
        raise AppError(401, "Not authorized, no token")

    token = authorization.split(" ", 1)[1].strip()
    if not token:
        raise AppError(401, "Not authorized, no token")

    decoded = decode_access_token(token)
    user_id = decoded.get("id")
    if not user_id:
        raise AppError(401, "Not authorized, token failed")

    user = await user_repository.find_by_id(user_id)
    if not user:
        raise AppError(401, "Not authorized, user not found")

    user.pop("password", None)
    return user
