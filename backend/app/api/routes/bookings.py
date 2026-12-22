from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends

from app.api.deps import get_current_user
from app.schemas.booking import CreateTripBookingRequest, UpdateTripBookingRequest
from app.services import booking_service

router = APIRouter(prefix="/trips", tags=["transport-bookings"])


@router.get("/{trip_id}/bookings")
async def get_trip_bookings(
    trip_id: str,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    return await booking_service.list_bookings(
        trip_id=trip_id,
        requester_id=str(current_user["_id"]),
    )


@router.post("/{trip_id}/bookings", status_code=201)
async def add_trip_booking(
    trip_id: str,
    payload: CreateTripBookingRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    booking = await booking_service.create_booking(
        trip_id=trip_id,
        requester_id=str(current_user["_id"]),
        requester_name=str(current_user.get("username") or "Trip member"),
        transport_type=payload.transport_type,
        provider=payload.provider,
        reference=payload.reference,
        departure_time=payload.departure_time,
        pickup_point=payload.pickup_point,
        cancellation_deadline=payload.cancellation_deadline,
    )
    return {"booking": booking}


@router.patch("/{trip_id}/bookings/{booking_id}")
async def edit_trip_booking(
    trip_id: str,
    booking_id: str,
    payload: UpdateTripBookingRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    booking = await booking_service.update_booking(
        trip_id=trip_id,
        booking_id=booking_id,
        requester_id=str(current_user["_id"]),
        updates=payload.model_dump(exclude_unset=True),
    )
    return {"booking": booking}


@router.delete("/{trip_id}/bookings/{booking_id}")
async def remove_trip_booking(
    trip_id: str,
    booking_id: str,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    return await booking_service.delete_booking(
        trip_id=trip_id,
        booking_id=booking_id,
        requester_id=str(current_user["_id"]),
    )
