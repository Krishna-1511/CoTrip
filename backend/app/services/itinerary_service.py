from __future__ import annotations

import math
from datetime import datetime, timezone
from typing import Any

from bson import ObjectId

from app.core.exceptions import AppError
from app.core.serializers import serialize_doc, to_object_id
from app.repositories import expense_repository, itinerary_repository, trip_repository
from app.services import activity_service
from app.services.trip_service import is_trip_admin


def is_valid_coordinates(coordinates: Any) -> bool:
    if not isinstance(coordinates, list) or len(coordinates) != 2:
        return False
    lng, lat = coordinates
    return (
        isinstance(lng, (int, float))
        and not isinstance(lng, bool)
        and math.isfinite(lng)
        and isinstance(lat, (int, float))
        and not isinstance(lat, bool)
        and math.isfinite(lat)
        and -180 <= lng <= 180
        and -90 <= lat <= 90
    )


def _parse_iso_datetime(value: str) -> datetime:
    raw = (value or "").strip()
    if not raw:
        raise AppError(400, "scheduled_time is required")
    try:
        parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError as exc:
        raise AppError(400, "scheduled_time is invalid") from exc
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    else:
        parsed = parsed.astimezone(timezone.utc)
    return parsed


async def ensure_trip_member(trip_id: str, user_id: str) -> dict[str, Any]:
    trip = await trip_repository.find_by_id(trip_id, projection={"members": 1, "status": 1, "total_budget": 1})
    if not trip:
        raise AppError(404, "Trip not found")
    if str(user_id) not in {str(m) for m in trip.get("members", [])}:
        raise AppError(403, "Forbidden")
    return trip


async def ensure_trip_admin_can_modify(trip_id: str, user_id: str) -> dict[str, Any]:
    trip = await trip_repository.find_by_id(
        trip_id,
        projection={"admin": 1, "admins": 1, "members": 1, "status": 1},
    )
    if not trip:
        raise AppError(404, "Trip not found")
    if str(user_id) not in {str(member_id) for member_id in trip.get("members", [])}:
        raise AppError(403, "Forbidden")
    if trip.get("status") == "ended":
        raise AppError(403, "Trip has ended.")
    if not is_trip_admin(trip, user_id):
        raise AppError(403, "Only admins can modify the itinerary.")
    return trip


async def next_itinerary_position(trip_id: ObjectId) -> int:
    items = await itinerary_repository.find_for_trip(trip_id)
    positions = [
        item["position"]
        for item in items
        if isinstance(item.get("position"), int) and not isinstance(item.get("position"), bool)
    ]
    return max(positions, default=-1) + 1


async def add_item(
    *,
    trip_id: str,
    requester: dict[str, Any],
    location_name: str,
    coordinates: list[float] | None,
    estimated_cost: float,
    priority_score: int,
    scheduled_time: str,
) -> tuple[dict[str, Any], dict[str, Any]]:
    t_oid = to_object_id(trip_id)
    if t_oid is None:
        raise AppError(400, "Invalid tripId")
    if coordinates is not None and not is_valid_coordinates(coordinates):
        raise AppError(400, "coordinates must be [lng, lat] numbers")

    parsed_dt = _parse_iso_datetime(scheduled_time)
    await ensure_trip_admin_can_modify(trip_id, str(requester["_id"]))

    item = await itinerary_repository.create_item(
        trip_id=t_oid,
        location_name=location_name,
        coordinates=coordinates,
        estimated_cost=estimated_cost,
        priority_score=priority_score,
        scheduled_time=parsed_dt,
        position=await next_itinerary_position(t_oid),
    )
    activity = await activity_service.log_activity(
        trip_id=t_oid,
        user_id=requester["_id"],
        text=f"{requester.get('username', 'Admin')} manually added an itinerary stop.",
        activity_type="system",
    )
    return {"item": serialize_doc(item)}, activity


async def get_itinerary(*, trip_id: str, requester_id: str) -> dict[str, Any]:
    t_oid = to_object_id(trip_id)
    if t_oid is None:
        raise AppError(400, "Invalid tripId")

    trip = await ensure_trip_member(trip_id, requester_id)
    items = await itinerary_repository.find_for_trip(t_oid)
    total_spent = await expense_repository.sum_amount_for_trip(t_oid)
    total_budget = float(trip.get("total_budget") or 0.0)
    remaining_budget = round(total_budget - total_spent, 2)
    unvisited_cost = round(
        sum(
            float(item.get("estimated_cost") or 0.0)
            for item in items
            if not item.get("visited") and not item.get("isSkipped")
        ),
        2,
    )
    return {
        "itinerary": serialize_doc(items),
        "remainingBudget": remaining_budget,
        "unvisitedCost": unvisited_cost,
    }


