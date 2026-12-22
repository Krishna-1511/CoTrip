from __future__ import annotations

from typing import Any

from bson import ObjectId

from app.core.exceptions import AppError
from app.core.serializers import to_object_id
from app.repositories import expense_repository, trip_repository


def compute_balances_from_data(
    member_ids: list[str],
    expenses: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Pure balance computation (no DB I/O) — easy to test and reuse.

    Fixes legacy bugs:
    - Guards against 0 trip members (no ZeroDivisionError).
    - Never double-counts a newly created expense (caller passes the exact persisted list).

    Returns `(simplified_balances, exact_balances)` with ObjectId values ready for MongoDB.
    """
    unique_members = list(dict.fromkeys(str(mid) for mid in member_ids if mid))
    if not unique_members:
        return [], []

    net: dict[str, float] = {mid: 0.0 for mid in unique_members}
    debt_matrix: dict[str, dict[str, float]] = {mid: {} for mid in unique_members}
    member_count = len(unique_members)

    for expense in expenses:
        payer_id = str(expense.get("paidBy", ""))
        if payer_id not in net:
            continue

        amount = float(expense.get("amount") or 0.0)
        if amount <= 0:
            continue

        share = amount / member_count
        for member_id in unique_members:
            net[member_id] -= share
            net[payer_id] += share
            if member_id != payer_id:
                debt_matrix[member_id][payer_id] = (
                    debt_matrix[member_id].get(payer_id, 0.0) + share
                )

    # Exact person-to-person netted edges (A->B minus B->A)
    exact_balances: list[dict[str, Any]] = []
    seen_pairs: set[str] = set()
    for debtor_id in unique_members:
        for creditor_id in unique_members:
            if debtor_id == creditor_id:
                continue
            pair_key = "|".join(sorted([debtor_id, creditor_id]))
            if pair_key in seen_pairs:
                continue
            seen_pairs.add(pair_key)

            forward = round(debt_matrix[debtor_id].get(creditor_id, 0.0), 2)
            reverse = round(debt_matrix[creditor_id].get(debtor_id, 0.0), 2)
            diff = round(forward - reverse, 2)

            if diff > 0.01:
                exact_balances.append(
                    {
                        "from": ObjectId(debtor_id),
                        "to": ObjectId(creditor_id),
                        "amount": round(diff, 2),
                    }
                )
            elif diff < -0.01:
                exact_balances.append(
                    {
                        "from": ObjectId(creditor_id),
                        "to": ObjectId(debtor_id),
                        "amount": round(abs(diff), 2),
                    }
                )

    # Simplified balances via greedy largest-debtor ↔ largest-creditor matching
    creditors: list[dict[str, Any]] = []
    debtors: list[dict[str, Any]] = []
    for user_id, value in net.items():
        rounded = round(value, 2)
        if rounded > 0.01:
            creditors.append({"userId": user_id, "amount": rounded})
        elif rounded < -0.01:
            debtors.append({"userId": user_id, "amount": -rounded})

    creditors.sort(key=lambda item: item["amount"], reverse=True)
    debtors.sort(key=lambda item: item["amount"], reverse=True)

    simplified_balances: list[dict[str, Any]] = []
    i = 0
    j = 0
    while i < len(debtors) and j < len(creditors):
        debtor = debtors[i]
        creditor = creditors[j]
        transfer = min(debtor["amount"], creditor["amount"])

        if transfer > 0.01:
            simplified_balances.append(
                {
                    "owes": ObjectId(debtor["userId"]),
                    "to": ObjectId(creditor["userId"]),
                    "amount": round(transfer, 2),
                }
            )

        debtor["amount"] -= transfer
        creditor["amount"] -= transfer

        if debtor["amount"] <= 0.01:
            i += 1
        if creditor["amount"] <= 0.01:
            j += 1

    return simplified_balances, exact_balances


async def calculate_balances(trip_id: str | ObjectId) -> dict[str, list[dict[str, Any]]]:
    """Recalculate & persist simplified balances from all persisted trip expenses."""
    t_oid = to_object_id(trip_id)
    if t_oid is None:
        raise AppError(400, "Invalid tripId")

    trip = await trip_repository.find_by_id(t_oid, projection={"members": 1})
    if not trip:
        raise AppError(404, "Trip not found")

    member_ids = [str(mid) for mid in trip.get("members", [])]
    expenses = await expense_repository.find_for_trip(t_oid)

    simplified, exact = compute_balances_from_data(member_ids, expenses)
    await trip_repository.set_balances(t_oid, simplified)

    return {
        "simplifiedBalances": simplified,
        "exactBalances": exact,
    }
