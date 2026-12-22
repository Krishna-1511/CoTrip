from __future__ import annotations

from decimal import Decimal
from typing import Any

from app.core.exceptions import AppError
from app.core.serializers import serialize_doc, to_object_id, utc_now
from app.repositories import itinerary_repository, trip_repository
from app.services import ledger_service


def _member_name(member_by_id: dict[str, str], user_id: str) -> str:
    return member_by_id.get(user_id, "Trip member")


async def get_completed_trip_receipt(
    *,
    trip_id: str,
    requester_id: str,
) -> dict[str, Any]:
    trip_oid = to_object_id(trip_id)
    if trip_oid is None:
        raise AppError(400, "Invalid tripId")

    trip = await trip_repository.find_by_id(trip_oid)
    if not trip:
        raise AppError(404, "Trip not found")
    if str(requester_id) not in {str(member) for member in trip.get("members", [])}:
        raise AppError(403, "Forbidden")
    if trip.get("status") != "ended":
        raise AppError(409, "Complete the trip before generating its final receipt.")

    # Reuse the ledger service as the single source of truth for balances and expenses.
    ledger = await ledger_service.get_ledger_summary(
        trip_id=trip_id,
        requester_id=requester_id,
    )
    members = ledger["members"]
    member_by_id = {
        str(member["_id"]): str(member.get("username") or "Trip member")
        for member in members
    }

    expenses = [
        {
            "date": expense.get("date"),
            "description": expense.get("description") or "Expense",
            "category": expense.get("category") or "Uncategorized",
            "amount": float(expense.get("amount") or 0.0),
            "paidBy": str(
                (expense.get("paidBy") or {}).get("username") or "Trip member"
            ),
        }
        for expense in ledger["transactions"]
    ]
    category_totals: dict[str, Decimal] = {}
    for expense in expenses:
        category = str(expense["category"]).strip() or "Uncategorized"
        category_totals[category] = category_totals.get(category, Decimal("0.00")) + Decimal(
            str(expense["amount"])
        )

    itinerary = await itinerary_repository.find_for_trip(trip_oid)
    stops = [
        {
            "name": item.get("location_name") or "Unnamed stop",
            "scheduledTime": serialize_doc(item.get("scheduled_time")),
            "estimatedCost": item.get("estimated_cost"),
            "visited": bool(item.get("visited", False)),
            "skipped": bool(item.get("isSkipped", False)),
        }
        for item in itinerary
    ]
    settlements = [
        {
            "from": _member_name(member_by_id, str(edge.get("from", ""))),
            "to": _member_name(member_by_id, str(edge.get("to", ""))),
            "amount": float(edge.get("amount") or 0.0),
        }
        for edge in ledger["personToPersonBalances"]
    ]

    return {
        "trip": {
            "id": str(trip["_id"]),
            "name": trip.get("title") or "Completed trip",
            "description": trip.get("description"),
            "createdAt": serialize_doc(trip.get("createdAt")),
            "completedAt": serialize_doc(trip.get("completedAt")),
            "completedBy": _member_name(member_by_id, str(trip.get("completedBy", "")))
            if trip.get("completedBy")
            else None,
            "memberNames": [member_by_id[str(member["_id"])] for member in members],
        },
        "budget": {
            "planned": float(ledger["totalBudget"]),
            "actual": float(ledger["totalSpent"]),
            "remaining": float(ledger["remainingBudget"]),
            "currency": "INR",
        },
        "categoryTotals": [
            {"category": category, "amount": float(amount.quantize(Decimal("0.01")))}
            for category, amount in sorted(category_totals.items())
        ],
        "stops": stops,
        "expenses": expenses,
        "settlements": {
            "whoOwesWhom": settlements,
            "simplifiedBalances": ledger["balances"],
        },
        "generatedAt": serialize_doc(utc_now()),
        "dataNotes": [
            "Expense totals and exact settlement amounts come from Tripper's existing ledger service.",
            "Category totals use the recorded expense categories; entries without a category are shown as Uncategorized.",
            "Stop names, scheduled times, and estimates come from the saved itinerary. Missing values are shown as unavailable.",
            "The completion timestamp is unavailable for trips completed before completion metadata was recorded.",
        ],
    }
