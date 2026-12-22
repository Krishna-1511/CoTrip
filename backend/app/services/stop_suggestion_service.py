from __future__ import annotations

from typing import Any

from bson import ObjectId
from pymongo.errors import PyMongoError

from app.core.exceptions import AppError
from app.core.serializers import serialize_doc, to_object_id, utc_now
from app.repositories import itinerary_repository, stop_suggestion_repository
from app.services.itinerary_service import (
    _parse_iso_datetime,
    ensure_trip_admin_can_modify,
    ensure_trip_member,
    is_valid_coordinates,
    next_itinerary_position,
)


async def _rollback_approval(suggestion_oid: ObjectId, item_id: ObjectId | None) -> None:
    rollback_error: PyMongoError | None = None
    if item_id is not None:
        try:
            await itinerary_repository.delete_item(item_id)
        except PyMongoError as exc:
            rollback_error = exc
    try:
        await stop_suggestion_repository.reset_approving_suggestion(suggestion_oid)
    except PyMongoError as exc:
        rollback_error = rollback_error or exc
    if rollback_error is not None:
        raise AppError(
            500,
            "Suggestion approval failed and cleanup was incomplete. An admin must review this trip.",
        ) from rollback_error


async def _load_suggestion(suggestion_id: str) -> tuple[ObjectId, dict[str, Any], str]:
    suggestion_oid = to_object_id(suggestion_id)
    if suggestion_oid is None:
        raise AppError(400, "Invalid suggestionId")

    suggestion = await stop_suggestion_repository.find_by_id(suggestion_oid)
    if not suggestion:
        raise AppError(404, "Stop suggestion not found")
    return suggestion_oid, suggestion, str(suggestion["tripId"])


def _ensure_pending(suggestion: dict[str, Any]) -> None:
    if suggestion.get("status") != "pending":
        raise AppError(409, "This stop suggestion is no longer open for changes.")


async def list_suggestions(*, trip_id: str, requester_id: str) -> list[dict[str, Any]]:
    trip_oid = to_object_id(trip_id)
    if trip_oid is None:
        raise AppError(400, "Invalid tripId")
    await ensure_trip_member(trip_id, requester_id)
    suggestions = await stop_suggestion_repository.find_for_trip(trip_oid)
    return serialize_doc(suggestions)


async def add_suggestion(
    *,
    trip_id: str,
    requester: dict[str, Any],
    location_name: str,
    coordinates: list[float] | None,
    address: str | None,
    estimated_cost: float | None,
) -> dict[str, Any]:
    trip_oid = to_object_id(trip_id)
    if trip_oid is None:
        raise AppError(400, "Invalid tripId")

    trip = await ensure_trip_member(trip_id, str(requester["_id"]))
    if trip.get("status") == "ended":
        raise AppError(403, "This trip has ended. New suggestions are locked.")

    clean_name = location_name.strip()
    if not clean_name:
        raise AppError(400, "A stop name is required")
    if coordinates is not None and not is_valid_coordinates(coordinates):
        raise AppError(400, "coordinates must be [longitude, latitude] numbers")

    suggestion = await stop_suggestion_repository.create_suggestion(
        trip_id=trip_oid,
        location_name=clean_name,
        coordinates=coordinates,
        address=address,
        estimated_cost=estimated_cost,
        requester_id=requester["_id"],
        requester_name=str(requester.get("username") or "Trip member"),
    )
    return serialize_doc(suggestion)


async def vote_suggestion(
    *,
    suggestion_id: str,
    requester_id: str,
) -> dict[str, Any]:
    suggestion_oid, suggestion, trip_id = await _load_suggestion(suggestion_id)
    trip = await ensure_trip_member(trip_id, requester_id)
    if trip.get("status") == "ended":
        raise AppError(403, "This trip has ended. Suggestions are locked.")
    _ensure_pending(suggestion)

    user_oid = to_object_id(requester_id)
    if user_oid is None:
        raise AppError(401, "Not authorized")
    votes = {str(user_id) for user_id in suggestion.get("votes", [])}
    if str(user_oid) in votes:
        updated = await stop_suggestion_repository.remove_vote(suggestion_oid, user_oid)
    else:
        updated = await stop_suggestion_repository.add_vote(suggestion_oid, user_oid)
    if not updated or updated.get("status") != "pending":
        raise AppError(409, "This stop suggestion is no longer open for voting.")
    return serialize_doc(updated)


