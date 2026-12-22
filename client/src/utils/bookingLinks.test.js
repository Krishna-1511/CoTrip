import assert from "node:assert/strict";
import test from "node:test";

import { createBookingLinks } from "./bookingLinks.js";

test("booking links use known HTTPS provider pages by default", () => {
  const links = createBookingLinks();

  assert.deepEqual(
    links.map(({ type, url }) => [type, new URL(url).protocol]),
    [
      ["train", "https:"],
      ["bus", "https:"],
      ["cab", "https:"],
    ]
  );
});

test("booking links accept HTTPS configuration and reject unsafe protocols", () => {
  const links = createBookingLinks({
    VITE_TRAIN_BOOKING_URL: "https://tickets.example/search",
    VITE_BUS_BOOKING_URL: "javascript:alert(1)",
  });

  assert.equal(links[0].url, "https://tickets.example/search");
  assert.equal(links[1].url, null);
  assert.match(links[1].error, /HTTPS/);
});
