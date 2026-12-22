import assert from "node:assert/strict";
import test from "node:test";

import { createMapProvider } from "./mapProviders.js";
import {
  formatDistance,
  formatDuration,
  moveItem,
  routeToLatLngs,
  toLatLng,
} from "./travelData.js";

test("map providers accept a configured tile URL and attribution", () => {
  const provider = createMapProvider({
    name: "Configured map provider",
    tileUrl: "https://tiles.example/{z}/{x}/{y}.png",
    attribution: "Map attribution",
  });

  assert.equal(provider.name, "Configured map provider");
  assert.equal(provider.tileUrl, "https://tiles.example/{z}/{x}/{y}.png");
  assert.equal(provider.attribution, "Map attribution");
});

test("map coordinates convert from GeoJSON order and ignore invalid legacy locations", () => {
  assert.deepEqual(toLatLng([77.2, 28.6]), [28.6, 77.2]);
  assert.equal(toLatLng([0, 0]), null);
  assert.equal(toLatLng([181, 0]), null);
  assert.equal(toLatLng(undefined), null);
  assert.deepEqual(routeToLatLngs([[77.2, 28.6], [0, 0]]), [[28.6, 77.2]]);
});

test("route distance and duration are formatted without fabricated values", () => {
  assert.equal(formatDistance(780), "780 m");
  assert.equal(formatDistance(1250), "1.3 km");
  assert.equal(formatDistance(Number.NaN), null);
  assert.equal(formatDuration(3600), "1 hr");
  assert.equal(formatDuration(3660), "1 hr 1 min");
  assert.equal(formatDuration(-1), null);
});

test("itinerary movement keeps order stable at list boundaries", () => {
  const items = [{ _id: "a" }, { _id: "b" }, { _id: "c" }];

  assert.deepEqual(moveItem(items, 1, -1).map((item) => item._id), ["b", "a", "c"]);
  assert.deepEqual(moveItem(items, 0, -1), items);
  assert.deepEqual(moveItem(items, 2, 1), items);
});
