from __future__ import annotations

from datetime import datetime
from typing import Any

from app.core.exceptions import AppError
from app.core.serializers import serialize_doc, to_object_id
from app.repositories import booking_repository, trip_repository
from app.services.itinerary_service import ensure_trip_member
from app.services.trip_service import is_trip_admin


async def list_bookings(*, trip_id: str, requester_id: str) -> list[dict[str, Any]]:
    trip_oid = to_object_id(trip_id)
    if trip_oid is None:
        raise AppError(400, "Invalid tripId")
    await ensure_trip_member(trip_id, requester_id)
    return serialize_doc(await booking_repository.find_for_trip(trip_oid))


async def create_booking(
    *,
    trip_id: str,
    requester_id: str,
    requester_name: str,
    transport_type: str,
    provider: str,
    reference: str | None,
    departure_time: datetime | None,
    pickup_point: str | None,
    cancellation_deadline: datetime | None,
) -> dict[str, Any]:
    trip_oid = to_object_id(trip_id)
    user_oid = to_object_id(requester_id)
    if trip_oid is None or user_oid is None:
        raise AppError(400, "Invalid tripId or userId")
    trip = await ensure_trip_member(trip_id, requester_id)
    if trip.get("status") == "ended":
        raise AppError(403, "This trip has ended. Booking details are locked.")
    if not provider.strip():
        raise AppError(400, "A booking provider is required.")
    booking = await booking_repository.create_booking(
        trip_id=trip_oid,
        created_by=user_oid,
        created_by_name=requester_name,
        transport_type=transport_type,
        provider=provider,
        reference=reference,
        departure_time=departure_time,
        pickup_point=pickup_point,
        cancellation_deadline=cancellation_deadline,
    )
    return serialize_doc(booking)


async def _load_authorized_booking(
    *,
    trip_id: str,
    booking_id: str,
    requester_id: str,
) -> tuple[Any, dict[str, Any], dict[str, Any]]:
    trip_oid = to_object_id(trip_id)
    booking_oid = to_object_id(booking_id)
    if trip_oid is None or booking_oid is None:
        raise AppError(400, "Invalid tripId or bookingId")
    await ensure_trip_member(trip_id, requester_id)
    trip = await trip_repository.find_by_id(trip_oid)
    if not trip:
        raise AppError(404, "Trip not found")
    booking = await booking_repository.find_by_id(booking_oid)
    if not booking or booking.get("tripId") != trip_oid:
        raise AppError(404, "Booking not found")
    return trip_oid, trip, booking


async def update_booking(
    *,
    trip_id: str,
    booking_id: str,
    requester_id: str,
    updates: dict[str, Any],
) -> dict[str, Any]:
    _, trip, booking = await _load_authorized_booking(
        trip_id=trip_id,
        booking_id=booking_id,
        requester_id=requester_id,
    )
    if trip.get("status") == "ended":
        raise AppError(403, "This trip has ended. Booking details are locked.")
    if not updates:
        raise AppError(400, "At least one booking field must be provided.")
    is_owner = str(booking.get("createdBy")) == str(requester_id)
    if not is_owner and not is_trip_admin(trip, requester_id):
        raise AppError(403, "Only the booking owner or a trip admin can update this booking.")
    payload = {key: value for key, value in updates.items() if value is not None}
    if "provider" in payload:
        payload["provider"] = payload["provider"].strip()
        if not payload["provider"]:
            raise AppError(400, "A booking provider is required.")
    if "reference" in payload and payload["reference"] is not None:
        payload["reference"] = payload["reference"].strip()
    if "pickup_point" in payload and payload["pickup_point"] is not None:
        payload["pickup_point"] = payload["pickup_point"].strip()
    updated = await booking_repository.update_booking(booking["_id"], payload)
    if not updated:
        raise AppError(404, "Booking not found")
    return serialize_doc(updated)


async def delete_booking(
    *,
    trip_id: str,
    booking_id: str,
    requester_id: str,
) -> dict[str, str]:
    _, trip, booking = await _load_authorized_booking(
        trip_id=trip_id,
        booking_id=booking_id,
        requester_id=requester_id,
    )
    if trip.get("status") == "ended":
        raise AppError(403, "This trip has ended. Booking details are locked.")
    is_owner = str(booking.get("createdBy")) == str(requester_id)
    if not is_owner and not is_trip_admin(trip, requester_id):
        raise AppError(403, "Only the booking owner or a trip admin can delete this booking.")
    if not await booking_repository.delete_booking(booking["_id"]):
        raise AppError(404, "Booking not found")
    return {"message": "Booking details deleted"}
