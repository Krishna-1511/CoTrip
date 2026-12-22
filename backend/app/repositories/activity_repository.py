from __future__ import annotations

from typing import Any, Optional

from bson import ObjectId

from app.core.database import get_db
from app.core.serializers import utc_now


async def create_activity(
    *,
    trip_id: ObjectId,
    user_id: Optional[ObjectId],
    text: str,
    activity_type: str = "chat",
) -> dict[str, Any]:
    doc: dict[str, Any] = {
        "tripId": trip_id,
        "userId": user_id,
        "text": text.strip(),
        "type": activity_type if activity_type in ("chat", "system") else "chat",
        "createdAt": utc_now(),
    }
    result = await get_db().activities.insert_one(doc)
    doc["_id"] = result.inserted_id
    return doc


async def find_for_trip(trip_id: ObjectId) -> list[dict[str, Any]]:
    cursor = get_db().activities.find({"tripId": trip_id}).sort([("createdAt", 1)])
    return await cursor.to_list(length=1000)
