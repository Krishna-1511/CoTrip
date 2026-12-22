from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query

from app.api.deps import get_current_user
from app.services import travel_service

router = APIRouter(prefix="/trips", tags=["travel"])


@router.get("/{trip_id}/map-data")
async def get_trip_map_data(
    trip_id: str,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    return await travel_service.get_map_data(
        trip_id=trip_id,
        requester_id=str(current_user["_id"]),
    )


@router.get("/{trip_id}/places")
async def search_trip_places(
    trip_id: str,
    q: str = Query(..., min_length=2, max_length=120),
    current_user: dict[str, Any] = Depends(get_current_user),
):
    return await travel_service.search_places(
        trip_id=trip_id,
        requester_id=str(current_user["_id"]),
        query=q,
    )
