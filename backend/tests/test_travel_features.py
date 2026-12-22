from __future__ import annotations

from typing import Any

import pytest
from bson import ObjectId
from pymongo.errors import PyMongoError

from app.core.exceptions import AppError
from app.integrations.travel_providers import (
    NominatimPlacesProvider,
    TravelProviderError,
)
from app.repositories import itinerary_repository, stop_suggestion_repository, trip_repository
from app.services import itinerary_service, stop_suggestion_service, travel_service


def test_nominatim_results_include_only_observed_place_details():
    provider = NominatimPlacesProvider()
    place = provider._normalize(
        {
            "lat": "28.6139",
            "lon": "77.2090",
            "name": "Example Cafe",
            "display_name": "Example Cafe, New Delhi",
            "osm_type": "node",
            "osm_id": 123,
            "extratags": {"opening_hours": "Mo-Su 09:00-20:00", "contact:phone": "+91 123"},
        },
        "2026-12-22T00:00:00+00:00",
    )

    assert place == {
        "coordinates": [77.209, 28.6139],
        "source": "OpenStreetMap Nominatim",
        "checkedAt": "2026-12-22T00:00:00+00:00",
        "name": "Example Cafe",
        "address": "Example Cafe, New Delhi",
        "openingHours": "Mo-Su 09:00-20:00",
        "phone": "+91 123",
        "sourceUrl": "https://www.openstreetmap.org/node/123",
    }
    assert "rating" not in place
    assert "estimatedCost" not in place


def test_nominatim_omits_results_without_name_or_valid_coordinates():
    provider = NominatimPlacesProvider()

    assert provider._normalize({"lat": "0", "lon": "0"}, "checked") is None
    assert provider._normalize(
        {"lat": "91", "lon": "77", "name": "Invalid"},
        "checked",
    ) is None


@pytest.mark.asyncio
async def test_map_data_survives_independent_route_and_weather_provider_failures(monkeypatch):
    trip_id = ObjectId()
    member_id = ObjectId()
    itinerary_items = [
        {
            "_id": ObjectId(),
            "location_name": "Stop A",
            "location": {"type": "Point", "coordinates": [77.2, 28.6]},
        },
        {
            "_id": ObjectId(),
            "location_name": "Stop B",
            "location": {"type": "Point", "coordinates": [77.3, 28.7]},
        },
    ]

    async def find_trip(_trip_id, *, projection=None):
        return {"members": [member_id], "status": "active"}

    async def find_items(_trip_id):
        return itinerary_items

    async def route_failure(_coordinates):
        raise TravelProviderError("test routes", "Route provider unavailable")

    async def weather_failure(_latitude, _longitude):
        raise TravelProviderError("test weather", "Weather provider unavailable")

    monkeypatch.setattr(trip_repository, "find_by_id", find_trip)
    monkeypatch.setattr(itinerary_repository, "find_for_trip", find_items)
    monkeypatch.setattr(travel_service.route_provider, "route", route_failure)
    monkeypatch.setattr(travel_service.weather_provider, "current", weather_failure)

    result = await travel_service.get_map_data(
        trip_id=str(trip_id),
        requester_id=str(member_id),
    )

    assert len(result["stops"]) == 2
    assert result["stops"][0]["coordinates"] == [77.2, 28.6]
    assert result["route"]["available"] is False
    assert result["route"]["message"] == "Route provider unavailable"
    assert result["weather"]["available"] is False
    assert result["weather"]["message"] == "Weather provider unavailable"


