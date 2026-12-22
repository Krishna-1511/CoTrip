from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, status

from app.api.deps import get_current_user
from app.realtime import socket_server
from app.schemas.expense import CreateExpenseRequest
from app.services import activity_service, budget_optimizer_service, ledger_service

router = APIRouter(prefix="/expenses", tags=["expenses"])


@router.post("", status_code=status.HTTP_201_CREATED)
@router.post("/", status_code=status.HTTP_201_CREATED, include_in_schema=False)
async def create_expense(
    payload: CreateExpenseRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    result = await ledger_service.record_expense(
        trip_id=payload.tripId,
        paid_by=str(current_user["_id"]),
        amount=payload.amount,
        description=payload.description,
        category=payload.category,
    )
    activity = await activity_service.log_activity(
        trip_id=payload.tripId,
        user_id=current_user["_id"],
        text=f"{current_user.get('username', 'Member')} added an expense of ₹{payload.amount} for {payload.description}",
        activity_type="system",
    )
    await socket_server.emit_receive_message(payload.tripId, activity)
    await socket_server.emit_budget_updated(
        payload.tripId,
        {"message": "Expense added manually", "amountAdded": payload.amount},
    )
    # Single optimizer run (fixes legacy duplicate emit + await race condition).
    opt_result = await budget_optimizer_service.run_budget_optimizer(payload.tripId)
    await socket_server.emit_optimizer_result(payload.tripId, opt_result)
    return result
