from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends

from app.api.deps import get_current_user
from app.realtime import socket_server
from app.schemas.user import JoinTripRequest, UpdateProfilePictureRequest
from app.services import user_service

router = APIRouter(prefix="/users", tags=["users"])


@router.patch("/profile-picture")
async def update_profile_picture(
    payload: UpdateProfilePictureRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    return await user_service.update_profile_picture(
        user_id=str(current_user["_id"]),
        profile_pic=payload.profilePic,
    )


@router.post("/join")
async def join_trip(
    payload: JoinTripRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    result = await user_service.join_trip_by_code(
        user_id=str(current_user["_id"]),
        join_code=payload.join_code,
    )
    await socket_server.emit_trip_members_updated(result["tripId"])
    return {
        "message": result["message"],
        "trip": result["trip"],
    }
