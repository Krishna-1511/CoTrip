from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends

from app.api.deps import get_current_user
from app.schemas.ai import (
    AgentPlanRequest,
    AgentPlanResponse,
    RecommendationRequest,
    RecommendationResponse,
)
from app.services import ai_hook_service

router = APIRouter(prefix="/ai", tags=["ai-hooks"])


@router.get("/status/{trip_id}")
async def ai_status(
    trip_id: str,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    return await ai_hook_service.get_ai_status(
        trip_id=trip_id,
        requester_id=str(current_user["_id"]),
    )


@router.post("/recommendations", response_model=RecommendationResponse)
async def recommendations_hook(
    payload: RecommendationRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    return await ai_hook_service.get_recommendations_hook(
        request=payload,
        requester_id=str(current_user["_id"]),
    )


@router.post("/plan-preview", response_model=AgentPlanResponse)
async def agent_plan_preview_hook(
    payload: AgentPlanRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    return await ai_hook_service.preview_agent_plan_hook(
        request=payload,
        requester_id=str(current_user["_id"]),
    )
