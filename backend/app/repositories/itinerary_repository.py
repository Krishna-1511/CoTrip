from __future__ import annotations

from datetime import datetime
from typing import Any, Optional

from bson import ObjectId

from app.core.database import get_db
from app.core.serializers import to_object_id, utc_now


async def find_by_id(item_id: str | ObjectId) -> Optional[dict[str, Any]]:
    oid = to_object_id(item_id)
    if oid is None:
        return None
    return await get_db().itineraryitems.find_one({"_id": oid})


async def find_for_trip(
    trip_id: ObjectId,
    *,
    visited: Optional[bool] = None,
) -> list[dict[str, Any]]:
    query: dict[str, Any] = {"tripId": trip_id}
    if visited is not None:
        query["visited"] = visited
    cursor = get_db().itineraryitems.find(query).sort([("position", 1), ("scheduled_time", 1)])
    return await cursor.to_list(length=1000)


async def create_item(
    *,
    trip_id: ObjectId,
    location_name: str,
    coordinates: list[float] | None,
    estimated_cost: float,
    priority_score: int,
    scheduled_time: datetime,
    position: int = 0,
) -> dict[str, Any]:
    now = utc_now()
    doc: dict[str, Any] = {
        "tripId": trip_id,
        "location_name": location_name.strip(),
        "location": (
            {
                "type": "Point",
                "coordinates": [float(coordinates[0]), float(coordinates[1])],
            }
            if coordinates is not None
            else None
        ),
        "estimated_cost": float(estimated_cost),
        "priority_score": int(priority_score),
        "scheduled_time": scheduled_time,
        "position": position,
        "visited": False,
        "isSkipped": False,
        "createdAt": now,
        "updatedAt": now,
    }
    result = await get_db().itineraryitems.insert_one(doc)
    doc["_id"] = result.inserted_id
    return doc


async def set_position(item_id: ObjectId, position: int) -> Optional[dict[str, Any]]:
    await get_db().itineraryitems.update_one(
        {"_id": item_id},
        {"$set": {"position": position, "updatedAt": utc_now()}},
    )
    return await get_db().itineraryitems.find_one({"_id": item_id})


async def update_item(item_id: ObjectId, updates: dict[str, Any]) -> Optional[dict[str, Any]]:
    payload = {**updates, "updatedAt": utc_now()}
    await get_db().itineraryitems.update_one({"_id": item_id}, {"$set": payload})
    return await get_db().itineraryitems.find_one({"_id": item_id})


async def delete_item(item_id: ObjectId) -> bool:
    result = await get_db().itineraryitems.delete_one({"_id": item_id})
    return result.deleted_count > 0
