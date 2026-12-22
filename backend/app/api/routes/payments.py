from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends

from app.api.deps import get_current_user
from app.realtime import socket_server
from app.schemas.expense import RecordUpiPaymentRequest
from app.services import activity_service, budget_optimizer_service, ledger_service

router = APIRouter(prefix="/payments", tags=["payments"])


@router.post("/record-upi")
async def record_upi_payment(
    payload: RecordUpiPaymentRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    result = await ledger_service.record_upi_payment(
        trip_id=payload.tripId,
        paid_by=str(current_user["_id"]),
        merchant_upi_id=payload.merchantUpiId,
        merchant_name=payload.merchantName,
        amount=payload.amount,
        utr_reference=payload.utrReference,
    )
    activity = await activity_service.log_activity(
        trip_id=payload.tripId,
        user_id=current_user["_id"],
        text=f"{current_user.get('username', 'Member')} paid ₹{payload.amount}",
        activity_type="system",
    )
    await socket_server.emit_receive_message(payload.tripId, activity)
    await socket_server.emit_budget_updated(
        payload.tripId,
        {
            "message": f"{current_user.get('username', 'Member')} just added an expense of ₹{payload.amount}",
            "amountAdded": payload.amount,
        },
    )
    opt_result = await budget_optimizer_service.run_budget_optimizer(payload.tripId)
    await socket_server.emit_optimizer_result(payload.tripId, opt_result)
    return result
