from __future__ import annotations

import hashlib
from datetime import datetime, timezone

import httpx
import pytest

from app.core import config, database
from app.main import create_app
from app.realtime import socket_server
from app.services import travel_service


@pytest.mark.asyncio
async def test_full_tripper_e2e_flow(monkeypatch, tmp_path):
    test_db_name = "project-tripper-e2e-test"
    monkeypatch.setenv("MONGO_URI", f"mongodb://127.0.0.1:27017/{test_db_name}")
    monkeypatch.setenv("JWT_SECRET", "e2e-test-secret-key-at-least-32-bytes-long")
    monkeypatch.setenv("OPENAI_API_KEY", "")
    monkeypatch.setenv("TRIP_MEDIA_STORAGE_PATH", str(tmp_path / "trip-media"))
    monkeypatch.setenv("TRIP_MEDIA_MAX_FILE_BYTES", "1024")
    config.get_settings.cache_clear()

    emitted_events: list[tuple[str, object, str | None]] = []

    async def spy_emit(event, data=None, room=None, **_kwargs):
        emitted_events.append((event, data, room))

    monkeypatch.setattr(socket_server.sio, "emit", spy_emit)

    async def place_search(_query, *, limit=8):
        return [
            {
                "name": "Example Cafe",
                "address": "Example Road",
                "coordinates": [77.21, 28.61],
                "source": "Test place provider",
                "checkedAt": "2026-12-22T00:00:00+00:00",
            }
        ]

    async def route_estimate(coordinates):
        return {
            "distanceMeters": 1200,
            "durationSeconds": 300,
            "geometry": coordinates,
            "source": "Test route provider",
            "checkedAt": "2026-12-22T00:00:00+00:00",
        }

    async def weather_now(_latitude, _longitude):
        return {
            "temperatureC": 24,
            "description": "Clear sky",
            "source": "Test weather provider",
            "checkedAt": "2026-12-22T00:00:00+00:00",
        }

    monkeypatch.setattr(travel_service.places_provider, "search", place_search)
    monkeypatch.setattr(travel_service.route_provider, "route", route_estimate)
    monkeypatch.setattr(travel_service.weather_provider, "current", weather_now)

    db = await database.connect_db()
    await db.client.drop_database(test_db_name)
    await database.ensure_indexes(db)

    app = create_app()
    transport = httpx.ASGITransport(app=app)

    try:
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            # 1. Register two users (case-insensitive email check)
            r1 = await client.post(
                "/api/auth/register",
                json={"username": "Aarav", "email": "Aarav@Example.com", "password": "StrongPass123!"},
            )
            assert r1.status_code == 201
            token1 = r1.json()["token"]
            user1_id = r1.json()["user"]["_id"]

            r_dup = await client.post(
                "/api/auth/register",
                json={"username": "Aarav2", "email": "aarav@example.com", "password": "StrongPass123!"},
            )
            assert r_dup.status_code == 400
            assert "message" in r_dup.json()

            r2 = await client.post(
                "/api/auth/register",
                json={"username": "Diya", "email": "diya@example.com", "password": "StrongPass123!"},
            )
            assert r2.status_code == 201
            token2 = r2.json()["token"]
            user2_id = r2.json()["user"]["_id"]

            h1 = {"Authorization": f"Bearer {token1}"}
            h2 = {"Authorization": f"Bearer {token2}"}

            # 2. Login check
            r_login = await client.post(
                "/api/auth/login",
                json={"email": "AARAV@example.com", "password": "StrongPass123!"},
            )
            assert r_login.status_code == 200

            # 3. Create trip & join via join_code
            r_trip = await client.post(
                "/api/trips/create",
                headers=h1,
                json={"title": "Goa Crew", "description": "Beach weekend", "total_budget": 1000},
            )
            assert r_trip.status_code == 201
            trip = r_trip.json()
            trip_id = trip["_id"]
            join_code = trip["join_code"]

            r_other_trip = await client.post(
                "/api/trips/create",
                headers=h2,
                json={"title": "Private Trip", "description": "Other group", "total_budget": 500},
            )
            assert r_other_trip.status_code == 201
            other_trip_id = r_other_trip.json()["_id"]

            # Cross-trip reads and uploads are rejected before exposing booking, media, or AI state.
            assert (
                await client.get(
                    f"/api/trips/{other_trip_id}/bookings",
                    headers=h1,
                )
            ).status_code == 403
            assert (
                await client.get(
                    f"/api/trips/{other_trip_id}/media",
                    headers=h1,
                )
            ).status_code == 403
            assert (
                await client.get(
                    f"/api/trips/{other_trip_id}/receipt",
                    headers=h1,
                )
            ).status_code == 403
            assert (
                await client.get(
                    f"/api/ai/status/{other_trip_id}",
                    headers=h1,
                )
            ).status_code == 403
            assert (
                await client.post(
                    f"/api/trips/{other_trip_id}/media",
                    headers=h1,
                    data={"kind": "photo", "album": "Private"},
                    files={"file": ("hidden.jpg", b"\xff\xd8\xffdata", "image/jpeg")},
                )
            ).status_code == 403

            r_join = await client.post(
                "/api/users/join",
                headers=h2,
                json={"join_code": join_code.lower()},
            )
            assert r_join.status_code == 200
            assert len(r_join.json()["trip"]["members"]) == 2

            # External transport links lead elsewhere; Tripper stores only user-entered metadata.
            r_invalid_booking = await client.post(
                f"/api/trips/{trip_id}/bookings",
                headers=h2,
                json={"transport_type": "flight", "provider": "Unknown"},
            )
            assert r_invalid_booking.status_code == 400
            r_booking = await client.post(
                f"/api/trips/{trip_id}/bookings",
                headers=h2,
                json={
                    "transport_type": "train",
                    "provider": "IRCTC",
                    "reference": "PNR-123456",
                    "departure_time": "2026-12-24T08:30:00+05:30",
                    "pickup_point": "Madgaon Station",
                    "cancellation_deadline": "2026-12-23T08:30:00+05:30",
                },
            )
            assert r_booking.status_code == 201
            booking_id = r_booking.json()["booking"]["_id"]
            assert r_booking.json()["booking"]["reference"] == "PNR-123456"
            r_bookings = await client.get(f"/api/trips/{trip_id}/bookings", headers=h1)
            assert r_bookings.status_code == 200
            assert r_bookings.json()[0]["provider"] == "IRCTC"
            assert (
                await client.patch(
                    f"/api/trips/{other_trip_id}/bookings/{booking_id}",
                    headers=h2,
                    json={"reference": "SHOULD-NOT-CHANGE"},
                )
            ).status_code == 404
            r_booking_update = await client.patch(
                f"/api/trips/{trip_id}/bookings/{booking_id}",
                headers=h2,
                json={"reference": "PNR-654321"},
            )
            assert r_booking_update.status_code == 200
            assert r_booking_update.json()["booking"]["reference"] == "PNR-654321"
            r_booking_delete = await client.delete(
                f"/api/trips/{trip_id}/bookings/{booking_id}",
                headers=h2,
            )
            assert r_booking_delete.status_code == 200

            # Media is validated, stored outside MongoDB, and accessible only to trip members.
            r_invalid_media = await client.post(
                f"/api/trips/{trip_id}/media",
                headers=h1,
                data={"kind": "photo", "album": "Goa"},
                files={"file": ("bad.jpg", b"not-an-image", "image/jpeg")},
            )
            assert r_invalid_media.status_code == 400
            r_media = await client.post(
                f"/api/trips/{trip_id}/media",
                headers=h1,
                data={"kind": "photo", "album": "Goa memories"},
                files={"file": ("crew.jpg", b"\xff\xd8\xff-trip-photo", "image/jpeg")},
            )
            assert r_media.status_code == 201
            media_id = r_media.json()["media"]["_id"]
            assert r_media.json()["media"]["album"] == "Goa memories"
            r_media_list = await client.get(f"/api/trips/{trip_id}/media", headers=h2)
            assert r_media_list.status_code == 200
            assert r_media_list.json()["configured"] is True
            assert len(r_media_list.json()["items"]) == 1
            r_media_download = await client.get(
                f"/api/trips/{trip_id}/media/{media_id}/download",
                headers=h2,
            )
            assert r_media_download.status_code == 200
            assert r_media_download.content == b"\xff\xd8\xff-trip-photo"
            assert (
                await client.get(
                    f"/api/trips/{other_trip_id}/media/{media_id}/download",
                    headers=h2,
                )
            ).status_code == 404
            r_oversized_media = await client.post(
                f"/api/trips/{trip_id}/media",
                headers=h1,
                data={"kind": "photo", "album": "Goa"},
                files={"file": ("large.jpg", b"\xff\xd8\xff" + b"x" * 2048, "image/jpeg")},
            )
            assert r_oversized_media.status_code == 413

            r_ai_status = await client.get(f"/api/ai/status/{trip_id}", headers=h1)
            assert r_ai_status.status_code == 200
            assert r_ai_status.json()["configured"] is True
            r_ai_draft = await client.post(
                "/api/ai/plan-preview",
                headers=h1,
                json={
                    "tripId": trip_id,
                    "prompt": "Suggest a relaxed itinerary",
                    "destination": "Goa",
                    "preferences": ["beaches", "low cost"],
                    "maxSteps": 2,
                },
            )
            assert r_ai_draft.status_code == 200
            assert r_ai_draft.json()["status"] == "ok"
            assert len(r_ai_draft.json()["dayPlans"]) == 2
            assert r_ai_draft.json()["verified"] is False
            assert "local draft" in r_ai_draft.json()["message"].lower()

            # 4. Add itinerary item + toggle visited
            r_itin = await client.post(
                f"/api/itinerary/{trip_id}",
                headers=h1,
                json={
                    "location_name": "Baga Beach",
                    "coordinates": [73.7669, 15.555],
                    "estimated_cost": 400,
                    "scheduled_time": datetime.now(timezone.utc).isoformat(),
                },
            )
            assert r_itin.status_code == 201
            item_id = r_itin.json()["item"]["_id"]

            # 4a. New trip map and place search are member-only and source-backed.
            r_places = await client.get(
                f"/api/trips/{trip_id}/places",
                headers=h1,
                params={"q": "cafe"},
            )
            assert r_places.status_code == 200
            assert r_places.json()["places"][0]["name"] == "Example Cafe"

            r_map = await client.get(f"/api/trips/{trip_id}/map-data", headers=h1)
            assert r_map.status_code == 200
            assert r_map.json()["weather"]["source"] == "Test weather provider"
            assert r_map.json()["route"]["available"] is False
            assert (await client.get(f"/api/trips/{trip_id}/map-data", headers=h2)).status_code == 200

            r_suggestion = await client.post(
                f"/api/itinerary/{trip_id}/suggestions",
                headers=h2,
                json={
                    "location_name": "Suggested viewpoint",
                    "coordinates": [73.77, 15.56],
                    "address": "North Goa",
                },
            )
            assert r_suggestion.status_code == 201
            suggestion_id = r_suggestion.json()["suggestion"]["_id"]

            r_suggestions = await client.get(
                f"/api/itinerary/{trip_id}/suggestions",
                headers=h1,
            )
            assert r_suggestions.status_code == 200
            assert r_suggestions.json()[0]["_id"] == suggestion_id

            r_vote = await client.post(
                f"/api/itinerary/suggestions/{suggestion_id}/vote",
                headers=h1,
            )
            assert r_vote.status_code == 200
            r_comment = await client.post(
                f"/api/itinerary/suggestions/{suggestion_id}/comments",
                headers=h2,
                json={"text": "Good for sunset"},
            )
            assert r_comment.status_code == 200

            r_second_suggestion = await client.post(
                f"/api/itinerary/{trip_id}/suggestions",
                headers=h2,
                json={"location_name": "Alternative viewpoint"},
            )
            assert r_second_suggestion.status_code == 201
            rejected_suggestion_id = r_second_suggestion.json()["suggestion"]["_id"]
            r_reject = await client.post(
                f"/api/itinerary/suggestions/{rejected_suggestion_id}/reject",
                headers=h1,
            )
            assert r_reject.status_code == 200
            assert r_reject.json()["suggestion"]["status"] == "rejected"

            r_nonadmin_reorder = await client.put(
                f"/api/itinerary/{trip_id}/reorder",
                headers=h2,
                json={"ordered_item_ids": [item_id]},
            )
            assert r_nonadmin_reorder.status_code == 403

            r_approve = await client.post(
                f"/api/itinerary/suggestions/{suggestion_id}/approve",
                headers=h1,
                json={
                    "scheduled_time": datetime.now(timezone.utc).isoformat(),
                    "estimated_cost": 250,
                },
            )
            assert r_approve.status_code == 200
            approved_item_id = r_approve.json()["item"]["_id"]

            r_map_with_route = await client.get(f"/api/trips/{trip_id}/map-data", headers=h1)
            assert r_map_with_route.status_code == 200
            assert r_map_with_route.json()["route"]["available"] is True
            assert len(r_map_with_route.json()["stops"]) == 2

            r_reorder = await client.put(
                f"/api/itinerary/{trip_id}/reorder",
                headers=h1,
                json={"ordered_item_ids": [approved_item_id, item_id]},
            )
            assert r_reorder.status_code == 200
            assert [item["_id"] for item in r_reorder.json()["itinerary"]] == [
                approved_item_id,
                item_id,
            ]

            r_toggle = await client.patch(f"/api/itinerary/{item_id}/toggle-visited", headers=h2)
            assert r_toggle.status_code == 200
            assert r_toggle.json()["visited"] is True

            # 5. Manual expense + UPI payment -> verify prevHash / currHash chain
            r_exp = await client.post(
                "/api/expenses",
                headers=h1,
                json={
                    "tripId": trip_id,
                    "amount": 300,
                    "description": "Scooter rental",
                    "category": "TRANSPORT",
                },
            )
            assert r_exp.status_code == 201
            exp1 = r_exp.json()["expense"]
            assert exp1["prevHash"] == "0"
            expected_h1 = hashlib.sha256(
                f"0|300|Scooter rental|{exp1['timestamp']}".encode("utf-8")
            ).hexdigest()
            assert exp1["currHash"] == expected_h1

            r_upi = await client.post(
                "/api/payments/record-upi",
                headers=h2,
                json={
                    "tripId": trip_id,
                    "merchantUpiId": "cafe@upi",
                    "merchantName": "Beach Cafe",
                    "amount": 100,
                    "utrReference": "UTR987654321",
                },
            )
            assert r_upi.status_code == 200
            exp2 = r_upi.json()["data"]["expense"]
            assert exp2["prevHash"] == exp1["currHash"]

            # 6. Ledger summary & simplified balance (Aarav paid 300, Diya paid 100 -> Diya owes Aarav 100)
            r_ledger = await client.get(f"/api/ledger/{trip_id}", headers=h1)
            assert r_ledger.status_code == 200
            ledger = r_ledger.json()
            assert ledger["totalBudget"] == 1000.0
            assert ledger["totalSpent"] == 400.0
            assert ledger["remainingBudget"] == 600.0
            assert len(ledger["balances"]) == 1
            assert ledger["balances"][0]["owes"]["_id"] == user2_id
            assert ledger["balances"][0]["to"]["_id"] == user1_id
            assert ledger["balances"][0]["amount"] == 100.0
            assert (
                await client.get(f"/api/trips/{trip_id}/receipt", headers=h1)
            ).status_code == 409
            assert (
                await client.put(f"/api/trips/{trip_id}/end", headers=h2)
            ).status_code == 403

            # Complete only on an explicit admin action; retain the ledger settlement verbatim.
            r_end = await client.put(f"/api/trips/{trip_id}/end", headers=h1)
            assert r_end.status_code == 200
            assert r_end.json()["trip"]["status"] == "ended"
            completed_at = r_end.json()["trip"]["completedAt"]
            assert completed_at

            r_receipt = await client.get(f"/api/trips/{trip_id}/receipt", headers=h1)
            assert r_receipt.status_code == 200
            receipt = r_receipt.json()
            assert receipt["trip"]["name"] == "Goa Crew"
            assert receipt["trip"]["completedBy"] == "Aarav"
            assert receipt["budget"] == {
                "planned": 1000.0,
                "actual": 400.0,
                "remaining": 600.0,
                "currency": "INR",
            }
            assert receipt["categoryTotals"] == [
                {"category": "TRANSPORT", "amount": 300.0},
                {"category": "UPI_PAYMENT", "amount": 100.0},
            ]
            assert any(stop["name"] == "Baga Beach" for stop in receipt["stops"])
            assert all(stop["scheduledTime"] for stop in receipt["stops"])
            assert receipt["expenses"][0]["paidBy"] == "Diya"
            assert receipt["settlements"]["whoOwesWhom"] == [
                {"from": "Diya", "to": "Aarav", "amount": 100.0}
            ]
            assert receipt["generatedAt"]
            assert receipt["dataNotes"]
            assert (
                await client.put(f"/api/trips/{trip_id}/end", headers=h1)
            ).json()["trip"]["completedAt"] == completed_at
            assert (await client.get(f"/api/trips/{trip_id}/receipt", headers=h2)).status_code == 200

            # 7. Primary admin protection + kick member cleanup on a separate active trip.
            r_kick_trip = await client.post(
                "/api/trips/create",
                headers=h1,
                json={"title": "Member Removal Test", "total_budget": 200},
            )
            assert r_kick_trip.status_code == 201
            kick_trip_id = r_kick_trip.json()["_id"]
            assert (
                await client.post(
                    "/api/users/join",
                    headers=h2,
                    json={"join_code": r_kick_trip.json()["join_code"]},
                )
            ).status_code == 200

            r_kick_admin = await client.delete(f"/api/trips/{kick_trip_id}/kick/{user1_id}", headers=h1)
            assert r_kick_admin.status_code == 403

            r_kick = await client.delete(f"/api/trips/{kick_trip_id}/kick/{user2_id}", headers=h1)
            assert r_kick.status_code == 200

            # Kicked user loses access to trip, ledger, and dashboard list
            assert (await client.get(f"/api/trips/{kick_trip_id}", headers=h2)).status_code == 403
            assert (await client.get(f"/api/ledger/{kick_trip_id}", headers=h2)).status_code == 403
            assert (await client.get(f"/api/trips/{kick_trip_id}/map-data", headers=h2)).status_code == 403
            assert (
                await client.get(
                    f"/api/trips/{kick_trip_id}/places",
                    headers=h2,
                    params={"q": "cafe"},
                )
            ).status_code == 403
            assert (await client.get(f"/api/itinerary/{kick_trip_id}/suggestions", headers=h2)).status_code == 403
            assert (await client.get(f"/api/trips/{kick_trip_id}/bookings", headers=h2)).status_code == 403
            assert (await client.get(f"/api/trips/{kick_trip_id}/media", headers=h2)).status_code == 403
            assert (await client.get(f"/api/ai/status/{kick_trip_id}", headers=h2)).status_code == 403
            my_trips_u2 = (await client.get("/api/trips/my", headers=h2)).json()["trips"]
            assert all(t["_id"] != kick_trip_id for t in my_trips_u2)

            # 8. Completion locks further expenses.
            r_locked = await client.post(
                "/api/expenses",
                headers=h1,
                json={"tripId": trip_id, "amount": 50, "description": "Late snack"},
            )
            assert r_locked.status_code == 403

            # 9. Verify all 6 Socket.IO event names were emitted
            seen_events = {ev[0] for ev in emitted_events}
            expected_events = {
                "budget_updated",
                "trip_members_updated",
                "trip_ended",
                "receive_message",
                "user_kicked",
                "itinerary_updated",
                "stop_suggestions_updated",
            }
            assert expected_events.issubset(seen_events), f"Missing events: {expected_events - seen_events}"
    finally:
        await db.client.drop_database(test_db_name)
        await database.close_db()
        config.get_settings.cache_clear()
