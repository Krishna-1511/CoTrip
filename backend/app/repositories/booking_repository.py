from __future__ import annotations

from datetime import datetime
from typing import Any

from bson import ObjectId

from app.core.database import get_db
from app.core.serializers import utc_now


async def create_booking(
    *,
    trip_id: ObjectId,
    created_by: ObjectId,
    created_by_name: str,
    transport_type: str,
    provider: str,
    reference: str | None,
    departure_time: datetime | None,
    pickup_point: str | None,
    cancellation_deadline: datetime | None,
) -> dict[str, Any]:
    now = utc_now()
    document: dict[str, Any] = {
        "tripId": trip_id,
        "createdBy": created_by,
        "createdByName": created_by_name,
        "transport_type": transport_type,
        "provider": provider.strip(),
        "reference": reference.strip() if reference else None,
        "departure_time": departure_time,
        "pickup_point": pickup_point.strip() if pickup_point else None,
        "cancellation_deadline": cancellation_deadline,
        "createdAt": now,
        "updatedAt": now,
    }
    result = await get_db().tripbookings.insert_one(document)
    document["_id"] = result.inserted_id
    return document


async def find_for_trip(trip_id: ObjectId) -> list[dict[str, Any]]:
    cursor = get_db().tripbookings.find({"tripId": trip_id}).sort(
        [("departure_time", 1), ("createdAt", -1)]
    )
    return await cursor.to_list(length=500)


async def find_by_id(booking_id: ObjectId) -> dict[str, Any] | None:
    return await get_db().tripbookings.find_one({"_id": booking_id})


async def update_booking(
    booking_id: ObjectId,
    updates: dict[str, Any],
) -> dict[str, Any] | None:
    await get_db().tripbookings.update_one(
        {"_id": booking_id},
        {"$set": {**updates, "updatedAt": utc_now()}},
    )
    return await find_by_id(booking_id)


async def delete_booking(booking_id: ObjectId) -> bool:
    result = await get_db().tripbookings.delete_one({"_id": booking_id})
    return result.deleted_count == 1
