from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends

from app.api.deps import get_current_user
from app.services import ledger_service

router = APIRouter(prefix="/ledger", tags=["ledger"])


@router.get("/{trip_id}")
async def get_ledger(
    trip_id: str,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    return await ledger_service.get_ledger_summary(
        trip_id=trip_id,
        requester_id=str(current_user["_id"]),
    )
