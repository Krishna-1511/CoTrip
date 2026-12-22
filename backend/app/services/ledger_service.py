from __future__ import annotations

import hashlib
import math
import re
from datetime import datetime
from typing import Any, Optional

from app.core.exceptions import AppError
from app.core.serializers import format_js_iso, serialize_doc, serialize_user, to_object_id, utc_now
from app.repositories import expense_repository, trip_repository, user_repository
from app.services.splitwise_service import calculate_balances

UPI_MERCHANT_RE = re.compile(r"UPI payment to (.+?) \(", re.IGNORECASE)
UPI_UTR_RE = re.compile(r"UTR:\s*([A-Za-z0-9-]+)", re.IGNORECASE)


def _format_js_number(amount: float) -> str:
    """Format float like JS string interpolation (`100.0` -> `'100'`, `100.5` -> `'100.5'`)."""
    if float(amount).is_integer():
        return str(int(amount))
    return str(amount)


def generate_expense_hash(
    prev_hash: str,
    amount: float,
    description: str,
    timestamp: datetime,
) -> str:
    """SHA-256 hash chain matching original Node.js formula:
    `${prevHash}|${amount}|${description}|${timestamp.toISOString()}`
    """
    payload = f"{prev_hash}|{_format_js_number(amount)}|{description}|{format_js_iso(timestamp)}"
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def parse_upi_metadata(description: str = "") -> dict[str, Optional[str]]:
    merchant_match = UPI_MERCHANT_RE.search(description or "")
    utr_match = UPI_UTR_RE.search(description or "")
    return {
        "merchantName": merchant_match.group(1) if merchant_match else None,
        "utrReference": utr_match.group(1) if utr_match else None,
    }


async def _ensure_active_trip_member(trip_id: str, user_id: str) -> dict[str, Any]:
    t_oid = to_object_id(trip_id)
    if t_oid is None:
        raise AppError(400, "Invalid tripId")

    trip = await trip_repository.find_by_id(t_oid)
    if not trip:
        raise AppError(404, "Trip not found")

    member_ids = {str(m) for m in trip.get("members", [])}
    if str(user_id) not in member_ids:
        raise AppError(403, "Forbidden")

    if trip.get("status") == "ended":
        raise AppError(403, "This trip has ended. No further transactions are allowed.")

    return trip


async def record_expense(
    *,
    trip_id: str,
    paid_by: str,
    amount: float,
    description: str,
    category: Optional[str] = None,
) -> dict[str, Any]:
    if not math.isfinite(amount) or amount <= 0:
        raise AppError(400, "Amount must be a positive number")

    clean_description = (description or "").strip()
    if not clean_description:
        raise AppError(400, "Description is required")

    trip = await _ensure_active_trip_member(trip_id, paid_by)
    t_oid = trip["_id"]
    p_oid = to_object_id(paid_by)
    if p_oid is None:
        raise AppError(401, "Not authorized")

    latest = await expense_repository.find_latest_for_trip(t_oid)
    prev_hash = str(latest["currHash"]) if latest and latest.get("currHash") else "0"
    timestamp = utc_now()
    curr_hash = generate_expense_hash(prev_hash, amount, clean_description, timestamp)

    expense = await expense_repository.create_expense(
        trip_id=t_oid,
        paid_by=p_oid,
        amount=amount,
        description=clean_description,
        category=category,
        prev_hash=prev_hash,
        curr_hash=curr_hash,
        timestamp=timestamp,
    )

    # Expense is already persisted, so calculate_balances reads exact DB state (no double-count!).
    balance_result = await calculate_balances(t_oid)

    return {
        "expense": serialize_doc(expense),
        "balances": serialize_doc(balance_result["simplifiedBalances"]),
        "personToPersonBalances": serialize_doc(balance_result["exactBalances"]),
    }


