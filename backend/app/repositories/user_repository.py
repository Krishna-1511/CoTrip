from __future__ import annotations

from typing import Any, Optional

from bson import ObjectId

from app.core.database import get_db
from app.core.serializers import to_object_id, utc_now


async def find_by_email(email: str) -> Optional[dict[str, Any]]:
    normalized = (email or "").strip().lower()
    if not normalized:
        return None
    return await get_db().users.find_one({"email": normalized})


async def find_by_id(user_id: str | ObjectId) -> Optional[dict[str, Any]]:
    oid = to_object_id(user_id)
    if oid is None:
        return None
    return await get_db().users.find_one({"_id": oid})


async def find_many_by_ids(
    user_ids: list[str | ObjectId],
    *,
    projection: Optional[dict[str, int]] = None,
) -> dict[str, dict[str, Any]]:
    oids = [oid for uid in user_ids if (oid := to_object_id(uid)) is not None]
    if not oids:
        return {}
    unique_oids = list(dict.fromkeys(oids))
    cursor = get_db().users.find({"_id": {"$in": unique_oids}}, projection)
    docs = await cursor.to_list(length=len(unique_oids))
    return {str(doc["_id"]): doc for doc in docs}


async def create_user(
    *,
    username: str,
    email: str,
    password: Optional[str] = None,
    google_id: Optional[str] = None,
    profile_pic: Optional[str] = None,
) -> dict[str, Any]:
    now = utc_now()
    doc: dict[str, Any] = {
        "username": username.strip(),
        "email": email.strip().lower(),
        "password": password,
        "googleId": google_id,
        "profilePic": profile_pic,
        "trips": [],
        "createdAt": now,
        "updatedAt": now,
    }
    result = await get_db().users.insert_one(doc)
    doc["_id"] = result.inserted_id
    return doc


async def update_user_fields(user_id: str | ObjectId, updates: dict[str, Any]) -> Optional[dict[str, Any]]:
    oid = to_object_id(user_id)
    if oid is None:
        return None
    payload = {**updates, "updatedAt": utc_now()}
    await get_db().users.update_one({"_id": oid}, {"$set": payload})
    return await get_db().users.find_one({"_id": oid})


async def add_trip_to_user(user_id: str | ObjectId, trip_id: str | ObjectId) -> None:
    u_oid = to_object_id(user_id)
    t_oid = to_object_id(trip_id)
    if u_oid is None or t_oid is None:
        return
    await get_db().users.update_one(
        {"_id": u_oid},
        {"$addToSet": {"trips": t_oid}, "$set": {"updatedAt": utc_now()}},
    )


async def remove_trip_from_user(user_id: str | ObjectId, trip_id: str | ObjectId) -> None:
    u_oid = to_object_id(user_id)
    t_oid = to_object_id(trip_id)
    if u_oid is None or t_oid is None:
        return
    await get_db().users.update_one(
        {"_id": u_oid},
        {"$pull": {"trips": t_oid}, "$set": {"updatedAt": utc_now()}},
    )
