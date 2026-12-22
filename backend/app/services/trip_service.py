from __future__ import annotations

import secrets
from typing import Any, Optional

from app.core.exceptions import AppError
from app.core.serializers import serialize_doc, serialize_user, to_object_id
from app.repositories import trip_repository, user_repository
from app.services import activity_service


def is_trip_admin(trip: dict[str, Any], user_id: str) -> bool:
    """Consistent admin check honoring both `admins` list and legacy primary `admin`."""
    uid = str(user_id)
    primary_admin = str(trip.get("admin", "")) if trip.get("admin") else ""
    admin_ids = {str(aid) for aid in trip.get("admins", [])}
    return uid == primary_admin or uid in admin_ids


async def _populate_trip(trip: dict[str, Any], *, full_members: bool = False) -> dict[str, Any]:
    primary_admin_id = str(trip["admin"]) if trip.get("admin") else ""
    member_ids = [str(m) for m in trip.get("members", [])]
    admin_ids = [str(a) for a in trip.get("admins", [])]

    all_ids = [i for i in dict.fromkeys([primary_admin_id, *member_ids, *admin_ids]) if i]
    users_map = await user_repository.find_many_by_ids(all_ids, projection={"password": 0})

    out = dict(trip)
    if primary_admin_id in users_map:
        out["admin"] = serialize_user(users_map[primary_admin_id], include_full=True)
    out["members"] = [
        serialize_user(users_map[mid], include_full=full_members)
        for mid in member_ids
        if mid in users_map
    ]
    out["admins"] = [
        serialize_user(users_map[aid], include_full=False)
        for aid in admin_ids
        if aid in users_map
    ]
    return serialize_doc(out)


async def _generate_unique_join_code() -> str:
    for _ in range(10):
        code = secrets.token_hex(3).upper()
        if not await trip_repository.find_by_join_code(code):
            return code
    raise AppError(500, "Could not generate a unique join code")


async def create_trip(
    *,
    admin_user: dict[str, Any],
    title: str,
    description: Optional[str],
    total_budget: float,
) -> dict[str, Any]:
    clean_title = (title or "").strip()
    if not clean_title:
        raise AppError(400, "Title is required")

    admin_oid = admin_user["_id"]
    join_code = await _generate_unique_join_code()
    trip = await trip_repository.create_trip(
        title=clean_title,
        description=description,
        total_budget=max(0.0, float(total_budget or 0.0)),
        join_code=join_code,
        admin_id=admin_oid,
    )
    await user_repository.add_trip_to_user(admin_oid, trip["_id"])
    return serialize_doc(trip)


async def get_my_trips(user_id: str) -> dict[str, Any]:
    u_oid = to_object_id(user_id)
    if u_oid is None:
        raise AppError(401, "Not authorized")

    trips = await trip_repository.find_user_trips(u_oid)
    populated = [await _populate_trip(trip, full_members=True) for trip in trips]
    return {"trips": populated}


async def get_trip_by_id(*, trip_id: str, requester_id: str) -> dict[str, Any]:
    trip = await trip_repository.find_by_id(trip_id)
    if not trip:
        raise AppError(404, "Trip not found")

    member_ids = {str(m) for m in trip.get("members", [])}
    if str(requester_id) not in member_ids:
        raise AppError(403, "Forbidden")

    return {"trip": await _populate_trip(trip, full_members=False)}


async def promote_to_admin(
    *,
    trip_id: str,
    target_user_id: str,
    requester: dict[str, Any],
) -> tuple[dict[str, Any], dict[str, Any]]:
    trip = await trip_repository.find_by_id(trip_id)
    if not trip:
        raise AppError(404, "Trip not found")
    if trip.get("status") == "ended":
        raise AppError(403, "This trip has ended. Member roles are locked.")
    if not is_trip_admin(trip, str(requester["_id"])):
        raise AppError(403, "Forbidden")

    target_oid = to_object_id(target_user_id)
    if target_oid is None:
        raise AppError(400, "Invalid userId")
    if str(target_oid) not in {str(m) for m in trip.get("members", [])}:
        raise AppError(404, "User is not a member of this trip")

    updated = await trip_repository.add_admin(trip["_id"], target_oid)
    activity = await activity_service.log_activity(
        trip_id=trip["_id"],
        user_id=requester["_id"],
        text=f"{requester.get('username', 'Admin')} promoted a user to Admin",
        activity_type="system",
    )
    return serialize_doc(updated or trip), activity


