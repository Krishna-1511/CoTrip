from __future__ import annotations

from typing import Optional

from pydantic import BaseModel, Field


class CreateExpenseRequest(BaseModel):
    tripId: str = Field(..., min_length=1)
    amount: float = Field(..., gt=0)
    description: str = Field(..., min_length=1)
    category: Optional[str] = None


class RecordUpiPaymentRequest(BaseModel):
    tripId: str = Field(..., min_length=1)
    merchantUpiId: str = Field(..., min_length=1)
    merchantName: str = Field(..., min_length=1)
    amount: float = Field(..., gt=0)
    utrReference: str = Field(..., min_length=1)
