from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, status

from app.api.deps import get_current_user
from app.realtime import socket_server
from app.schemas.trip import CreateTripRequest, UpdateBudgetRequest
from app.services import budget_optimizer_service, receipt_service, trip_service

router = APIRouter(prefix="/trips", tags=["trips"])


@router.get("/my")
async def get_my_trips(current_user: dict[str, Any] = Depends(get_current_user)):
    return await trip_service.get_my_trips(str(current_user["_id"]))


@router.get("/{trip_id}")
async def get_trip_by_id(
    trip_id: str,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    return await trip_service.get_trip_by_id(
        trip_id=trip_id,
        requester_id=str(current_user["_id"]),
    )


@router.get("/{trip_id}/receipt")
async def get_completed_trip_receipt(
    trip_id: str,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    return await receipt_service.get_completed_trip_receipt(
        trip_id=trip_id,
        requester_id=str(current_user["_id"]),
    )


@router.post("/create", status_code=status.HTTP_201_CREATED)
async def create_trip(
    payload: CreateTripRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    return await trip_service.create_trip(
        admin_user=current_user,
        title=payload.title,
        description=payload.description,
        total_budget=float(payload.total_budget or 0.0),
    )


@router.put("/{trip_id}/promote/{user_id}")
async def promote_to_admin(
    trip_id: str,
    user_id: str,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    trip, activity = await trip_service.promote_to_admin(
        trip_id=trip_id,
        target_user_id=user_id,
        requester=current_user,
    )
    await socket_server.emit_receive_message(trip_id, activity)
    await socket_server.emit_trip_members_updated(trip_id)
    return trip


@router.put("/{trip_id}/demote/{user_id}")
async def demote_from_admin(
    trip_id: str,
    user_id: str,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    trip, activity = await trip_service.demote_from_admin(
        trip_id=trip_id,
        target_user_id=user_id,
        requester=current_user,
    )
    await socket_server.emit_receive_message(trip_id, activity)
    await socket_server.emit_trip_members_updated(trip_id)
    return trip


@router.delete("/{trip_id}/kick/{user_id}")
async def kick_member(
    trip_id: str,
    user_id: str,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    trip, activity = await trip_service.kick_member(
        trip_id=trip_id,
        target_user_id=user_id,
        requester=current_user,
    )
    await socket_server.emit_receive_message(trip_id, activity)
    await socket_server.emit_trip_members_updated(trip_id)
    await socket_server.emit_user_kicked(trip_id, user_id)
    return trip


@router.put("/{trip_id}/budget")
async def update_trip_budget(
    trip_id: str,
    payload: UpdateBudgetRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    trip, activity = await trip_service.update_trip_budget(
        trip_id=trip_id,
        new_budget=payload.newBudget,
        requester=current_user,
    )
    await socket_server.emit_budget_updated(trip_id)
    await socket_server.emit_receive_message(trip_id, activity)
    opt_result = await budget_optimizer_service.run_budget_optimizer(trip_id)
    await socket_server.emit_optimizer_result(trip_id, opt_result)
    return {"trip": trip}


@router.put("/{trip_id}/end")
async def end_trip(
    trip_id: str,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    trip, activity = await trip_service.end_trip(
        trip_id=trip_id,
        requester=current_user,
    )
    if activity is not None:
        await socket_server.emit_trip_ended(trip_id)
        await socket_server.emit_receive_message(trip_id, activity)
    return {"trip": trip}