async def record_upi_payment(
    *,
    trip_id: str,
    paid_by: str,
    merchant_upi_id: str,
    merchant_name: str,
    amount: float,
    utr_reference: str,
) -> dict[str, Any]:
    clean_upi = (merchant_upi_id or "").strip()
    clean_name = (merchant_name or "").strip()
    clean_utr = (utr_reference or "").strip()
    if not clean_upi or not clean_name or not clean_utr:
        raise AppError(400, "Missing required payment fields")

    description = f"UPI payment to {clean_name} ({clean_upi}), UTR: {clean_utr}"
    result = await record_expense(
        trip_id=trip_id,
        paid_by=paid_by,
        amount=amount,
        description=description,
        category="UPI_PAYMENT",
    )
    return {
        "status": "success",
        "message": "UPI payment recorded in immutable ledger",
        "data": {
            "expense": result["expense"],
            "balances": result["balances"],
        },
    }


async def get_ledger_summary(*, trip_id: str, requester_id: str) -> dict[str, Any]:
    t_oid = to_object_id(trip_id)
    if t_oid is None:
        raise AppError(400, "Invalid tripId")

    trip = await trip_repository.find_by_id(t_oid)
    if not trip:
        raise AppError(404, "Trip not found")

    member_ids = [str(m) for m in trip.get("members", [])]
    if str(requester_id) not in set(member_ids):
        raise AppError(403, "Forbidden")

    expenses = await expense_repository.find_for_trip(t_oid, descending=True)

    user_ids = list(
        dict.fromkeys(
            [
                *member_ids,
                *[str(e["paidBy"]) for e in expenses if e.get("paidBy")],
                *[str(b["owes"]) for b in trip.get("balances", []) if b.get("owes")],
                *[str(b["to"]) for b in trip.get("balances", []) if b.get("to")],
            ]
        )
    )
    users_map = await user_repository.find_many_by_ids(user_ids, projection={"username": 1, "profilePic": 1})

    total_spent = round(sum(float(e.get("amount") or 0.0) for e in expenses), 2)
    total_budget = float(trip.get("total_budget") or 0.0)
    remaining_budget = round(total_budget - total_spent, 2)

    transactions: list[dict[str, Any]] = []
    for expense in expenses:
        upi_meta = parse_upi_metadata(expense.get("description", ""))
        payer_str = str(expense["paidBy"]) if expense.get("paidBy") else ""
        payer_obj = serialize_user(users_map[payer_str], include_full=False) if payer_str in users_map else None
        transactions.append(
            {
                "_id": str(expense["_id"]),
                "amount": float(expense.get("amount") or 0.0),
                "description": expense.get("description", ""),
                "category": expense.get("category"),
                "merchantName": upi_meta["merchantName"],
                "utrReference": upi_meta["utrReference"],
                "prevHash": expense.get("prevHash"),
                "currHash": expense.get("currHash"),
                "date": serialize_doc(expense.get("timestamp")),
                "timestamp": serialize_doc(expense.get("timestamp")),
                "userId": payer_obj,
                "paidBy": payer_obj,
            }
        )

    balance_result = await calculate_balances(t_oid)
    balances: list[dict[str, Any]] = []
    for entry in balance_result["simplifiedBalances"]:
        owes_id = str(entry["owes"])
        to_id = str(entry["to"])
        balances.append(
            {
                "owes": serialize_user(users_map[owes_id], include_full=False) if owes_id in users_map else {"_id": owes_id},
                "to": serialize_user(users_map[to_id], include_full=False) if to_id in users_map else {"_id": to_id},
                "amount": float(entry.get("amount") or 0.0),
            }
        )

    members = [
        serialize_user(users_map[mid], include_full=False)
        for mid in member_ids
        if mid in users_map
    ]

    return {
        "totalBudget": total_budget,
        "totalSpent": total_spent,
        "remainingBudget": remaining_budget,
        "transactions": transactions,
        "balances": balances,
        "personToPersonBalances": serialize_doc(balance_result["exactBalances"]),
        "members": members,
    }
