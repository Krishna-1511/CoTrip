from __future__ import annotations

from datetime import datetime
from typing import Any, Optional

from bson import ObjectId

from app.core.database import get_db


async def find_latest_for_trip(trip_id: ObjectId) -> Optional[dict[str, Any]]:
    return await get_db().expenses.find_one(
        {"tripId": trip_id},
        sort=[("timestamp", -1), ("_id", -1)],
    )


async def find_for_trip(trip_id: ObjectId, *, descending: bool = False) -> list[dict[str, Any]]:
    direction = -1 if descending else 1
    cursor = get_db().expenses.find({"tripId": trip_id}).sort(
        [("timestamp", direction), ("_id", direction)]
    )
    return await cursor.to_list(length=5000)


async def sum_amount_for_trip(trip_id: ObjectId) -> float:
    pipeline = [
        {"$match": {"tripId": trip_id}},
        {"$group": {"_id": "$tripId", "totalSpent": {"$sum": "$amount"}}},
    ]
    rows = await get_db().expenses.aggregate(pipeline).to_list(length=1)
    if not rows:
        return 0.0
    return float(rows[0].get("totalSpent", 0.0))


async def create_expense(
    *,
    trip_id: ObjectId,
    paid_by: ObjectId,
    amount: float,
    description: str,
    category: Optional[str],
    prev_hash: str,
    curr_hash: str,
    timestamp: datetime,
) -> dict[str, Any]:
    doc: dict[str, Any] = {
        "tripId": trip_id,
        "paidBy": paid_by,
        "amount": float(amount),
        "description": description,
        "category": category,
        "prevHash": prev_hash,
        "currHash": curr_hash,
        "timestamp": timestamp,
    }
    result = await get_db().expenses.insert_one(doc)
    doc["_id"] = result.inserted_id
    return doc
