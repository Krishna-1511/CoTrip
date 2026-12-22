# Trip Planning and Integrations

This note records the Batch 2 and Batch 3 features, their provider boundaries, and the configuration and operating limits that matter when running or deploying them.

## What Was Added

| Capability | Implementation | Access and behavior |
|---|---|---|
| Interactive trip map | `client/src/components/TripMapPanel.jsx`, `client/src/utils/mapProviders.js`, `backend/app/api/routes/travel.py`, `backend/app/services/travel_service.py` | Trip members see mapped itinerary stops, a driving route when at least two stops have coordinates, and current conditions for the first mapped stop. |
| Place discovery | `client/src/components/PlacesDiscoveryPanel.jsx`, `backend/app/integrations/travel_providers.py` | Authenticated members search on submit (not keystroke autocomplete). Provider-supplied values are displayed as such; missing hours, cost, rating, phone, address, or location are marked unavailable. |
| Crew suggestions, voting, discussion | `backend/app/services/stop_suggestion_service.py`, `backend/app/repositories/stop_suggestion_repository.py`, `backend/app/api/routes/itinerary.py` | Active trip members can suggest, vote, and comment. Only authorized admins can approve or reject. Approval requires a schedule and estimated cost and creates a separate agreed itinerary item. |
| Itinerary ordering and map locations | `client/src/components/ItineraryPanel.jsx`, `backend/app/services/itinerary_service.py`, `backend/app/repositories/itinerary_repository.py` | Existing admin-only itinerary permissions remain in effect. Admins can reorder all stops; adding/editing can record longitude and latitude. |
| Live refresh | `backend/app/realtime/socket_server.py`, `client/src/pages/TripRoom.jsx` | Itinerary and suggestion updates are broadcast to members in the trip room using `itinerary_updated` and `stop_suggestions_updated`. |
| External transport links and saved details | `client/src/utils/bookingLinks.js`, `client/src/components/TransportBookingPanel.jsx`, `backend/app/api/routes/bookings.py`, `backend/app/services/booking_service.py` | HTTPS links open transport-provider websites. Tripper stores user-entered booking metadata only; it does not book, scrape, or take payment. |
| Shared media and documents | `client/src/components/TripMediaPanel.jsx`, `backend/app/api/routes/media.py`, `backend/app/services/media_service.py`, `backend/app/integrations/media_storage.py` | Local filesystem adapter is available only when configured. Membership is required for listing, uploading, and downloading; cloud/Drive OAuth is not implemented. |
| AI itinerary drafts | `client/src/components/TripPlanningAssistant.jsx`, `backend/app/integrations/agent_orchestrator.py`, `backend/app/services/ai_hook_service.py` | Ollama-first provider chain falls back to OpenAI when keyed, then deterministic local ideas; output stays unverified and is never applied to itinerary/ledger. |
| Completed-trip receipt | `client/src/components/TripReceiptPanel.jsx`, `client/src/utils/tripReceiptPdf.js`, `backend/app/api/routes/trips.py`, `backend/app/services/receipt_service.py` | Explicit admin completion records who/when; trip members can view, print, and download a PDF receipt. Exact settlement comes from the existing ledger service. |

### New API routes

