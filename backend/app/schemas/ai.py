from __future__ import annotations

from datetime import date
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator, model_validator


class RecommendationRequest(BaseModel):
    tripId: str = Field(..., min_length=1)
    destination: str = Field(..., min_length=1)
    category: Literal["hotel", "destination", "activity", "all"] = "all"
    budgetLimit: Optional[float] = Field(default=None, ge=0)
    travelersCount: Optional[int] = Field(default=None, ge=1)
    interests: list[str] = Field(default_factory=list)


class RecommendationItem(BaseModel):
    name: str
    category: Literal["hotel", "destination", "activity"]
    estimatedCost: float = 0.0
    sourceUrl: Optional[str] = None
    reason: str = ""
    coordinates: Optional[list[float]] = None


class RecommendationResponse(BaseModel):
    status: Literal["stub_ready", "ok"] = "stub_ready"
    implemented: bool = False
    provider: str
    tripId: str
    remainingBudget: float
    recommendations: list[RecommendationItem] = Field(default_factory=list)
    message: str


class AgentPlanRequest(BaseModel):
    tripId: str = Field(..., min_length=1)
    prompt: str = Field(..., min_length=1, max_length=1000)
    destination: Optional[str] = Field(default=None, max_length=120)
    startDate: Optional[date] = None
    endDate: Optional[date] = None
    preferences: list[str] = Field(default_factory=list, max_length=15)
    maxSteps: int = Field(default=5, ge=1, le=15)

    @model_validator(mode="after")
    def validate_date_range(self) -> AgentPlanRequest:
        if self.startDate and self.endDate and self.endDate < self.startDate:
            raise ValueError("endDate must be on or after startDate")
        return self

    @field_validator("prompt")
    @classmethod
    def prompt_must_contain_text(cls, value: str) -> str:
        clean_value = value.strip()
        if not clean_value:
            raise ValueError("prompt cannot be blank")
        return clean_value

    @field_validator("preferences")
    @classmethod
    def validate_preferences(cls, values: list[str]) -> list[str]:
        clean_values = [value.strip() for value in values]
        if any(not value or len(value) > 100 for value in clean_values):
            raise ValueError("preferences must contain 1 to 100 characters each")
        return clean_values


class ProposedAction(BaseModel):
    actionType: Literal["add_itinerary_stop", "adjust_budget", "suggest_hotel", "info"]
    summary: str
    payload: dict = Field(default_factory=dict)


class DayPlanStop(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    idea: str = Field(..., min_length=1, max_length=500)
    estimatedCost: Optional[float] = Field(default=None, ge=0)


class DayPlan(BaseModel):
    day: int = Field(..., ge=1, le=15)
    title: str = Field(..., min_length=1, max_length=120)
    stops: list[DayPlanStop] = Field(default_factory=list, max_length=8)
    notes: str = Field(default="", max_length=500)


class PlanAlternative(BaseModel):
    title: str = Field(..., min_length=1, max_length=120)
    description: str = Field(..., min_length=1, max_length=500)


class AgentPlanDraft(BaseModel):
    provider: Optional[str] = None
    dayPlans: list[DayPlan] = Field(default_factory=list, max_length=15)
    alternatives: list[PlanAlternative] = Field(default_factory=list, max_length=5)
    proposedActions: list[ProposedAction] = Field(default_factory=list, max_length=50)


class AgentPlanResponse(BaseModel):
    status: Literal["unconfigured", "stub_ready", "ok"] = "unconfigured"
    implemented: bool = False
    agent: str
    tripId: str
    remainingBudget: float
    requiresConfirmation: bool = True
    proposedActions: list[ProposedAction] = Field(default_factory=list)
    dayPlans: list[DayPlan] = Field(default_factory=list)
    alternatives: list[PlanAlternative] = Field(default_factory=list)
    verified: bool = False
    message: str
