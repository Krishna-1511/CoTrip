from __future__ import annotations

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field


TransportType = Literal["train", "bus", "cab"]


class CreateTripBookingRequest(BaseModel):
    transport_type: TransportType
    provider: str = Field(..., min_length=1, max_length=100)
    reference: Optional[str] = Field(default=None, max_length=120)
    departure_time: Optional[datetime] = None
    pickup_point: Optional[str] = Field(default=None, max_length=300)
    cancellation_deadline: Optional[datetime] = None


class UpdateTripBookingRequest(BaseModel):
    provider: Optional[str] = Field(default=None, min_length=1, max_length=100)
    reference: Optional[str] = Field(default=None, max_length=120)
    departure_time: Optional[datetime] = None
    pickup_point: Optional[str] = Field(default=None, max_length=300)
    cancellation_deadline: Optional[datetime] = None