- `GET /api/trips/{trip_id}/map-data` — mapped itinerary stops, route estimate, and weather.
- `GET /api/trips/{trip_id}/places?q={query}` — source-backed place search.
- `GET /api/itinerary/{trip_id}/suggestions` and `POST /api/itinerary/{trip_id}/suggestions` — list or create member suggestions.
- `POST /api/itinerary/suggestions/{suggestion_id}/vote` — toggle the member's vote.
- `POST /api/itinerary/suggestions/{suggestion_id}/comments` — add a discussion comment.
- `POST /api/itinerary/suggestions/{suggestion_id}/approve` — admin approval with explicit schedule and cost.
- `POST /api/itinerary/suggestions/{suggestion_id}/reject` — admin rejection.
- `PUT /api/itinerary/{trip_id}/reorder` — admin reorder; request must include every itinerary item exactly once.
- `GET /api/trips/{trip_id}/bookings` and `POST /api/trips/{trip_id}/bookings` — list or save transport metadata.
- `PATCH /api/trips/{trip_id}/bookings/{booking_id}` and `DELETE /api/trips/{trip_id}/bookings/{booking_id}` — owner/admin edit or remove saved metadata.
- `PUT /api/trips/{trip_id}/end` — admin-only explicit completion; stores `completedAt` and `completedBy`, locks the trip, and is safe to retry without recording another completion.
- `GET /api/trips/{trip_id}/receipt` — completed-trip receipt data, available to current trip members only; active trips return `409`.
- `GET /api/trips/{trip_id}/media` — list media metadata and storage configuration state.
- `POST /api/trips/{trip_id}/media` — multipart upload (`file`, `kind`, optional `album`).
- `GET /api/trips/{trip_id}/media/{media_id}/download` — authorized download.
- `GET /api/ai/status/{trip_id}` — membership-checked AI configuration status, with no key disclosure.
- `POST /api/ai/plan-preview` — returns an unverified, non-mutating AI day-plan draft when configured.

Every new route requires authentication and validates trip membership before returning private trip information or calling a provider. Writes also enforce trip-ended and existing admin restrictions. Provider failures are isolated from the trip dashboard; route and weather failures return an unavailable state, while place-search failures return a clear service error. No provider result can directly alter an agreed itinerary.

## Completed Trip Receipt and Explicit Completion

The existing Crew Members admin controls provide a confirmation dialog before completing a trip. The server requires both current membership and an existing trip-admin role; it does not inspect trip dates or complete trips automatically. Completion is an atomic, idempotent status change that records `completedAt` and `completedBy`. Existing `status: "ended"` records remain compatible and show completion time as unavailable if they predate this metadata.

After completion, each remaining trip member can open the receipt in the trip room. `GET /api/trips/{trip_id}/receipt` returns trip metadata, itinerary stops and scheduled times, planned budget versus actual expenses, category totals, expense descriptions/payers/dates, exact “who owes whom” balances, generation timestamp, and data-source notes. The receipt is generated on demand; no second settlement algorithm or stored receipt snapshot is introduced. The backend calls `ledger_service.get_ledger_summary`, which remains the authoritative source for expenses and person-to-person balances. Itinerary details come from the existing itinerary collection, and category totals are grouped from the ledger's persisted transactions.

The receipt page has explicit empty/unavailable values for missing information, an accessible loading/error state, a print stylesheet that prints only the receipt, and an independently downloadable PDF created client-side with jsPDF. The PDF has no third-party service call. Existing “who owes whom” information remains on the Trip Ledger dashboard as before. Because the receipt is on-demand, it reflects the authoritative ledger state when opened rather than being a frozen legal/accounting document.

## Transport Links and Booking Metadata

The UI defaults to:

