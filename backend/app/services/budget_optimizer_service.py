from __future__ import annotations

import asyncio
import logging
from typing import Any

from app.core.serializers import to_object_id
from app.repositories import expense_repository, itinerary_repository, trip_repository
from app.services import activity_service

logger = logging.getLogger("tripper.optimizer")

_trip_locks: dict[str, asyncio.Lock] = {}


def _get_trip_lock(trip_id: str) -> asyncio.Lock:
    lock = _trip_locks.get(trip_id)
    if lock is None:
        lock = asyncio.Lock()
        _trip_locks[trip_id] = lock
    return lock


async def run_budget_optimizer(trip_id: str) -> dict[str, Any]:
    """Skip/restore unvisited itinerary items so estimated cost fits remaining budget.

    Fixes legacy bugs:
    - Per-trip async lock prevents overlapping optimizer runs & duplicate activity logs.
    - Reports BOTH skipped and restored items if both happen in the same run.
    """
    t_oid = to_object_id(trip_id)
    if t_oid is None:
        return {"optimized": False, "skipped": [], "restored": [], "activities": []}

    async with _get_trip_lock(str(t_oid)):
        trip = await trip_repository.find_by_id(t_oid, projection={"total_budget": 1, "status": 1})
        if not trip or trip.get("status") == "ended":
            return {"optimized": False, "skipped": [], "restored": [], "activities": []}

        total_budget = float(trip.get("total_budget") or 0.0)
        total_spent = await expense_repository.sum_amount_for_trip(t_oid)
        remaining_budget = round(total_budget - total_spent, 2)

        items = await itinerary_repository.find_for_trip(t_oid, visited=False)
        current_cost = sum(float(item.get("estimated_cost") or 0.0) for item in items)

        # Evaluate most expensive unvisited items first.
        items.sort(key=lambda item: float(item.get("estimated_cost") or 0.0), reverse=True)

        newly_skipped: list[str] = []
        newly_restored: list[str] = []
        update_tasks = []

        for item in items:
            prev_skipped = bool(item.get("isSkipped", False))
            curr_skipped = False

            if current_cost > remaining_budget:
                curr_skipped = True
                current_cost -= float(item.get("estimated_cost") or 0.0)

            if not prev_skipped and curr_skipped:
                newly_skipped.append(item.get("location_name", "Stop"))
            elif prev_skipped and not curr_skipped:
                newly_restored.append(item.get("location_name", "Stop"))

            if prev_skipped != curr_skipped:
                update_tasks.append(
                    itinerary_repository.update_item(item["_id"], {"isSkipped": curr_skipped})
                )

        if update_tasks:
            await asyncio.gather(*update_tasks)

        activities: list[dict[str, Any]] = []
        if newly_skipped:
            act = await activity_service.log_activity(
                trip_id=t_oid,
                user_id=None,
                text=(
                    f"Budget Optimizer: Removed {', '.join(newly_skipped)} from the timeline "
                    f"to stay under the ₹{remaining_budget} remaining budget."
                ),
                activity_type="system",
            )
            activities.append(act)

        if newly_restored:
            act = await activity_service.log_activity(
                trip_id=t_oid,
                user_id=None,
                text=(
                    f"Budget Optimizer: Budget recovered! Restored {', '.join(newly_restored)} "
                    "to the timeline."
                ),
                activity_type="system",
            )
            activities.append(act)

        logger.info(
            "Budget optimizer completed for trip=%s (skipped=%d, restored=%d)",
            t_oid,
            len(newly_skipped),
            len(newly_restored),
        )
        return {
            "optimized": True,
            "remainingBudget": remaining_budget,
            "skipped": newly_skipped,
            "restored": newly_restored,
            "activities": activities,
        }
