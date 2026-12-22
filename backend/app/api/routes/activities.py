from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends

from app.api.deps import get_current_user
from app.services import activity_service

router = APIRouter(prefix="/activities", tags=["activities"])


@router.get("/{trip_id}")
async def get_trip_activities(
    trip_id: str,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    return await activity_service.get_trip_activities(
        trip_id=trip_id,
        requester_id=str(current_user["_id"]),
    )
