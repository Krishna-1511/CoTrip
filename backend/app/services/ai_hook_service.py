from __future__ import annotations

from typing import Optional

from app.core.exceptions import AppError
from app.core.serializers import to_object_id
from app.integrations.agent_orchestrator import (
    BaseTripAgent,
    FallbackTripAgent,
    TripAgentError,
)
from app.integrations.recommendation_provider import (
    BaseRecommendationProvider,
    StubRecommendationProvider,
)
from app.repositories import expense_repository, itinerary_repository, trip_repository
from app.schemas.ai import (
    AgentPlanRequest,
    AgentPlanResponse,
    RecommendationRequest,
    RecommendationResponse,
)

_recommendation_provider: BaseRecommendationProvider = StubRecommendationProvider()
_trip_agent: BaseTripAgent = FallbackTripAgent()


async def _load_authorized_trip_context(trip_id: str, requester_id: str) -> dict:
    t_oid = to_object_id(trip_id)
    if t_oid is None:
        raise AppError(400, "Invalid tripId")

    trip = await trip_repository.find_by_id(
        t_oid,
        projection={"title": 1, "members": 1, "total_budget": 1, "status": 1},
    )
    if not trip:
        raise AppError(404, "Trip not found")

    if str(requester_id) not in {str(m) for m in trip.get("members", [])}:
        raise AppError(403, "Forbidden")

    total_spent = await expense_repository.sum_amount_for_trip(t_oid)
    itinerary = await itinerary_repository.find_for_trip(t_oid)
    total_budget = float(trip.get("total_budget") or 0.0)
    remaining_budget = round(total_budget - total_spent, 2)

    return {
        "tripId": str(t_oid),
        "title": trip.get("title", ""),
        "status": trip.get("status", "active"),
        "memberCount": len(trip.get("members", [])),
        "totalBudget": total_budget,
        "totalSpent": round(total_spent, 2),
        "remainingBudget": remaining_budget,
        "itinerary": [
            {
                "name": item.get("location_name", ""),
                "scheduledTime": (
                    item["scheduled_time"].isoformat()
                    if item.get("scheduled_time")
                    else None
                ),
                "estimatedCost": float(item.get("estimated_cost") or 0.0),
                "visited": bool(item.get("visited")),
            }
            for item in itinerary[:50]
        ],
    }


async def get_recommendations_hook(
    *,
    request: RecommendationRequest,
    requester_id: str,
    provider: Optional[BaseRecommendationProvider] = None,
) -> RecommendationResponse:
    context = await _load_authorized_trip_context(request.tripId, requester_id)
    active_provider = provider or _recommendation_provider
    items = await active_provider.search_recommendations(
        request,
        remaining_budget=context["remainingBudget"],
    )
    return RecommendationResponse(
        status="stub_ready",
        implemented=False,
        provider=active_provider.provider_name,
        tripId=context["tripId"],
        remainingBudget=context["remainingBudget"],
        recommendations=items,
        message=(
            "Recommendation hook is ready. Plug in a web-search provider in "
            "app/integrations/recommendation_provider.py to return live results."
        ),
    )


async def preview_agent_plan_hook(
    *,
    request: AgentPlanRequest,
    requester_id: str,
    agent: Optional[BaseTripAgent] = None,
) -> AgentPlanResponse:
    context = await _load_authorized_trip_context(request.tripId, requester_id)
    active_agent = agent or _trip_agent
    if not active_agent.is_configured:
        return AgentPlanResponse(
            status="unconfigured",
            implemented=False,
            agent=active_agent.agent_name,
            tripId=context["tripId"],
            remainingBudget=context["remainingBudget"],
            message="Local inspiration drafts are available; provider configuration is optional.",
        )
    try:
        draft = await active_agent.draft_plan(
            request,
            trip_context={
                **context,
                "destination": request.destination,
                "preferences": request.preferences,
            },
        )
    except TripAgentError as exc:
        raise AppError(503, str(exc)) from exc
    return AgentPlanResponse(
        status="ok",
        implemented=True,
        agent=draft.provider or active_agent.agent_name,
        tripId=context["tripId"],
        remainingBudget=context["remainingBudget"],
        requiresConfirmation=True,
        proposedActions=draft.proposedActions,
        dayPlans=draft.dayPlans,
        alternatives=draft.alternatives,
        verified=False,
        message=("Local draft inspiration only; verify destination details independently. No trip data was changed."
                 if draft.provider == "Local draft"
                 else "Unverified inspiration only; verify destination details independently. No trip data was changed."),
    )


async def get_ai_status(*, trip_id: str, requester_id: str) -> dict[str, str | bool]:
    context = await _load_authorized_trip_context(trip_id, requester_id)
    configured = _trip_agent.is_configured
    return {
        "configured": configured,
        "provider": _trip_agent.agent_name,
        "tripId": context["tripId"],
        "message": (
            "AI planning is ready."
            if configured
            else "Local inspiration drafts are available; Ollama and OpenAI are optional."
        ),
    }
