from __future__ import annotations

from typing import Optional

from pydantic import BaseModel, Field


class AddItineraryItemRequest(BaseModel):
    location_name: str = Field(..., min_length=1)
    coordinates: Optional[list[float]] = None
    estimated_cost: Optional[float] = Field(default=0, ge=0)
    priority_score: Optional[int] = Field(default=3, ge=1, le=5)
    scheduled_time: str = Field(..., min_length=1)


class UpdateItineraryItemRequest(BaseModel):
    location_name: Optional[str] = None
    coordinates: Optional[list[float]] = None
    estimated_cost: Optional[float] = Field(default=None, ge=0)
    priority_score: Optional[int] = Field(default=None, ge=1, le=5)
    scheduled_time: Optional[str] = None
    visited: Optional[bool] = None
    isSkipped: Optional[bool] = None
    day: Optional[int] = Field(default=None, ge=1)
    activity: Optional[str] = None


class ReorderItineraryRequest(BaseModel):
    ordered_item_ids: list[str] = Field(..., max_length=500)


class StopSuggestionRequest(BaseModel):
    location_name: str = Field(..., min_length=1, max_length=150)
    coordinates: Optional[list[float]] = None
    address: Optional[str] = Field(default=None, max_length=500)
    estimated_cost: Optional[float] = Field(default=None, ge=0)


class SuggestionCommentRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=1000)


class ApproveStopSuggestionRequest(BaseModel):
    scheduled_time: str = Field(..., min_length=1)
    estimated_cost: float = Field(..., ge=0)
