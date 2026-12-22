from __future__ import annotations

from typing import Any, Optional

from bson import ObjectId

from app.core.exceptions import AppError
from app.core.serializers import serialize_doc, serialize_user, to_object_id
from app.repositories import activity_repository, trip_repository, user_repository


async def _populate_activity_user(activity: dict[str, Any]) -> dict[str, Any]:
    out = dict(activity)
    uid = out.get("userId")
    if uid is not None:
        user = await user_repository.find_by_id(uid)
        out["userId"] = serialize_user(user, include_full=False) if user else None
    return serialize_doc(out)


async def log_activity(
    *,
    trip_id: str | ObjectId,
    user_id: Optional[str | ObjectId],
    text: str,
    activity_type: str = "system",
) -> dict[str, Any]:
    t_oid = to_object_id(trip_id)
    if t_oid is None:
        raise AppError(400, "Invalid tripId")
    u_oid = to_object_id(user_id) if user_id else None
    created = await activity_repository.create_activity(
        trip_id=t_oid,
        user_id=u_oid,
        text=text,
        activity_type=activity_type,
    )
    return await _populate_activity_user(created)


async def get_trip_activities(*, trip_id: str, requester_id: str) -> list[dict[str, Any]]:
    t_oid = to_object_id(trip_id)
    if t_oid is None:
        raise AppError(400, "Invalid tripId")

    trip = await trip_repository.find_by_id(t_oid, projection={"members": 1, "admin": 1, "admins": 1})
    if not trip:
        raise AppError(404, "Trip not found")

    member_ids = {str(m) for m in trip.get("members", [])}
    if str(requester_id) not in member_ids:
        raise AppError(403, "Forbidden")

    activities = await activity_repository.find_for_trip(t_oid)
    user_ids = [str(a["userId"]) for a in activities if a.get("userId") is not None]
    users_map = await user_repository.find_many_by_ids(user_ids, projection={"username": 1, "profilePic": 1})

    populated: list[dict[str, Any]] = []
    for activity in activities:
        item = dict(activity)
        raw_uid = item.get("userId")
        if raw_uid is not None:
            uid_str = str(raw_uid)
            item["userId"] = serialize_user(users_map[uid_str], include_full=False) if uid_str in users_map else None
        populated.append(serialize_doc(item))
    return populated