async def demote_from_admin(
    *,
    trip_id: str,
    target_user_id: str,
    requester: dict[str, Any],
) -> tuple[dict[str, Any], dict[str, Any]]:
    trip = await trip_repository.find_by_id(trip_id)
    if not trip:
        raise AppError(404, "Trip not found")
    if trip.get("status") == "ended":
        raise AppError(403, "This trip has ended. Member roles are locked.")
    if not is_trip_admin(trip, str(requester["_id"])):
        raise AppError(403, "Forbidden")

    target_oid = to_object_id(target_user_id)
    if target_oid is None:
        raise AppError(400, "Invalid userId")

    # Protect the primary trip creator/admin from being demoted.
    if str(trip.get("admin", "")) == str(target_oid):
        raise AppError(403, "Primary trip admin cannot be demoted.")

    updated = await trip_repository.remove_admin(trip["_id"], target_oid)
    activity = await activity_service.log_activity(
        trip_id=trip["_id"],
        user_id=requester["_id"],
        text=f"{requester.get('username', 'Admin')} removed Admin privileges from a user",
        activity_type="system",
    )
    return serialize_doc(updated or trip), activity


async def kick_member(
    *,
    trip_id: str,
    target_user_id: str,
    requester: dict[str, Any],
) -> tuple[dict[str, Any], dict[str, Any]]:
    trip = await trip_repository.find_by_id(trip_id)
    if not trip:
        raise AppError(404, "Trip not found")
    if trip.get("status") == "ended":
        raise AppError(403, "This trip has ended. Members cannot be removed.")
    if not is_trip_admin(trip, str(requester["_id"])):
        raise AppError(403, "Forbidden")

    target_oid = to_object_id(target_user_id)
    if target_oid is None:
        raise AppError(400, "Invalid userId")

    # Protect the primary trip creator/admin from being kicked.
    if str(trip.get("admin", "")) == str(target_oid):
        raise AppError(403, "Primary trip admin cannot be kicked from the trip.")

    updated = await trip_repository.remove_member_and_admin(trip["_id"], target_oid)
    # Clean stale reference from user.trips so kicked user loses dashboard visibility.
    await user_repository.remove_trip_from_user(target_oid, trip["_id"])

    activity = await activity_service.log_activity(
        trip_id=trip["_id"],
        user_id=requester["_id"],
        text=f"{requester.get('username', 'Admin')} kicked a user from the trip",
        activity_type="system",
    )
    return serialize_doc(updated or trip), activity


async def update_trip_budget(
    *,
    trip_id: str,
    new_budget: float,
    requester: dict[str, Any],
) -> tuple[dict[str, Any], dict[str, Any]]:
    trip = await trip_repository.find_by_id(trip_id)
    if not trip:
        raise AppError(404, "Trip not found")
    if trip.get("status") == "ended":
        raise AppError(403, "This trip has ended. Budget cannot be updated.")
    if not is_trip_admin(trip, str(requester["_id"])):
        raise AppError(403, "Forbidden")

    updated = await trip_repository.update_trip_fields(
        trip["_id"],
        {"total_budget": float(new_budget)},
    )
    activity = await activity_service.log_activity(
        trip_id=trip["_id"],
        user_id=requester["_id"],
        text=f"{requester.get('username', 'Admin')} updated the trip budget to ₹{new_budget}",
        activity_type="system",
    )
    return serialize_doc(updated or trip), activity


async def end_trip(
    *,
    trip_id: str,
    requester: dict[str, Any],
) -> tuple[dict[str, Any], dict[str, Any] | None]:
    trip = await trip_repository.find_by_id(trip_id)
    if not trip:
        raise AppError(404, "Trip not found")
    if str(requester["_id"]) not in {str(member) for member in trip.get("members", [])}:
        raise AppError(403, "Forbidden")
    if not is_trip_admin(trip, str(requester["_id"])):
        raise AppError(403, "Forbidden")

    if trip.get("status") == "ended":
        return serialize_doc(trip), None

    completed_by = to_object_id(requester["_id"])
    if completed_by is None:
        raise AppError(401, "Not authorized")
    updated = await trip_repository.mark_completed(trip["_id"], completed_by)
    if updated is None:
        current = await trip_repository.find_by_id(trip["_id"])
        if current and current.get("status") == "ended":
            return serialize_doc(current), None
        raise AppError(500, "Could not complete the trip")

    activity = await activity_service.log_activity(
        trip_id=trip["_id"],
        user_id=requester["_id"],
        text=f"{requester.get('username', 'Admin')} completed the trip. No further changes can be made.",
        activity_type="system",
    )
    return serialize_doc(updated), activity
