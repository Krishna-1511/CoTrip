from __future__ import annotations

from typing import Any

from bson import ObjectId

from app.core.database import get_db
from app.core.serializers import utc_now


async def create_media(document: dict[str, Any]) -> dict[str, Any]:
    now = utc_now()
    media_document = {**document, "createdAt": now, "updatedAt": now}
    result = await get_db().tripmedia.insert_one(media_document)
    media_document["_id"] = result.inserted_id
    return media_document


async def find_for_trip(
    trip_id: ObjectId,
    *,
    kind: str | None = None,
    album: str | None = None,
) -> list[dict[str, Any]]:
    query: dict[str, Any] = {"tripId": trip_id}
    if kind:
        query["kind"] = kind
    if album:
        query["album"] = album
    cursor = get_db().tripmedia.find(query).sort([("createdAt", -1)])
    return await cursor.to_list(length=500)


async def find_by_id(media_id: ObjectId) -> dict[str, Any] | None:
    return await get_db().tripmedia.find_one({"_id": media_id})
