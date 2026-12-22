from __future__ import annotations

import asyncio
import time
from datetime import datetime, timezone
from typing import Any, Protocol
from urllib.parse import quote

import httpx

from app.core.config import get_settings


class TravelProviderError(Exception):
    def __init__(self, provider: str, message: str) -> None:
        super().__init__(message)
        self.provider = provider
        self.message = message


class PlacesProvider(Protocol):
    async def search(self, query: str, *, limit: int = 8) -> list[dict[str, Any]]: ...


class RouteProvider(Protocol):
    async def route(self, coordinates: list[list[float]]) -> dict[str, Any]: ...


class WeatherProvider(Protocol):
    async def current(self, latitude: float, longitude: float) -> dict[str, Any]: ...


async def _get_json(
    *,
    provider: str,
    url: str,
    params: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
) -> Any:
    try:
        async with httpx.AsyncClient(timeout=8.0, headers=headers) as client:
            response = await client.get(url, params=params)
            if response.status_code == 429:
                raise TravelProviderError(provider, "The data provider is rate-limiting requests.")
            response.raise_for_status()
            return response.json()
    except TravelProviderError:
        raise
    except httpx.TimeoutException as exc:
        raise TravelProviderError(provider, "The data provider timed out.") from exc
    except httpx.HTTPStatusError as exc:
        raise TravelProviderError(provider, "The data provider returned an error.") from exc
    except httpx.RequestError as exc:
        raise TravelProviderError(provider, "The data provider is currently unreachable.") from exc
    except ValueError as exc:
        raise TravelProviderError(provider, "The data provider returned an invalid response.") from exc


def _checked_at() -> str:
    return datetime.now(timezone.utc).isoformat()


class NominatimPlacesProvider:
    provider_name = "OpenStreetMap Nominatim"
    cache_ttl_seconds = 300

    def __init__(self) -> None:
        self._request_lock = asyncio.Lock()
        self._last_request_at = 0.0
        self._cache: dict[str, tuple[float, list[dict[str, Any]]]] = {}

    async def _wait_for_rate_limit(self) -> None:
        async with self._request_lock:
            delay = 1.0 - (time.monotonic() - self._last_request_at)
            if delay > 0:
                await asyncio.sleep(delay)
            self._last_request_at = time.monotonic()

    async def search(self, query: str, *, limit: int = 8) -> list[dict[str, Any]]:
        clean_query = query.strip()
        cache_key = clean_query.casefold()
        cached = self._cache.get(cache_key)
        if cached and time.monotonic() - cached[0] < self.cache_ttl_seconds:
            return cached[1]

        settings = get_settings()
        if not settings.nominatim_base_url.strip() or not settings.nominatim_user_agent.strip():
            raise TravelProviderError(self.provider_name, "Place search is not configured.")

        await self._wait_for_rate_limit()
        data = await _get_json(
            provider=self.provider_name,
            url=f"{settings.nominatim_base_url.rstrip('/')}/search",
            params={
                "q": clean_query,
                "format": "jsonv2",
                "addressdetails": 1,
                "extratags": 1,
                "limit": min(max(limit, 1), 10),
            },
            headers={
                "User-Agent": settings.nominatim_user_agent,
                "Accept": "application/json",
            },
        )
        if not isinstance(data, list):
            raise TravelProviderError(self.provider_name, "The data provider returned an invalid response.")

        checked_at = _checked_at()
        places = [place for row in data if (place := self._normalize(row, checked_at))]
        self._cache[cache_key] = (time.monotonic(), places)
        if len(self._cache) > 100:
            oldest_key = min(self._cache, key=lambda key: self._cache[key][0])
            self._cache.pop(oldest_key, None)
        return places

    def _normalize(self, row: Any, checked_at: str) -> dict[str, Any] | None:
        if not isinstance(row, dict):
            return None
        try:
            latitude = float(row["lat"])
            longitude = float(row["lon"])
        except (KeyError, TypeError, ValueError):
            return None
        if not (-90 <= latitude <= 90 and -180 <= longitude <= 180):
            return None

        place: dict[str, Any] = {
            "coordinates": [longitude, latitude],
            "source": self.provider_name,
            "checkedAt": checked_at,
        }
        name = row.get("name")
        address = row.get("display_name")
        if isinstance(name, str) and name.strip():
            place["name"] = name.strip()
        if isinstance(address, str) and address.strip():
            place["address"] = address.strip()
        if "name" not in place and "address" not in place:
            return None

        extra_tags = row.get("extratags")
        if isinstance(extra_tags, dict):
            hours = extra_tags.get("opening_hours")
            phone = extra_tags.get("phone") or extra_tags.get("contact:phone")
            if isinstance(hours, str) and hours.strip():
                place["openingHours"] = hours.strip()
            if isinstance(phone, str) and phone.strip():
                place["phone"] = phone.strip()

        osm_type = row.get("osm_type")
        osm_id = row.get("osm_id")
        osm_paths = {"node": "node", "way": "way", "relation": "relation"}
        if isinstance(osm_type, str) and osm_type.lower() in osm_paths and osm_id is not None:
            place["sourceUrl"] = (
                f"https://www.openstreetmap.org/{osm_paths[osm_type.lower()]}/"
                f"{quote(str(osm_id), safe='')}"
            )
        category = row.get("type")
        if isinstance(category, str) and category.strip():
            place["category"] = category.strip()
        return place