- [IRCTC train search](https://www.irctc.co.in/nget/train-search) — official Indian Railways booking site.
- [redBus](https://www.redbus.in/) — established third-party bus-ticket marketplace, not an operator's own booking system.
- [Uber India rides](https://www.uber.com/in/en/ride/) — Uber's official India ride page.

These are regular HTTPS web pages; the app adds no query parameters, undocumented deep links, scraping, or booking APIs. Links are configured using public frontend variables:

```env
VITE_TRAIN_BOOKING_URL=https://www.irctc.co.in/nget/train-search
VITE_BUS_BOOKING_URL=https://www.redbus.in/
VITE_CAB_BOOKING_URL=https://www.uber.com/in/en/ride/
```

Changing the destination URLs requires a frontend rebuild. The client permits only HTTPS URLs and opens them separately. Verify a replacement link and provider terms before deployment. Booking details are in the separate MongoDB `tripbookings` collection: transport type, provider, optional reference, departure time, pickup point, cancellation deadline, trip, and creator. There is no integration to verify an external booking/reference or cancellation status.

## Shared Files, Albums, and Storage

The existing profile-picture feature stores a user-owned image data URL in MongoDB; that is not suitable for trip documents/videos and is not reused. Trip media metadata is stored in `tripmedia`, while the local adapter writes file bytes to a generated per-trip key under a configured backend filesystem path. Album names are metadata fields for grouping/filtering, not separate Drive folders.

Supported uploads:

- Photos: JPEG, PNG, WebP, GIF.
- Videos: MP4, WebM.
- Documents: PDF and supported image files.
- The default file limit is 20 MiB (`TRIP_MEDIA_MAX_FILE_BYTES=20971520`), configurable up to 100 MiB. The server checks extension, MIME and file signature and streams bytes into a temporary file before atomically moving it into storage. Unsupported types and oversize uploads return errors; original filenames are never used as storage paths.

Configure local persistent storage in `backend/.env`:

```env
TRIP_MEDIA_STORAGE_PATH=./data/trip-media
TRIP_MEDIA_MAX_FILE_BYTES=20971520
```

Relative paths resolve under `backend/`. A blank path intentionally reports media as unconfigured; the UI disables uploads and explains the setup required. The local adapter is not cloud storage: deploy with a persistent, access-controlled volume, backups, and appropriate disk monitoring. Keep the directory out of public static hosting (the repo ignores `backend/data/`). Existing deployments that lack persistent disk support must configure a cloud adapter before using media in production. Google Drive/Photos OAuth, cloud object storage, virus scanning, and thumbnail generation are not implemented; no credentials or OAuth scopes are claimed as configured.

Membership is checked before listing/upload and before download, and the media record's trip ID must also match the requested trip. Ended trips are read-only for uploads. Files are served as attachments with `nosniff`; only generated storage keys are used for file paths. The endpoint requires `python-multipart`. The request-size middleware allows the configured file limit plus bounded multipart overhead only on the upload route; the service enforces actual streamed bytes.

## AI Planning Provider

`BaseTripAgent` remains the integration boundary. The configured chain tries Ollama, then OpenAI when a backend key is present, then a deterministic local draft. Provider failures and timeouts fall through without affecting other TripRoom features. Drafts are unverified inspiration and never write to the agreed itinerary. Configure Ollama in the backend only:

```env
AI_PROVIDER=ollama
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=llama3.2:3b
```

Install Ollama and run `ollama pull llama3.2:3b` locally. No paid API key is needed. OpenAI remains an optional fallback:

```env
OPENAI_API_KEY=your_backend_only_provider_key
OPENAI_API_BASE_URL=https://api.openai.com/v1
OPENAI_MODEL=gpt-4.1-mini
```

OpenAI account/API access is required and usage is billable under the account's current model pricing and limits; no fixed price is promised here. Verify model availability, pricing, retention, and regional requirements before enabling production use. With no reachable provider or OpenAI key, plan preview returns a deterministic local draft that uses the submitted destination, dates, group size, remaining budget, preferences, and request prompt. `/api/ai/status/{trip_id}` reports the local-first planner as available.

On an explicit member request to draft, the backend sends the prompt, optional destination/dates/preferences, trip title, budget totals, and up to 50 existing stop names/scheduled times/estimated costs/visited flags. The app has no trip-date fields today; dates are supplied for that draft only. It does not send member names, expense descriptions, receipts, or ledger entries. Review the provider's current data-use policy before enabling the integration. The prompt forbids booking/payment tools and says not to assert current hours, ratings, phone numbers, availability, or verified prices. Output includes `verified: false`, is displayed as AI-generated, and produces only `info` suggestions; no service route writes generated content into the agreed itinerary.

The existing `POST /api/ai/recommendations` remains an empty stub until a separate web-search provider is chosen. It never fabricates live recommendations.

## External Providers

| Provider | Used for | Account / key | Cost and operational considerations |
|---|---|---|---|
| OpenStreetMap tile service | Leaflet map backgrounds in the browser | No API key for the current public endpoint | Public tile service is best-effort, has no SLA, requires visible attribution and appropriate caching, and must not be bulk-downloaded. For production traffic, choose an appropriate hosted or self-hosted tile provider and configure its URL and attribution. |
| OpenStreetMap Nominatim | Place search from the backend | No API key for the public endpoint; a descriptive identifying `NOMINATIM_USER_AGENT` is required | Public usage is limited to at most one request per second per application, disallows client-side autocomplete, and is not intended for heavy/commercial production usage. The implementation searches only on form submit, applies a process-local 1 request/second throttle, and caches searches for 5 minutes. With multiple backend instances, this throttle is not shared; use a shared limiter or a contracted/self-hosted provider before scaling. |
| OSRM public demo server | Driving route geometry, distance, and duration | No API key for the public demo | Public demo availability and quality are not guaranteed. Do not treat it as a production SLA; replace/configure a hosted or self-hosted routing service for production traffic. |
| Open-Meteo | Current weather at the first mapped itinerary stop | No API key for its open-access endpoint | Free/open-access use is subject to rate limits and is intended for non-commercial use; commercial use requires the appropriate paid licence/endpoint. Public service availability is not guaranteed. |

Provider values are estimates or third-party observations, not verified guarantees. Place `checkedAt`, route `checkedAt`, and weather `checkedAt` timestamps describe when the server fetched the provider response; place searches served from the 5-minute cache retain the original fetch timestamp. No rating, cost, opening hour, or contact number is fabricated. Nominatim often does not contain every detail; the UI labels absent data as unavailable.

### Provider documentation

- [OpenStreetMap tile usage policy](https://operations.osmfoundation.org/policies/tiles/)
- [Nominatim usage policy](https://operations.osmfoundation.org/policies/nominatim/)
- [OSRM HTTP API](https://project-osrm.org/docs/v5.24.0/api/)
- [Open-Meteo pricing](https://open-meteo.com/en/pricing) and [terms](https://open-meteo.com/en/terms)

## Configuration and Local Setup

Backend configuration is read from `backend/.env` (copy `backend/.env.example`):

```env
NOMINATIM_BASE_URL=https://nominatim.openstreetmap.org
NOMINATIM_USER_AGENT=Tripper/1.0 (contact: replace-with-your-project-contact)
OSRM_BASE_URL=https://router.project-osrm.org
OPEN_METEO_BASE_URL=https://api.open-meteo.com/v1/forecast
```

`NOMINATIM_USER_AGENT` must identify the application and provide a contact path for public-service operations; replace the example value before deployment. These settings are service URLs and identification metadata, not credentials. The current public adapters do not need API keys. If a replacement provider requires a key, keep it in backend-only environment configuration and extend the adapter; never put the secret in a `VITE_*` variable.

The browser map settings are in `client/.env` (copy `client/.env.example`):

```env
VITE_MAP_TILE_URL=https://tile.openstreetmap.org/{z}/{x}/{y}.png
VITE_MAP_PROVIDER_NAME=OpenStreetMap
VITE_MAP_ATTRIBUTION=&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>
```

`VITE_MAP_PROVIDER_NAME`, `VITE_MAP_TILE_URL`, and `VITE_MAP_ATTRIBUTION` are public and embedded in the frontend build. If the tile source changes, use that provider's required name and attribution. The backend API origin and CORS policy still use `VITE_API_URL` and `CLIENT_URL` as documented in the root README.

## Deployment Readiness

The existing deployment configuration is `client/vercel.json`: it retains the React SPA fallback and adds `nosniff`, referrer, frame, and camera/geolocation permission headers. This config only deploys the static frontend; no backend host is selected or configured here.

Production backend startup requires:

- `APP_ENV=production`.
- `JWT_SECRET` with at least 32 characters.
- `MONGO_URI` pointing to a non-local MongoDB deployment.
- `CLIENT_URL` with one or more comma-separated HTTPS frontend origins (hostnames only). Localhost CORS origins are disabled in production.

The Vercel project's frontend build variables are `VITE_API_URL` (the deployed backend's `/api` origin) and, if Google sign-in is enabled, `VITE_GOOGLE_CLIENT_ID`. Set matching backend `GOOGLE_CLIENT_ID` and exact HTTPS `CLIENT_URL` origins as required. Never add backend secrets to Vercel `VITE_*` variables. The required AI and media settings remain optional: without `OPENAI_API_KEY`, AI plans are unavailable; without `TRIP_MEDIA_STORAGE_PATH`, uploads/downloads are unavailable.

Build the client with `npm ci && npm run build`. Start the API/Socket.IO ASGI app with `uvicorn app.main:asgi_app --host 0.0.0.0 --port ${PORT:-5000}` (run from `backend/`). Supply `PORT` through the selected backend runtime. The backend needs a reachable MongoDB instance and, for shared media, a persistent private volume mounted at the configured path. Configure network access for the frontend origin, the backend, and MongoDB. Deployment and external account creation have not been performed.

No separate MongoDB migration is required: startup ensures indexes, and completion fields (`completedAt`, `completedBy`) are additive. Existing trips with `status: "ended"` remain readable. Back up MongoDB and any media volume before production updates; startup index creation does not replace a backup/restore plan.

## Data and Migration Notes

- Suggestions are stored in the MongoDB `stopsuggestions` collection with a compound index on `tripId` and descending `createdAt`; indexes are created by the existing startup index setup.
- Itinerary ordering uses an optional integer `position`. Existing itinerary documents are not rewritten; documents without `position` continue to sort by their existing `scheduled_time`. Coordinates are stored as GeoJSON `location` points in `[longitude, latitude]` order. Existing `[0, 0]` values are treated as unknown by the map.
- No destructive migration is required. New fields are additive and existing expenses, hash-chain ledger, QR payment, receipt scanning, and settlement data are not changed by these features.
- MongoDB access is scoped through the trip ID and membership checks. Suggestion comments and votes remain nested under the trip-scoped suggestion document.

## Tests and Verification

Focused coverage is in `backend/tests/test_travel_features.py`, `backend/tests/test_phase7_ai_hooks.py`, `backend/tests/test_auth_validation.py`, and the MongoDB-backed API flow in `backend/tests/test_phase6_e2e.py`. The E2E test covers cross-trip booking/media/AI/receipt access denial, upload type and size validation, saved booking metadata, media download authorization, explicit/admin-only completion, receipt calculations sourced from the ledger, idempotent completion, AI-unconfigured behavior, and the pre-existing hash-chain ledger and UPI settlement behavior. Frontend PDF generation has a file-signature test. AI provider HTTP responses are mocked; a live OpenAI key/provider is not required for tests.

Run from the repository root:

```powershell
cd backend
.\.venv\Scripts\pytest -v
cd ..\client
npm test
npm run lint
npm run build
```

The end-to-end backend test needs a reachable MongoDB instance. API keys are not needed for its provider calls because those are stubbed in the test.

Batch 3 baseline: backend **46 passed**; frontend **6 passed**; ESLint passed; Vite production build succeeded. The OpenAI HTTP client was mocked; no live provider credentials or real external bookings were used.

Latest Batch 4 revalidation: backend **48 passed**; frontend **8 passed**; ESLint, Python `compileall`, and the Vite production build passed. Both `npm audit` and `npm audit --omit=dev` reported **0 vulnerabilities**. The AppMod CVE rescan found no known CVEs in the seven previously affected package versions after lockfile updates: axios 1.22.0, react-router/react-router-dom 7.18.8, follow-redirects 1.16.3, form-data 4.0.7, socket.io-parser 4.2.8, and ws 8.23.4. Pytest emitted a `pytest-asyncio` fixture-loop-scope deprecation warning. Vite warned that the 881.76 kB main JavaScript chunk exceeds its 500 kB advisory threshold; this did not fail the build. No live provider credentials or production deployment were used.

## Limitations and Follow-up

- Public OSM, OSRM demo, and Open-Meteo endpoints are suitable for development/evaluation only within their terms and operating limits; production volume may require hosted or self-managed alternatives.
- Nominatim's rate limiting and cache are process-local. Multiple app workers do not share either state.
- Route results are driving estimates, not live traffic, transit, or guaranteed travel times. Weather is current conditions, not a date-specific forecast.
- Place search relies on OpenStreetMap coverage; ratings, price ranges, opening hours, and phone numbers will often be unavailable.
- Map display requires valid itinerary coordinates. Members can suggest geocoded results; adding a suggestion to the agreed itinerary remains an admin-confirmed action.
