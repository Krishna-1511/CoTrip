from __future__ import annotations

from abc import ABC, abstractmethod

from app.schemas.ai import RecommendationItem, RecommendationRequest


class BaseRecommendationProvider(ABC):
    """Contract for future web-search destination/hotel recommendation adapters."""

    provider_name: str = "base"

    @abstractmethod
    async def search_recommendations(
        self,
        request: RecommendationRequest,
        *,
        remaining_budget: float,
    ) -> list[RecommendationItem]:
        """Return budget-aware recommendations for a trip."""


class StubRecommendationProvider(BaseRecommendationProvider):
    """No-op placeholder until a web-search provider (e.g., Tavily/Serper/Places) is wired."""

    provider_name = "stub-web-search"

    async def search_recommendations(
        self,
        request: RecommendationRequest,  # noqa: ARG002
        *,
        remaining_budget: float,  # noqa: ARG002
    ) -> list[RecommendationItem]:
        return []
