import { useCallback, useEffect, useMemo, useState } from "react";
import PropTypes from "prop-types";
import L from "leaflet";
import {
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  useMap,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerIconRetina from "leaflet/dist/images/marker-icon-2x.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";
import { CloudSun, MapPinned, RefreshCw, Route, Thermometer } from "lucide-react";
import api from "../api/axios";
import { mapProvider } from "../utils/mapProviders.js";
import {
  formatDistance,
  formatDuration,
  toLatLng,
  routeToLatLngs,
} from "../utils/travelData.js";

const stopMarker = L.icon({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIconRetina,
  shadowUrl: markerShadow,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

const MapViewport = ({ points }) => {
  const map = useMap();

  useEffect(() => {
    if (points.length === 1) {
      map.setView(points[0], 13);
    } else if (points.length > 1) {
      map.fitBounds(L.latLngBounds(points), { padding: [28, 28], maxZoom: 13 });
    }
  }, [map, points]);

  return null;
};

MapViewport.propTypes = {
  points: PropTypes.arrayOf(PropTypes.arrayOf(PropTypes.number)).isRequired,
};

const formatTimestamp = (value) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleString();
};

const Metric = ({ label, value }) =>
  value === null || value === undefined ? null : (
    <div className="rounded-xl bg-slate-50 px-3 py-2">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-0.5 text-sm font-bold text-slate-900">{value}</p>
    </div>
  );

Metric.propTypes = {
  label: PropTypes.string.isRequired,
  value: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
};

const TripMapPanel = ({ tripId, socket }) => {
  const [mapData, setMapData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const loadMapData = useCallback(
    async (showInitialLoader = false) => {
      if (!tripId) return;
      if (showInitialLoader) setLoading(true);
      else setRefreshing(true);
      setError("");
      try {
        const response = await api.get(`/trips/${tripId}/map-data`);
        setMapData(response.data);
      } catch (requestError) {
        setError(
          requestError?.response?.data?.message ||
            "Map and trip information could not be loaded."
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [tripId]
  );

  useEffect(() => {
    loadMapData(true);
  }, [loadMapData]);

  useEffect(() => {
    if (!socket) return undefined;
    socket.on("itinerary_updated", loadMapData);
    return () => socket.off("itinerary_updated", loadMapData);
  }, [socket, loadMapData]);

  const stops = useMemo(() => mapData?.stops || [], [mapData?.stops]);
  const mappedStops = useMemo(
    () =>
      stops
        .map((stop) => ({ ...stop, latLng: toLatLng(stop.coordinates) }))
        .filter((stop) => stop.latLng),
    [stops]
  );
  const points = useMemo(() => mappedStops.map((stop) => stop.latLng), [mappedStops]);
  const routePoints = useMemo(
    () => routeToLatLngs(mapData?.route?.geometry),
    [mapData?.route?.geometry]
  );
  const weather = mapData?.weather;
  const route = mapData?.route;

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div>
          <div className="flex items-center gap-2">
            <MapPinned className="h-4 w-4 text-teal-700" />
            <h2 className="text-base font-bold text-slate-900">Trip map &amp; conditions</h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {stops.length} itinerary stop{stops.length === 1 ? "" : "s"} · {mapProvider.name}
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadMapData()}
          disabled={loading || refreshing}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      <div className="grid gap-4 p-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(220px,0.8fr)]">
        <div className="min-w-0">
          {loading ? (
            <div className="h-[320px] animate-pulse rounded-xl bg-slate-100" />
          ) : mappedStops.length ? (
            <MapContainer
              center={points[0]}
              zoom={13}
              scrollWheelZoom
              className="h-[320px] w-full rounded-xl"
              aria-label="Map showing itinerary stops"
            >
              <TileLayer
                url={mapProvider.tileUrl}
                attribution={mapProvider.attribution}
                maxZoom={19}
              />
              <MapViewport points={points} />
              {routePoints.length > 1 && (
                <Polyline positions={routePoints} pathOptions={{ color: "#0f8b80", weight: 5 }} />
              )}
              {mappedStops.map((stop, index) => (
                <Marker key={stop.id} position={stop.latLng} icon={stopMarker}>
                  <Popup>
                    <strong>{stop.name || "Trip stop"}</strong>
                    <br />
                    Stop {index + 1}
                    {stop.scheduledTime && (
                      <>
                        <br />
                        {formatTimestamp(stop.scheduledTime) || "Time not available"}
                      </>
                    )}
                  </Popup>
                </Marker>
              ))}
            </MapContainer>
          ) : (
            <div className="flex h-[320px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 px-6 text-center">
              <MapPinned className="h-8 w-8 text-slate-400" />
              <p className="mt-2 text-sm font-semibold text-slate-700">
                No stops with map coordinates yet
              </p>
              <p className="mt-1 max-w-sm text-xs text-slate-500">
                Add a place from search or edit a stop with its location to show it here.
              </p>
            </div>
          )}
          {error && (
            <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700" role="alert">
              {error}
            </p>
          )}
        </div>

        <div className="space-y-3">
          <section className="rounded-xl border border-slate-100 p-3.5">
            <div className="flex items-center gap-2">
              <Route className="h-4 w-4 text-teal-700" />
              <h3 className="text-sm font-bold text-slate-900">Route estimate</h3>
            </div>
            {route?.available ? (
              <>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Metric label="Distance" value={formatDistance(route.distanceMeters)} />
                  <Metric label="Driving time" value={formatDuration(route.durationSeconds)} />
                </div>
                <p className="mt-2 text-[10px] text-slate-500">
                  {route.source} · Checked {formatTimestamp(route.checkedAt) || "time unavailable"}
                </p>
              </>
            ) : (
              <p className="mt-2 text-xs leading-relaxed text-slate-500">
                {route?.message || "Route estimate is currently unavailable."}
                {route?.source ? ` Source: ${route.source}.` : ""}
              </p>
            )}
          </section>

          <section className="rounded-xl border border-slate-100 p-3.5">
            <div className="flex items-center gap-2">
              <CloudSun className="h-4 w-4 text-amber-600" />
              <h3 className="text-sm font-bold text-slate-900">Current weather</h3>
            </div>
            {weather?.available ? (
              <>
                <p className="mt-2 text-xs text-slate-500">
                  {weather.locationName || "First mapped stop"}
                  {weather.description ? ` · ${weather.description}` : ""}
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Metric
                    label="Temperature"
                    value={
                      Number.isFinite(weather.temperatureC)
                        ? `${weather.temperatureC}°C`
                        : null
                    }
                  />
                  <Metric
                    label="Feels like"
                    value={
                      Number.isFinite(weather.apparentTemperatureC)
                        ? `${weather.apparentTemperatureC}°C`
                        : null
                    }
                  />
                  <Metric
                    label="Humidity"
                    value={
                      Number.isFinite(weather.relativeHumidityPercent)
                        ? `${weather.relativeHumidityPercent}%`
                        : null
                    }
                  />
                  <Metric
                    label="Wind"
                    value={
                      Number.isFinite(weather.windSpeedKmh)
                        ? `${weather.windSpeedKmh} km/h`
                        : null
                    }
                  />
                </div>
                <p className="mt-2 flex items-center gap-1 text-[10px] text-slate-500">
                  <Thermometer className="h-3 w-3" />
                  {weather.source} · Checked{" "}
                  {formatTimestamp(weather.checkedAt) || "time unavailable"}
                  {weather.forecastTime
                    ? ` · Conditions at ${formatTimestamp(weather.forecastTime) || weather.forecastTime}`
                    : ""}
                </p>
              </>
            ) : (
              <p className="mt-2 text-xs leading-relaxed text-slate-500">
                {weather?.message || "Weather information is currently unavailable."}
                {weather?.source ? ` Source: ${weather.source}.` : ""}
              </p>
            )}
          </section>

          {stops.length > 0 && (
            <div className="rounded-xl bg-slate-50 p-3.5">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600">
                Itinerary locations
              </h3>
              <ol className="mt-2 space-y-2">
                {stops.map((stop, index) => (
                  <li key={stop.id} className="flex items-start gap-2 text-xs">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal-100 text-[10px] font-bold text-teal-800">
                      {index + 1}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-slate-800">
                        {stop.name || "Unnamed stop"}
                      </span>
                      <span className="text-slate-500">
                        {stop.latLng
                          ? formatTimestamp(stop.scheduledTime) || "Time not set"
                          : "Map location not provided"}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      </div>
      <p className="border-t border-slate-100 px-5 py-2.5 text-[10px] text-slate-500">
        Map tiles: {mapProvider.name}. Route estimates use OSRM; weather uses Open-Meteo.
      </p>
    </section>
  );
};

TripMapPanel.propTypes = {
  tripId: PropTypes.string.isRequired,
  socket: PropTypes.shape({
    on: PropTypes.func,
    off: PropTypes.func,
  }),
};

export default TripMapPanel;
