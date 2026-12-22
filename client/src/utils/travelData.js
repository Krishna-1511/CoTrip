export const toLatLng = (coordinates) => {
  if (
    !Array.isArray(coordinates) ||
    coordinates.length !== 2 ||
    !coordinates.every((value) => typeof value === "number" && Number.isFinite(value))
  ) {
    return null;
  }

  const [longitude, latitude] = coordinates;
  if (
    longitude < -180 ||
    longitude > 180 ||
    latitude < -90 ||
    latitude > 90 ||
    (longitude === 0 && latitude === 0)
  ) {
    return null;
  }
  return [latitude, longitude];
};

export const routeToLatLngs = (geometry) =>
  Array.isArray(geometry) ? geometry.map(toLatLng).filter(Boolean) : [];

export const formatDistance = (meters) => {
  if (!Number.isFinite(meters) || meters < 0) return null;
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
};

export const formatDuration = (seconds) => {
  if (!Number.isFinite(seconds) || seconds < 0) return null;
  const totalMinutes = Math.round(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes} min`;
  return minutes ? `${hours} hr ${minutes} min` : `${hours} hr`;
};

export const moveItem = (items, index, offset) => {
  const destination = index + offset;
  if (
    !Array.isArray(items) ||
    index < 0 ||
    destination < 0 ||
    index >= items.length ||
    destination >= items.length
  ) {
    return items;
  }
  const reordered = [...items];
  [reordered[index], reordered[destination]] = [reordered[destination], reordered[index]];
  return reordered;
};
