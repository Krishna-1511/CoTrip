from __future__ import annotations

import json

import httpx
import pytest
from bson import ObjectId

from app.core import config
from app.integrations.agent_orchestrator import OpenAITripAgent, StubTripAgent, TripAgentError
from app.integrations.recommendation_provider import StubRecommendationProvider
from app.main import create_app
from app.schemas.ai import AgentPlanRequest, RecommendationRequest


@pytest.mark.asyncio
async def test_ai_hook_routes_require_auth():
    app = create_app()
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        r1 = await client.post(
            "/api/ai/recommendations",
            json={"tripId": str(ObjectId()), "destination": "Goa"},
        )
        assert r1.status_code == 401
        assert "message" in r1.json()

        r2 = await client.post(
            "/api/ai/plan-preview",
            json={"tripId": str(ObjectId()), "prompt": "Suggest 2 sunset spots"},
        )
        assert r2.status_code == 401
        assert "message" in r2.json()


@pytest.mark.asyncio
async def test_ai_stubs_return_empty_contracts():
    rec_provider = StubRecommendationProvider()
    items = await rec_provider.search_recommendations(
        RecommendationRequest(tripId=str(ObjectId()), destination="Goa"),
        remaining_budget=5000.0,
    )
    assert items == []

    agent = StubTripAgent()
    actions = await agent.preview_plan(
        AgentPlanRequest(tripId=str(ObjectId()), prompt="Optimize day 2"),
        trip_context={"remainingBudget": 5000.0},
    )
    assert actions == []


@pytest.mark.asyncio
async def test_openai_agent_parses_unverified_day_ideas_without_external_tools(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "test-only-key")
    config.get_settings.cache_clear()
    request_payloads = []

    class FakeResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {
                "choices": [
                    {
                        "message": {
                            "content": json.dumps(
                                {
                                    "dayPlans": [
                                        {
                                            "day": 1,
                                            "title": "Easy arrival day",
                                            "stops": [
                                                {
                                                    "name": "Local market",
                                                    "idea": "Browse stalls and sample regional snacks.",
                                                    "estimatedCost": None,
                                                }
                                            ],
                                            "notes": "Check current opening details independently.",
                                        }
                                    ],
                                    "alternatives": [
                                        {
                                            "title": "Rainy-day option",
                                            "description": "Choose an indoor cultural activity.",
                                        }
                                    ],
                                }
                            )
                        }
                    }
                ]
            }

    class FakeAsyncClient:
        def __init__(self, *, timeout):
            assert timeout == 25.0

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

        async def post(self, url, *, headers, json):
            request_payloads.append((url, headers, json))
            return FakeResponse()

    monkeypatch.setattr("app.integrations.agent_orchestrator.httpx.AsyncClient", FakeAsyncClient)

    try:
        agent = OpenAITripAgent()
        draft = await agent.draft_plan(
            AgentPlanRequest(
                tripId=str(ObjectId()),
                prompt="Suggest a relaxed day",
                destination="Goa",
                startDate="2026-12-24",
                endDate="2026-12-25",
                preferences=["beach", "local food"],
                maxSteps=2,
            ),
            trip_context={
                "title": "Goa Crew",
                "remainingBudget": 5000,
                "itinerary": [],
            },
        )
        assert agent.is_configured is True
        assert draft.dayPlans[0].stops[0].estimatedCost is None
        assert draft.alternatives[0].title == "Rainy-day option"
        assert all(action.actionType == "info" for action in draft.proposedActions)
        assert request_payloads[0][1]["Authorization"] == "Bearer test-only-key"
        assert request_payloads[0][2]["response_format"] == {"type": "json_object"}
    finally:
        config.get_settings.cache_clear()


@pytest.mark.asyncio
async def test_openai_agent_does_not_return_a_fake_draft_without_a_key(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "")
    config.get_settings.cache_clear()
    try:
        agent = OpenAITripAgent()
        assert agent.is_configured is False
        with pytest.raises(TripAgentError, match="not configured"):
            await agent.draft_plan(
                AgentPlanRequest(tripId=str(ObjectId()), prompt="Plan a day"),
                trip_context={},
            )
    finally:
        config.get_settings.cache_clear()
