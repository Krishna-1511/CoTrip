from __future__ import annotations

import logging
from typing import Any

from app.core.exceptions import AppError
from app.core.serializers import serialize_doc, to_object_id
from app.integrations.travel_providers import (
    NominatimPlacesProvider,
    OpenMeteoWeatherProvider,
    OsrmRouteProvider,
    TravelProviderError,
)
from app.repositories import itinerary_repository
from app.services.itinerary_service import ensure_trip_member, is_valid_coordinates

logger = logging.getLogger("tripper.travel")

places_provider = NominatimPlacesProvider()
route_provider = OsrmRouteProvider()
weather_provider = OpenMeteoWeatherProvider()


def _coordinates_from_item(item: dict[str, Any]) -> list[float] | None:
    location = item.get("location")
    coordinates = location.get("coordinates") if isinstance(location, dict) else None
    if coordinates is None:
        coordinates = item.get("coordinates")
    if not is_valid_coordinates(coordinates):
        return None
    if coordinates[0] == 0 and coordinates[1] == 0:
        return None
    return [float(coordinates[0]), float(coordinates[1])]


async def get_map_data(*, trip_id: str, requester_id: str) -> dict[str, Any]:
    trip_oid = to_object_id(trip_id)
    if trip_oid is None:
        raise AppError(400, "Invalid tripId")
    await ensure_trip_member(trip_id, requester_id)

    itinerary = await itinerary_repository.find_for_trip(trip_oid)
    stops: list[dict[str, Any]] = []
    mapped_coordinates: list[list[float]] = []
    first_mapped_stop: dict[str, Any] | None = None

    for item in itinerary:
        coordinates = _coordinates_from_item(item)
        stop = {
            "id": str(item["_id"]),
            "name": item.get("location_name"),
            "coordinates": coordinates,
            "scheduledTime": serialize_doc(item.get("scheduled_time")),
        }
        stops.append(stop)
        if coordinates is not None:
            mapped_coordinates.append(coordinates)
            if first_mapped_stop is None:
                first_mapped_stop = stop

    route: dict[str, Any] = {
        "available": False,
        "source": route_provider.provider_name,
        "message": "Add at least two itinerary stops with map locations to calculate a route.",
    }
    if len(mapped_coordinates) >= 2:
        try:
            route = {"available": True, **await route_provider.route(mapped_coordinates)}
        except TravelProviderError as exc:
            logger.warning("Route provider unavailable (%s): %s", exc.provider, exc.message)
            route = {
                "available": False,
                "source": exc.provider,
                "message": exc.message,
            }

    weather: dict[str, Any] = {
        "available": False,
        "source": weather_provider.provider_name,
        "message": "Add a stop with a map location to see local weather.",
    }
    if first_mapped_stop is not None:
        longitude, latitude = first_mapped_stop["coordinates"]
        try:
            weather = {
                "available": True,
                "locationName": first_mapped_stop["name"],
                **await weather_provider.current(latitude, longitude),
            }
        except TravelProviderError as exc:
            logger.warning("Weather provider unavailable (%s): %s", exc.provider, exc.message)
            weather = {
                "available": False,
                "source": exc.provider,
                "message": exc.message,
            }

    return {
        "stops": stops,
        "route": route,
        "weather": weather,
    }


async def search_places(
    *,
    trip_id: str,
    requester_id: str,
    query: str,
) -> dict[str, Any]:
    trip_oid = to_object_id(trip_id)
    if trip_oid is None:
        raise AppError(400, "Invalid tripId")
    await ensure_trip_member(trip_id, requester_id)

    clean_query = query.strip()
    if not clean_query:
        raise AppError(400, "Search query is required")
    try:
        places = await places_provider.search(clean_query)
    except TravelProviderError as exc:
        logger.warning("Place provider unavailable (%s): %s", exc.provider, exc.message)
        raise AppError(503, f"{exc.provider}: {exc.message}") from exc

    return {
        "places": places,
        "query": clean_query,
        "source": places_provider.provider_name,
        "checkedAt": places[0]["checkedAt"] if places else None,
    }