async def add_comment(
    *,
    suggestion_id: str,
    requester: dict[str, Any],
    text: str,
) -> dict[str, Any]:
    suggestion_oid, suggestion, trip_id = await _load_suggestion(suggestion_id)
    trip = await ensure_trip_member(trip_id, str(requester["_id"]))
    if trip.get("status") == "ended":
        raise AppError(403, "This trip has ended. Suggestions are locked.")
    _ensure_pending(suggestion)

    clean_text = text.strip()
    if not clean_text:
        raise AppError(400, "Comment cannot be empty")
    updated = await stop_suggestion_repository.add_comment(
        suggestion_oid,
        user_id=requester["_id"],
        username=str(requester.get("username") or "Trip member"),
        text=clean_text,
        created_at=utc_now(),
    )
    if not updated or updated.get("status") != "pending":
        raise AppError(409, "This stop suggestion is no longer open for discussion.")
    return serialize_doc(updated)


async def approve_suggestion(
    *,
    suggestion_id: str,
    requester: dict[str, Any],
    scheduled_time: str,
    estimated_cost: float,
) -> dict[str, Any]:
    suggestion_oid, suggestion, trip_id = await _load_suggestion(suggestion_id)
    await ensure_trip_admin_can_modify(trip_id, str(requester["_id"]))
    _ensure_pending(suggestion)

    schedule = _parse_iso_datetime(scheduled_time)
    coordinates = suggestion.get("coordinates")
    if coordinates is not None and not is_valid_coordinates(coordinates):
        raise AppError(400, "The suggested stop has invalid coordinates")

    claimed = await stop_suggestion_repository.claim_pending_suggestion(suggestion_oid)
    if not claimed:
        raise AppError(409, "This stop suggestion has already been processed.")

    trip_oid = to_object_id(trip_id)
    if trip_oid is None:
        await stop_suggestion_repository.reset_approving_suggestion(suggestion_oid)
        raise AppError(400, "Invalid tripId")

    item: dict[str, Any] | None = None
    try:
        item = await itinerary_repository.create_item(
            trip_id=trip_oid,
            location_name=str(suggestion["location_name"]),
            coordinates=coordinates,
            estimated_cost=estimated_cost,
            priority_score=3,
            scheduled_time=schedule,
            position=await next_itinerary_position(trip_oid),
        )
        approved = await stop_suggestion_repository.set_status(
            suggestion_oid,
            status="approved",
            updates={
                "approvedBy": requester["_id"],
                "approvedAt": utc_now(),
                "itineraryItemId": item["_id"],
            },
        )
    except PyMongoError:
        await _rollback_approval(suggestion_oid, item.get("_id") if item else None)
        raise

    if not approved:
        await _rollback_approval(suggestion_oid, item["_id"])
        raise AppError(500, "Suggestion approval failed; the itinerary stop was not kept.")
    return {
        "suggestion": serialize_doc(approved),
        "item": serialize_doc(item),
    }


async def reject_suggestion(*, suggestion_id: str, requester: dict[str, Any]) -> dict[str, Any]:
    suggestion_oid, suggestion, trip_id = await _load_suggestion(suggestion_id)
    await ensure_trip_admin_can_modify(trip_id, str(requester["_id"]))
    _ensure_pending(suggestion)
    if not await stop_suggestion_repository.reject_pending_suggestion(
        suggestion_oid,
        requester["_id"],
    ):
        raise AppError(409, "This stop suggestion has already been processed.")
    updated = await stop_suggestion_repository.find_by_id(suggestion_oid)
    return serialize_doc(updated)
