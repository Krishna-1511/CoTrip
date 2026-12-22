const DEFAULT_TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const DEFAULT_PROVIDER_NAME = "OpenStreetMap";
const DEFAULT_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>';

export const createMapProvider = ({
  name = DEFAULT_PROVIDER_NAME,
  tileUrl = DEFAULT_TILE_URL,
  attribution = DEFAULT_ATTRIBUTION,
} = {}) => ({
  id: "configured-tile-provider",
  name,
  tileUrl,
  attribution,
});

const viteEnvironment = import.meta.env || {};

export const mapProvider = createMapProvider({
  name: viteEnvironment.VITE_MAP_PROVIDER_NAME || DEFAULT_PROVIDER_NAME,
  tileUrl: viteEnvironment.VITE_MAP_TILE_URL || DEFAULT_TILE_URL,
  attribution: viteEnvironment.VITE_MAP_ATTRIBUTION || DEFAULT_ATTRIBUTION,
});