async def update_item(
    *,
    item_id: str,
    requester: dict[str, Any],
    updates: dict[str, Any],
) -> tuple[dict[str, Any], str, dict[str, Any]]:
    i_oid = to_object_id(item_id)
    if i_oid is None:
        raise AppError(400, "Invalid itemId")

    existing = await itinerary_repository.find_by_id(i_oid)
    if not existing:
        raise AppError(404, "Itinerary item not found")

    trip_id_str = str(existing["tripId"])
    await ensure_trip_admin_can_modify(trip_id_str, str(requester["_id"]))

    payload: dict[str, Any] = {k: v for k, v in updates.items() if v is not None}
    payload.pop("tripId", None)

    if "coordinates" in payload:
        coords = payload.pop("coordinates")
        if not is_valid_coordinates(coords):
            raise AppError(400, "coordinates must be [lng, lat] numbers")
        payload["location"] = {"type": "Point", "coordinates": [float(coords[0]), float(coords[1])]}

    if "scheduled_time" in payload:
        payload["scheduled_time"] = _parse_iso_datetime(payload["scheduled_time"])

    updated = await itinerary_repository.update_item(i_oid, payload)
    activity = await activity_service.log_activity(
        trip_id=existing["tripId"],
        user_id=requester["_id"],
        text=f"{requester.get('username', 'Admin')} manually updated the itinerary.",
        activity_type="system",
    )
    return {"item": serialize_doc(updated or existing)}, trip_id_str, activity


async def delete_item(
    *,
    item_id: str,
    requester: dict[str, Any],
) -> tuple[dict[str, str], str, dict[str, Any]]:
    i_oid = to_object_id(item_id)
    if i_oid is None:
        raise AppError(400, "Invalid itemId")

    existing = await itinerary_repository.find_by_id(i_oid)
    if not existing:
        raise AppError(404, "Itinerary item not found")

    trip_id_str = str(existing["tripId"])
    await ensure_trip_admin_can_modify(trip_id_str, str(requester["_id"]))

    await itinerary_repository.delete_item(i_oid)
    activity = await activity_service.log_activity(
        trip_id=existing["tripId"],
        user_id=requester["_id"],
        text=f"{requester.get('username', 'Admin')} manually updated the itinerary.",
        activity_type="system",
    )
    return {"message": "Itinerary item deleted successfully"}, trip_id_str, activity


async def reorder_items(
    *,
    trip_id: str,
    requester: dict[str, Any],
    ordered_item_ids: list[str],
) -> tuple[dict[str, Any], dict[str, Any]]:
    t_oid = to_object_id(trip_id)
    if t_oid is None:
        raise AppError(400, "Invalid tripId")
    await ensure_trip_admin_can_modify(trip_id, str(requester["_id"]))

    ordered_oids: list[ObjectId] = []
    for item_id in ordered_item_ids:
        item_oid = to_object_id(item_id)
        if item_oid is None:
            raise AppError(400, "ordered_item_ids contains an invalid itemId")
        ordered_oids.append(item_oid)
    if len(set(ordered_oids)) != len(ordered_oids):
        raise AppError(400, "ordered_item_ids must not contain duplicates")

    existing_items = await itinerary_repository.find_for_trip(t_oid)
    existing_ids = {item["_id"] for item in existing_items}
    if set(ordered_oids) != existing_ids or len(ordered_oids) != len(existing_ids):
        raise AppError(400, "ordered_item_ids must include every itinerary stop exactly once")

    for position, item_id in enumerate(ordered_oids):
        await itinerary_repository.set_position(item_id, position)

    activity = await activity_service.log_activity(
        trip_id=t_oid,
        user_id=requester["_id"],
        text=f"{requester.get('username', 'Admin')} reordered the itinerary.",
        activity_type="system",
    )
    updated_items = await itinerary_repository.find_for_trip(t_oid)
    return {"itinerary": serialize_doc(updated_items)}, activity


async def toggle_visited(
    *,
    item_id: str,
    requester_id: str,
) -> tuple[dict[str, Any], str, bool]:
    """Toggle `visited` status. Returns `(serialized_item, trip_id, should_optimize)`."""
    i_oid = to_object_id(item_id)
    if i_oid is None:
        raise AppError(400, "Invalid itemId")

    item = await itinerary_repository.find_by_id(i_oid)
    if not item:
        raise AppError(404, "Itinerary item not found")

    trip_id_str = str(item["tripId"])
    trip = await ensure_trip_member(trip_id_str, requester_id)
    if trip.get("status") == "ended":
        raise AppError(403, "This trip has ended. No further transactions are allowed.")

    next_visited = not bool(item.get("visited", False))
    updated = await itinerary_repository.update_item(i_oid, {"visited": next_visited})

    should_optimize = False
    if not next_visited:
        pending = await itinerary_repository.find_for_trip(item["tripId"], visited=False)
        pending_cost = sum(
            float(row.get("estimated_cost") or 0.0)
            for row in pending
            if not row.get("isSkipped")
        )
        total_spent = await expense_repository.sum_amount_for_trip(item["tripId"])
        remaining_budget = float(trip.get("total_budget") or 0.0) - total_spent
        should_optimize = pending_cost > remaining_budget

    return serialize_doc(updated or item), trip_id_str, should_optimize