@pytest.mark.asyncio
async def test_travel_and_suggestion_services_reject_non_members_before_data_access(monkeypatch):
    trip_id = ObjectId()
    suggestion_id = ObjectId()
    non_member_id = ObjectId()
    owner_id = ObjectId()
    suggestion = {
        "_id": suggestion_id,
        "tripId": trip_id,
        "location_name": "Private stop",
        "status": "pending",
        "votes": [],
    }

    async def find_trip(_trip_id, *, projection=None):
        return {
            "members": [owner_id],
            "admin": owner_id,
            "admins": [owner_id],
            "status": "active",
        }

    async def find_suggestion(_suggestion_id):
        return suggestion

    async def should_not_search(*_args, **_kwargs):
        raise AssertionError("Place provider called before membership validation")

    monkeypatch.setattr(trip_repository, "find_by_id", find_trip)
    monkeypatch.setattr(stop_suggestion_repository, "find_by_id", find_suggestion)
    monkeypatch.setattr(travel_service.places_provider, "search", should_not_search)

    with pytest.raises(AppError) as map_error:
        await travel_service.get_map_data(
            trip_id=str(trip_id),
            requester_id=str(non_member_id),
        )
    assert map_error.value.status_code == 403

    with pytest.raises(AppError) as places_error:
        await travel_service.search_places(
            trip_id=str(trip_id),
            requester_id=str(non_member_id),
            query="cafe",
        )
    assert places_error.value.status_code == 403

    with pytest.raises(AppError) as list_error:
        await stop_suggestion_service.list_suggestions(
            trip_id=str(trip_id),
            requester_id=str(non_member_id),
        )
    assert list_error.value.status_code == 403

    with pytest.raises(AppError) as add_error:
        await stop_suggestion_service.add_suggestion(
            trip_id=str(trip_id),
            requester={"_id": non_member_id, "username": "Outsider"},
            location_name="Private stop",
            coordinates=None,
            address=None,
            estimated_cost=None,
        )
    assert add_error.value.status_code == 403

    with pytest.raises(AppError) as vote_error:
        await stop_suggestion_service.vote_suggestion(
            suggestion_id=str(suggestion_id),
            requester_id=str(non_member_id),
        )
    assert vote_error.value.status_code == 403

    with pytest.raises(AppError) as comment_error:
        await stop_suggestion_service.add_comment(
            suggestion_id=str(suggestion_id),
            requester={"_id": non_member_id, "username": "Outsider"},
            text="Can we go?",
        )
    assert comment_error.value.status_code == 403

    with pytest.raises(AppError) as approve_error:
        await stop_suggestion_service.approve_suggestion(
            suggestion_id=str(suggestion_id),
            requester={"_id": non_member_id, "username": "Outsider"},
            scheduled_time="2026-12-24T10:00:00Z",
            estimated_cost=100,
        )
    assert approve_error.value.status_code == 403

    with pytest.raises(AppError) as reject_error:
        await stop_suggestion_service.reject_suggestion(
            suggestion_id=str(suggestion_id),
            requester={"_id": non_member_id, "username": "Outsider"},
        )
    assert reject_error.value.status_code == 403


@pytest.mark.asyncio
async def test_admin_can_reorder_every_stop_and_order_must_be_complete(monkeypatch):
    trip_id = ObjectId()
    admin_id = ObjectId()
    stop_a = {"_id": ObjectId(), "position": 0}
    stop_b = {"_id": ObjectId(), "position": 1}
    items = [stop_a, stop_b]

    async def find_trip(_trip_id, *, projection=None):
        return {"members": [admin_id], "admin": admin_id, "admins": [admin_id], "status": "active"}

    async def find_items(_trip_id):
        return sorted(items, key=lambda item: item["position"])

    async def set_position(item_id, position):
        for item in items:
            if item["_id"] == item_id:
                item["position"] = position
                return item
        return None

    async def log_activity(**_kwargs):
        return {"text": "reordered"}

    monkeypatch.setattr(trip_repository, "find_by_id", find_trip)
    monkeypatch.setattr(itinerary_repository, "find_for_trip", find_items)
    monkeypatch.setattr(itinerary_repository, "set_position", set_position)
    monkeypatch.setattr(itinerary_service.activity_service, "log_activity", log_activity)

    result, _activity = await itinerary_service.reorder_items(
        trip_id=str(trip_id),
        requester={"_id": admin_id, "username": "Admin"},
        ordered_item_ids=[str(stop_b["_id"]), str(stop_a["_id"])],
    )

    assert [item["_id"] for item in result["itinerary"]] == [
        str(stop_b["_id"]),
        str(stop_a["_id"]),
    ]
    assert stop_b["position"] == 0
    assert stop_a["position"] == 1

    with pytest.raises(AppError, match="include every itinerary stop"):
        await itinerary_service.reorder_items(
            trip_id=str(trip_id),
            requester={"_id": admin_id, "username": "Admin"},
            ordered_item_ids=[str(stop_a["_id"])],
        )