class OsrmRouteProvider:
    provider_name = "OSRM demo routing"

    async def route(self, coordinates: list[list[float]]) -> dict[str, Any]:
        if len(coordinates) < 2:
            raise TravelProviderError(self.provider_name, "At least two mapped stops are needed for routing.")

        settings = get_settings()
        if not settings.osrm_base_url.strip():
            raise TravelProviderError(self.provider_name, "Route information is not configured.")

        coordinates_path = ";".join(f"{longitude},{latitude}" for longitude, latitude in coordinates)
        data = await _get_json(
            provider=self.provider_name,
            url=f"{settings.osrm_base_url.rstrip('/')}/route/v1/driving/{coordinates_path}",
            params={"overview": "full", "geometries": "geojson", "steps": "false"},
            headers={"User-Agent": "Tripper/1.0", "Accept": "application/json"},
        )
        routes = data.get("routes") if isinstance(data, dict) else None
        if not isinstance(routes, list) or not routes or not isinstance(routes[0], dict):
            raise TravelProviderError(self.provider_name, "No driving route was found for these stops.")

        route = routes[0]
        geometry = route.get("geometry")
        route_coordinates = geometry.get("coordinates") if isinstance(geometry, dict) else None
        distance = route.get("distance")
        duration = route.get("duration")
        if (
            not isinstance(route_coordinates, list)
            or not isinstance(distance, (int, float))
            or not isinstance(duration, (int, float))
        ):
            raise TravelProviderError(self.provider_name, "The route response was incomplete.")

        return {
            "distanceMeters": float(distance),
            "durationSeconds": float(duration),
            "geometry": route_coordinates,
            "source": self.provider_name,
            "checkedAt": _checked_at(),
        }


class OpenMeteoWeatherProvider:
    provider_name = "Open-Meteo"
    weather_descriptions = {
        0: "Clear sky",
        1: "Mainly clear",
        2: "Partly cloudy",
        3: "Overcast",
        45: "Fog",
        48: "Depositing rime fog",
        51: "Light drizzle",
        53: "Moderate drizzle",
        55: "Dense drizzle",
        56: "Freezing drizzle",
        57: "Dense freezing drizzle",
        61: "Slight rain",
        63: "Moderate rain",
        65: "Heavy rain",
        66: "Freezing rain",
        67: "Heavy freezing rain",
        71: "Slight snow",
        73: "Moderate snow",
        75: "Heavy snow",
        77: "Snow grains",
        80: "Slight rain showers",
        81: "Moderate rain showers",
        82: "Violent rain showers",
        85: "Slight snow showers",
        86: "Heavy snow showers",
        95: "Thunderstorm",
        96: "Thunderstorm with slight hail",
        99: "Thunderstorm with heavy hail",
    }

    async def current(self, latitude: float, longitude: float) -> dict[str, Any]:
        settings = get_settings()
        if not settings.open_meteo_base_url.strip():
            raise TravelProviderError(self.provider_name, "Weather information is not configured.")

        data = await _get_json(
            provider=self.provider_name,
            url=settings.open_meteo_base_url,
            params={
                "latitude": latitude,
                "longitude": longitude,
                "current": (
                    "temperature_2m,apparent_temperature,relative_humidity_2m,"
                    "weather_code,wind_speed_10m"
                ),
                "timezone": "auto",
            },
            headers={"User-Agent": "Tripper/1.0", "Accept": "application/json"},
        )
        current = data.get("current") if isinstance(data, dict) else None
        if not isinstance(current, dict) or "temperature_2m" not in current:
            raise TravelProviderError(self.provider_name, "The weather response was incomplete.")

        return {
            "temperatureC": current.get("temperature_2m"),
            "apparentTemperatureC": current.get("apparent_temperature"),
            "relativeHumidityPercent": current.get("relative_humidity_2m"),
            "weatherCode": current.get("weather_code"),
            "description": self.weather_descriptions.get(current.get("weather_code")),
            "windSpeedKmh": current.get("wind_speed_10m"),
            "forecastTime": current.get("time"),
            "source": self.provider_name,
            "checkedAt": _checked_at(),
        }
