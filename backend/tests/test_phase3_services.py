from __future__ import annotations

import hashlib
from datetime import datetime, timezone

from bson import ObjectId

from app.main import create_app
from app.services.ledger_service import generate_expense_hash, parse_upi_metadata
from app.services.splitwise_service import compute_balances_from_data
from app.services.trip_service import is_trip_admin


def test_expense_hash_matches_node_sha256_formula():
    ts = datetime(2026, 12, 21, 10, 15, 30, 50000, tzinfo=timezone.utc)
    expected_raw = "prev123|450|Dinner at Shack|2026-12-21T10:15:30.050Z"
    expected_hash = hashlib.sha256(expected_raw.encode("utf-8")).hexdigest()
    assert generate_expense_hash("prev123", 450.0, "Dinner at Shack", ts) == expected_hash


def test_parse_upi_metadata():
    desc = "UPI payment to Beach Cafe (cafe@upi), UTR: UTR123456789"
    meta = parse_upi_metadata(desc)
    assert meta == {"merchantName": "Beach Cafe", "utrReference": "UTR123456789"}


def test_splitwise_no_double_count_and_zero_member_guard():
    # Zero members must never raise ZeroDivisionError
    simplified, exact = compute_balances_from_data([], [{"paidBy": str(ObjectId()), "amount": 500}])
    assert simplified == []
    assert exact == []

    # 3 members, Alice pays 300 once -> Bob owes Alice 100, Carol owes Alice 100 (NOT 200!)
    alice, bob, carol = str(ObjectId()), str(ObjectId()), str(ObjectId())
    simplified, exact = compute_balances_from_data(
        [alice, bob, carol],
        [{"paidBy": alice, "amount": 300}],
    )
    assert len(simplified) == 2
    assert all(edge["amount"] == 100.0 for edge in simplified)
    assert all(str(edge["to"]) == alice for edge in simplified)
    assert len(exact) == 2
    assert all(edge["amount"] == 100.0 for edge in exact)


def test_splitwise_simplifies_chained_debts():
    a, b, c = str(ObjectId()), str(ObjectId()), str(ObjectId())
    # A pays 300, B pays 150, C pays 0 (total 450, fair share 150 each)
    # Net: A=+150, B=0, C=-150 -> Only 1 simplified transfer: C -> A (150)
    simplified, exact = compute_balances_from_data(
        [a, b, c],
        [{"paidBy": a, "amount": 300}, {"paidBy": b, "amount": 150}],
    )
    assert len(simplified) == 1
    assert str(simplified[0]["owes"]) == c
    assert str(simplified[0]["to"]) == a
    assert simplified[0]["amount"] == 150.0
    # Exact netted edges: B->A (50), C->A (100), C->B (50)
    assert len(exact) == 3


def test_is_trip_admin_handles_primary_and_admins_array():
    primary = str(ObjectId())
    co_admin = str(ObjectId())
    member = str(ObjectId())
    trip = {"admin": ObjectId(primary), "admins": [ObjectId(co_admin)]}

    assert is_trip_admin(trip, primary) is True
    assert is_trip_admin(trip, co_admin) is True
    assert is_trip_admin(trip, member) is False


def test_all_api_routes_registered():
    app = create_app()
    paths = set(app.openapi()["paths"].keys())
    expected = {
        "/api/auth/register",
        "/api/auth/login",
        "/api/auth/google",
        "/api/users/join",
        "/api/users/profile-picture",
        "/api/trips/my",
        "/api/trips/{trip_id}",
        "/api/trips/create",
        "/api/trips/{trip_id}/promote/{user_id}",
        "/api/trips/{trip_id}/demote/{user_id}",
        "/api/trips/{trip_id}/kick/{user_id}",
        "/api/trips/{trip_id}/budget",
        "/api/trips/{trip_id}/end",
        "/api/expenses",
        "/api/payments/record-upi",
        "/api/ledger/{trip_id}",
        "/api/activities/{trip_id}",
        "/api/itinerary/{trip_id}",
        "/api/itinerary/{item_id}",
        "/api/itinerary/{item_id}/toggle-visited",
    }
    missing = expected - paths
    assert not missing, f"Missing routes: {missing}"
