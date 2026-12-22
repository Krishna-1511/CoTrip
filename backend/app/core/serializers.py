from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Optional

from bson import ObjectId
from bson.errors import InvalidId


def to_object_id(value: str | ObjectId | None) -> Optional[ObjectId]:
    """Safely parse a MongoDB ObjectId string; return None if invalid."""
    if value is None:
        return None
    if isinstance(value, ObjectId):
        return value
    try:
        return ObjectId(str(value))
    except (InvalidId, TypeError, ValueError):
        return None


def is_valid_object_id(value: Any) -> bool:
    return to_object_id(value) is not None


def format_js_iso(dt: datetime) -> str:
    """Format a datetime exactly like JavaScript `Date.prototype.toISOString()`.

    Example: `2026-12-21T09:37:55.123Z`
    This preserves SHA-256 hash parity with the original Node.js Expense ledger.
    """
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    else:
        dt = dt.astimezone(timezone.utc)
    millis = dt.microsecond // 1000
    return dt.strftime("%Y-%m-%dT%H:%M:%S") + f".{millis:03d}Z"


def utc_now() -> datetime:
    """Current UTC timestamp truncated to milliseconds to match MongoDB/JS Date precision."""
    now = datetime.now(timezone.utc)
    return now.replace(microsecond=(now.microsecond // 1000) * 1000)


def serialize_doc(value: Any) -> Any:
    """Recursively convert MongoDB types (`ObjectId`, `datetime`) into JSON-safe values."""
    if isinstance(value, ObjectId):
        return str(value)
    if isinstance(value, datetime):
        return format_js_iso(value)
    if isinstance(value, list):
        return [serialize_doc(item) for item in value]
    if isinstance(value, dict):
        return {k: serialize_doc(v) for k, v in value.items()}
    return value


def serialize_user(user: Optional[dict[str, Any]], *, include_full: bool = True) -> Optional[dict[str, Any]]:
    """Serialize a User document while ALWAYS stripping `password`."""
    if not user:
        return None
    if include_full:
        sanitized = {k: v for k, v in user.items() if k != "password"}
        return serialize_doc(sanitized)
    return {
        "_id": str(user["_id"]),
        "username": user.get("username", ""),
        "profilePic": user.get("profilePic"),
    }
