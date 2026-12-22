from __future__ import annotations

from typing import Any, Optional

from bson import ObjectId
from pymongo import ReturnDocument

from app.core.database import get_db
from app.core.serializers import to_object_id, utc_now


async def find_by_id(trip_id: str | ObjectId, *, projection: Optional[dict[str, int]] = None) -> Optional[dict[str, Any]]:
    oid = to_object_id(trip_id)
    if oid is None:
        return None
    return await get_db().trips.find_one({"_id": oid}, projection)


async def find_by_join_code(join_code: str) -> Optional[dict[str, Any]]:
    return await get_db().trips.find_one({"join_code": join_code.strip().upper()})


async def create_trip(
    *,
    title: str,
    description: Optional[str],
    total_budget: float,
    join_code: str,
    admin_id: ObjectId,
) -> dict[str, Any]:
    now = utc_now()
    doc: dict[str, Any] = {
        "title": title.strip(),
        "description": description.strip() if isinstance(description, str) else description,
        "join_code": join_code,
        "admin": admin_id,
        "admins": [admin_id],
        "members": [admin_id],
        "total_budget": float(total_budget),
        "balances": [],
        "status": "active",
        "createdAt": now,
        "updatedAt": now,
    }
    result = await get_db().trips.insert_one(doc)
    doc["_id"] = result.inserted_id
    return doc


async def find_user_trips(user_id: ObjectId) -> list[dict[str, Any]]:
    """Return trips where the user is currently a member, admin, or co-admin.

    Note: Intentionally does NOT query stale `user.trips` references so kicked users
    never regain ghost visibility on their dashboard.
    """
    cursor = get_db().trips.find(
        {
            "$or": [
                {"members": user_id},
                {"admin": user_id},
                {"admins": user_id},
            ]
        }
    ).sort([("updatedAt", -1), ("createdAt", -1)])
    return await cursor.to_list(length=500)


async def update_trip_fields(trip_id: ObjectId, updates: dict[str, Any]) -> Optional[dict[str, Any]]:
    payload = {**updates, "updatedAt": utc_now()}
    await get_db().trips.update_one({"_id": trip_id}, {"$set": payload})
    return await get_db().trips.find_one({"_id": trip_id})


async def mark_completed(
    trip_id: ObjectId,
    completed_by: ObjectId,
) -> Optional[dict[str, Any]]:
    now = utc_now()
    return await get_db().trips.find_one_and_update(
        {"_id": trip_id, "status": {"$ne": "ended"}},
        {
            "$set": {
                "status": "ended",
                "completedAt": now,
                "completedBy": completed_by,
                "updatedAt": now,
            }
        },
        return_document=ReturnDocument.AFTER,
    )


async def add_admin(trip_id: ObjectId, user_id: ObjectId) -> Optional[dict[str, Any]]:
    await get_db().trips.update_one(
        {"_id": trip_id},
        {"$addToSet": {"admins": user_id}, "$set": {"updatedAt": utc_now()}},
    )
    return await get_db().trips.find_one({"_id": trip_id})


async def remove_admin(trip_id: ObjectId, user_id: ObjectId) -> Optional[dict[str, Any]]:
    await get_db().trips.update_one(
        {"_id": trip_id},
        {"$pull": {"admins": user_id}, "$set": {"updatedAt": utc_now()}},
    )
    return await get_db().trips.find_one({"_id": trip_id})


async def remove_member_and_admin(trip_id: ObjectId, user_id: ObjectId) -> Optional[dict[str, Any]]:
    await get_db().trips.update_one(
        {"_id": trip_id},
        {
            "$pull": {"members": user_id, "admins": user_id},
            "$set": {"updatedAt": utc_now()},
        },
    )
    return await get_db().trips.find_one({"_id": trip_id})


async def set_balances(trip_id: ObjectId, balances: list[dict[str, Any]]) -> None:
    await get_db().trips.update_one(
        {"_id": trip_id},
        {"$set": {"balances": balances, "updatedAt": utc_now()}},
    )
