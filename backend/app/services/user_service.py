from __future__ import annotations

import re
from typing import Any

from app.core.database import get_db
from app.core.exceptions import AppError
from app.core.serializers import serialize_doc, serialize_user, utc_now
from app.repositories import user_repository

SUPPORTED_IMAGE_RE = re.compile(r"^data:image/(png|jpe?g|webp|gif);base64,")
MAX_PROFILE_PIC_LEN = 1_500_000


async def update_profile_picture(*, user_id: str, profile_pic: str) -> dict[str, Any]:
    if not profile_pic or not isinstance(profile_pic, str):
        raise AppError(400, "Profile picture is required")

    if not SUPPORTED_IMAGE_RE.match(profile_pic):
        raise AppError(400, "Please upload a PNG, JPG, WEBP, or GIF image")

    if len(profile_pic) > MAX_PROFILE_PIC_LEN:
        raise AppError(400, "Profile picture is too large. Please choose a smaller image.")

    updated = await user_repository.update_user_fields(user_id, {"profilePic": profile_pic})
    if not updated:
        raise AppError(404, "User not found")

    return {
        "message": "Profile picture updated",
        "user": serialize_user(updated),
    }


async def _populate_trip_members(trip: dict[str, Any]) -> dict[str, Any]:
    """Populate `admin`, `members`, and `admins` fields for API responses."""
    member_ids = [str(x) for x in trip.get("members", [])]
    admin_ids = [str(x) for x in trip.get("admins", [])]
    primary_admin_id = str(trip["admin"]) if trip.get("admin") else ""

    all_ids = [i for i in dict.fromkeys([primary_admin_id, *member_ids, *admin_ids]) if i]
    users_map = await user_repository.find_many_by_ids(all_ids, projection={"password": 0})

    result = dict(trip)
    if primary_admin_id in users_map:
        result["admin"] = serialize_user(users_map[primary_admin_id], include_full=True)
    result["members"] = [
        serialize_user(users_map[mid], include_full=False)
        for mid in member_ids
        if mid in users_map
    ]
    result["admins"] = [
        serialize_user(users_map[aid], include_full=False)
        for aid in admin_ids
        if aid in users_map
    ]
    return serialize_doc(result)


async def join_trip_by_code(*, user_id: str, join_code: str) -> dict[str, Any]:
    clean_code = (join_code or "").strip().upper()
    if not clean_code:
        raise AppError(400, "Join code is required")

    db = get_db()
    trip = await db.trips.find_one({"join_code": clean_code})
    if not trip:
        raise AppError(404, "Trip not found")

    if trip.get("status") == "ended":
        raise AppError(403, "This trip has ended and cannot be joined.")

    user = await user_repository.find_by_id(user_id)
    if not user:
        raise AppError(404, "User not found")

    existing_member_ids = {str(mid) for mid in trip.get("members", [])}
    if str(user_id) in existing_member_ids:
        raise AppError(400, "User already in this trip")

    await db.trips.update_one(
        {"_id": trip["_id"]},
        {"$addToSet": {"members": user["_id"]}, "$set": {"updatedAt": utc_now()}},
    )
    await user_repository.add_trip_to_user(user["_id"], trip["_id"])

    refreshed_trip = await db.trips.find_one({"_id": trip["_id"]})
    populated = await _populate_trip_members(refreshed_trip or trip)

    return {
        "message": "Joined trip successfully",
        "trip": populated,
        "tripId": str(trip["_id"]),
    }
