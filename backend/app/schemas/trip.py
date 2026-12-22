from __future__ import annotations

from typing import Optional

from pydantic import BaseModel, Field


class CreateTripRequest(BaseModel):
    title: str = Field(..., min_length=1)
    description: Optional[str] = None
    total_budget: Optional[float] = Field(default=0, ge=0)


class UpdateBudgetRequest(BaseModel):
    newBudget: float = Field(..., ge=0)