@pytest.mark.asyncio
async def test_admin_approval_adds_suggestion_only_after_schedule_and_cost_are_selected(
    monkeypatch,
):
    trip_id = ObjectId()
    suggestion_id = ObjectId()
    admin_id = ObjectId()
    suggestion = {
        "_id": suggestion_id,
        "tripId": trip_id,
        "location_name": "Suggested lake",
        "coordinates": [77.2, 28.6],
        "status": "pending",
    }
    added: dict[str, Any] = {}

    async def find_suggestion(_suggestion_id):
        return suggestion

    async def find_trip(_trip_id, *, projection=None):
        return {"members": [admin_id], "admin": admin_id, "admins": [admin_id], "status": "active"}

    async def claim(_suggestion_id):
        return {**suggestion, "status": "approving"}

    async def find_items(_trip_id):
        return []

    async def create_item(**kwargs):
        added.update(kwargs)
        return {"_id": ObjectId(), **kwargs}

    async def set_status(_suggestion_id, *, status, updates=None):
        return {**suggestion, **(updates or {}), "status": status}

    monkeypatch.setattr(stop_suggestion_repository, "find_by_id", find_suggestion)
    monkeypatch.setattr(trip_repository, "find_by_id", find_trip)
    monkeypatch.setattr(stop_suggestion_repository, "claim_pending_suggestion", claim)
    monkeypatch.setattr(itinerary_repository, "find_for_trip", find_items)
    monkeypatch.setattr(itinerary_repository, "create_item", create_item)
    monkeypatch.setattr(stop_suggestion_repository, "set_status", set_status)

    result = await stop_suggestion_service.approve_suggestion(
        suggestion_id=str(suggestion_id),
        requester={"_id": admin_id, "username": "Admin"},
        scheduled_time="2026-12-24T10:00:00Z",
        estimated_cost=150,
    )

    assert added["location_name"] == "Suggested lake"
    assert added["coordinates"] == [77.2, 28.6]
    assert added["estimated_cost"] == 150
    assert added["position"] == 0
    assert result["suggestion"]["status"] == "approved"
    assert result["item"]["scheduled_time"] == "2026-12-24T10:00:00.000Z"


@pytest.mark.asyncio
async def test_failed_approval_status_update_removes_created_stop_and_reopens_suggestion(
    monkeypatch,
):
    trip_id = ObjectId()
    suggestion_id = ObjectId()
    admin_id = ObjectId()
    suggestion = {
        "_id": suggestion_id,
        "tripId": trip_id,
        "location_name": "Suggested lake",
        "coordinates": [77.2, 28.6],
        "status": "pending",
    }
    created_item = {"_id": ObjectId(), "location_name": "Suggested lake"}
    cleanup_calls: list[tuple[str, ObjectId]] = []

    async def find_suggestion(_suggestion_id):
        return suggestion

    async def find_trip(_trip_id, *, projection=None):
        return {"members": [admin_id], "admin": admin_id, "admins": [admin_id], "status": "active"}

    async def claim(_suggestion_id):
        return {**suggestion, "status": "approving"}

    async def find_items(_trip_id):
        return []

    async def create_item(**_kwargs):
        return created_item

    async def update_status(*_args, **_kwargs):
        raise PyMongoError("database unavailable")

    async def delete_item(item_id):
        cleanup_calls.append(("delete", item_id))
        return True

    async def reset_suggestion(item_id):
        cleanup_calls.append(("reset", item_id))

    monkeypatch.setattr(stop_suggestion_repository, "find_by_id", find_suggestion)
    monkeypatch.setattr(trip_repository, "find_by_id", find_trip)
    monkeypatch.setattr(stop_suggestion_repository, "claim_pending_suggestion", claim)
    monkeypatch.setattr(itinerary_repository, "find_for_trip", find_items)
    monkeypatch.setattr(itinerary_repository, "create_item", create_item)
    monkeypatch.setattr(stop_suggestion_repository, "set_status", update_status)
    monkeypatch.setattr(itinerary_repository, "delete_item", delete_item)
    monkeypatch.setattr(stop_suggestion_repository, "reset_approving_suggestion", reset_suggestion)

    with pytest.raises(PyMongoError, match="database unavailable"):
        await stop_suggestion_service.approve_suggestion(
            suggestion_id=str(suggestion_id),
            requester={"_id": admin_id, "username": "Admin"},
            scheduled_time="2026-12-24T10:00:00Z",
            estimated_cost=150,
        )

    assert cleanup_calls == [
        ("delete", created_item["_id"]),
        ("reset", suggestion_id),
    ]
