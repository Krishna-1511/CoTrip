from __future__ import annotations

from datetime import datetime
from typing import Any

from bson import ObjectId
from pymongo import ReturnDocument

from app.core.database import get_db
from app.core.serializers import utc_now


async def create_suggestion(
    *,
    trip_id: ObjectId,
    location_name: str,
    coordinates: list[float] | None,
    address: str | None,
    estimated_cost: float | None,
    requester_id: ObjectId,
    requester_name: str,
) -> dict[str, Any]:
    now = utc_now()
    document: dict[str, Any] = {
        "tripId": trip_id,
        "location_name": location_name.strip(),
        "coordinates": [float(value) for value in coordinates] if coordinates else None,
        "address": address.strip() if address else None,
        "estimated_cost": float(estimated_cost) if estimated_cost is not None else None,
        "suggestedBy": requester_id,
        "suggestedByName": requester_name,
        "votes": [],
        "comments": [],
        "status": "pending",
        "createdAt": now,
        "updatedAt": now,
    }
    result = await get_db().stopsuggestions.insert_one(document)
    document["_id"] = result.inserted_id
    return document


async def find_for_trip(trip_id: ObjectId) -> list[dict[str, Any]]:
    cursor = get_db().stopsuggestions.find({"tripId": trip_id}).sort(
        [("createdAt", -1), ("_id", -1)]
    )
    return await cursor.to_list(length=500)


async def find_by_id(suggestion_id: ObjectId) -> dict[str, Any] | None:
    return await get_db().stopsuggestions.find_one({"_id": suggestion_id})


async def add_vote(suggestion_id: ObjectId, user_id: ObjectId) -> dict[str, Any] | None:
    await get_db().stopsuggestions.update_one(
        {"_id": suggestion_id, "status": "pending"},
        {"$addToSet": {"votes": user_id}, "$set": {"updatedAt": utc_now()}},
    )
    return await find_by_id(suggestion_id)


async def remove_vote(suggestion_id: ObjectId, user_id: ObjectId) -> dict[str, Any] | None:
    await get_db().stopsuggestions.update_one(
        {"_id": suggestion_id, "status": "pending"},
        {"$pull": {"votes": user_id}, "$set": {"updatedAt": utc_now()}},
    )
    return await find_by_id(suggestion_id)


async def add_comment(
    suggestion_id: ObjectId,
    *,
    user_id: ObjectId,
    username: str,
    text: str,
    created_at: datetime,
) -> dict[str, Any] | None:
    await get_db().stopsuggestions.update_one(
        {"_id": suggestion_id, "status": "pending"},
        {
            "$push": {
                "comments": {
                    "userId": user_id,
                    "username": username,
                    "text": text,
                    "createdAt": created_at,
                }
            },
            "$set": {"updatedAt": utc_now()},
        },
    )
    return await find_by_id(suggestion_id)


async def claim_pending_suggestion(suggestion_id: ObjectId) -> dict[str, Any] | None:
    return await get_db().stopsuggestions.find_one_and_update(
        {"_id": suggestion_id, "status": "pending"},
        {"$set": {"status": "approving", "updatedAt": utc_now()}},
        return_document=ReturnDocument.AFTER,
    )


async def set_status(
    suggestion_id: ObjectId,
    *,
    status: str,
    updates: dict[str, Any] | None = None,
) -> dict[str, Any] | None:
    payload = {"status": status, "updatedAt": utc_now(), **(updates or {})}
    await get_db().stopsuggestions.update_one(
        {"_id": suggestion_id},
        {"$set": payload},
    )
    return await find_by_id(suggestion_id)


async def reject_pending_suggestion(suggestion_id: ObjectId, requester_id: ObjectId) -> bool:
    result = await get_db().stopsuggestions.update_one(
        {"_id": suggestion_id, "status": "pending"},
        {
            "$set": {
                "status": "rejected",
                "rejectedBy": requester_id,
                "updatedAt": utc_now(),
            }
        },
    )
    return result.modified_count == 1


async def reset_approving_suggestion(suggestion_id: ObjectId) -> None:
    await get_db().stopsuggestions.update_one(
        {"_id": suggestion_id, "status": "approving"},
        {"$set": {"status": "pending", "updatedAt": utc_now()}},
    )
