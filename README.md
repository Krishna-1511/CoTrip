# Tripper

**A responsive group-travel planning website for shared itineraries, trip costs, and crew coordination.**

Tripper brings trip planning, maps, member collaboration, travel links, shared files, real-time updates, and expense settlement into one browser-based workspace. The active application is a React frontend with a FastAPI API and Socket.IO service backed by MongoDB.

> **Interview summary:** Tripper combines a role-aware trip lifecycle with an auditable expense ledger. The receipt is generated from existing trip, itinerary, and ledger data; it deliberately reuses the ledger's settlement calculation rather than introducing a second financial algorithm.

## Contents

- [Product and workflows](#product-and-workflows)
- [Feature inventory](#feature-inventory)
- [Architecture](#architecture)
- [Important API routes](#important-api-routes)
- [Code map](#code-map)
- [Providers and integration status](#providers-and-integration-status)
- [Local development](#local-development)
- [Production deployment checklist](#production-deployment-checklist)
- [Security, data, and limitations](#security-data-and-limitations)
- [Interview preparation](#interview-preparation)
- [Tests and validation](#tests-and-validation)

## Product and workflows

### Typical trip flow

1. A user registers or signs in with a normalized email address.
2. A trip admin creates a trip with a name, description, and planned budget. Friends join with the trip's six-character code.
3. Members browse the itinerary map, search places, suggest stops, discuss/vote, and follow live updates. An authorized admin confirms suggestions before they become agreed itinerary stops.
4. Members use external train, bus, and cab websites and can record booking details in Tripper. Tripper does not book tickets or collect booking payments.
5. Members record expenses or use the existing QR/UPI receipt flow. Persisted expenses are hash-chained and the existing ledger service calculates balances; the dashboard keeps its “who owes whom” view visible.
6. When the trip is actually finished, an admin explicitly confirms **Complete Trip**. This locks the trip under existing rules; it is never completed automatically from a date.
7. Current trip members can view, print, or download a PDF receipt containing available trip, itinerary, budget, expense, category, and settlement data.

### Receipt behavior

- The receipt endpoint is member-only and returns data only after explicit trip completion.
- The planned-versus-actual figures, expense records, and exact settlement edges come from the existing ledger service. The receipt service only groups recorded expenses by their saved category; it does not calculate balances.
- The PDF is generated in the browser with jsPDF. Print uses the browser's print dialog and a print stylesheet that hides the rest of the application.
- Receipt data is generated on demand, not saved as a separate immutable accounting document. Trips completed before completion metadata was added can show an unavailable completion time.

## Feature inventory

| Area | Core behavior preserved | Added/updated in this project |
|---|---|---|
| Accounts | Email/password authentication and optional Google sign-in | Email syntax validation and normalization on client/server; new registrations enforce password strength while existing passwords remain valid |
| Trips | Create/join trip, member roles, budget controls, lifecycle lock | Explicit admin completion records `completedAt` and `completedBy`; completion is idempotent and not date-triggered |
| Collaboration | Crew chat, live activity, Socket.IO refresh events | Member stop suggestions, comments/voting, admin confirmation/reordering, and route/map state |
| Itinerary | Existing stops, schedule, visited/skipped state, budget optimizer | Interactive map, place discovery, coordinates, route estimates, weather, and collaborative suggestions |
| Expenses | Manual expenses, UPI/QR flow, OCR receipt assistance, hash-chained ledger, budget alerts | Responsive ledger presentation; completed-trip receipt uses the same ledger source |
| Settlement | Existing “who owes whom” and simplified transfers | Receipt includes the exact existing person-to-person settlement amounts; it does not replace the live dashboard summary |
| Transport | — | Configurable HTTPS links to train, bus, and cab provider sites; user-entered booking metadata only |
| Shared files | Profile-picture storage | Trip photo/video/document uploads with member checks, content validation, and an optional local persistent-volume adapter |
| AI | Non-mutating plan preview | Ollama-first drafts with OpenAI fallback and deterministic local drafts; clearly unverified and never auto-applied |
| Deployment/docs | Vercel SPA routing and backend environment configuration | Production secret/database/origin checks, Vercel security headers, deployment guide, provider limitations, and interview notes |

## Architecture

```text
Browser: React 19 + Vite + Tailwind
  Pages: Login / Register / Dashboard / TripRoom
  API client: Axios + JWT bearer token
  Live updates: Socket.IO client
  Maps: Leaflet / React-Leaflet
            |
            | HTTPS REST (/api/*) + Socket.IO (/socket.io/*)
            v
Backend: FastAPI + python-socketio ASGI application
  API routes -> Pydantic schemas -> services -> repositories
  Integrations: map/weather providers, Ollama/OpenAI/local AI drafts, local media storage
            |
            v
MongoDB: users, trips, itineraryitems, expenses, activities,
         stopsuggestions, tripbookings, tripmedia

Private persistent filesystem volume (optional): trip-media bytes
```

### Runtime entry points

- `client/` is the React/Vite website. Vite builds static frontend assets.
- `backend/app/main.py` creates the FastAPI application and combines it with Socket.IO as `asgi_app`. Run this combined ASGI application so API and live events share the same origin.
- `server/` is the original Node.js/Express implementation kept as a reference. It is not the active backend described by this guide.
- MongoDB indexes are ensured by `backend/app/core/database.py` during backend startup.

### Key flows

**HTTP request:** React component -> `client/src/api/axios.js` -> authenticated FastAPI route -> service authorization/business logic -> repository -> MongoDB.

**Live trip update:** a client authenticates its Socket.IO connection with its JWT and joins a trip room. The backend checks membership before room access and emits events such as `budget_updated`, `itinerary_updated`, and `trip_ended`.

**Expense and settlement:** expense routes call `ledger_service.record_expense`; the expense is persisted with the previous and current hash, then the existing `splitwise_service.calculate_balances` computes simplified and exact balances. The receipt calls `ledger_service.get_ledger_summary` and formats the returned settlement; it does not call a new balance algorithm.

**Completion and receipt:** admin UI -> confirmation dialog -> `PUT /api/trips/{trip_id}/end` -> atomic status update + completion metadata -> member-only `GET /api/trips/{trip_id}/receipt` -> on-screen summary / print / client-generated PDF.

## Important API routes

All private trip routes require a bearer token. Trip-specific routes enforce membership; role-limited changes additionally enforce existing admin permissions.

| Method and path | Purpose |
|---|---|
| `POST /api/auth/register`, `POST /api/auth/login` | Register or authenticate |
| `POST /api/trips/create`, `GET /api/trips/my`, `GET /api/trips/{trip_id}` | Create and retrieve trips |
| `PUT /api/trips/{trip_id}/end` | Explicit admin-only trip completion |
| `GET /api/trips/{trip_id}/receipt` | Member-only completed-trip receipt data |
| `GET /api/ledger/{trip_id}` | Existing ledger totals, transactions, and balances |
| `POST /api/expenses` | Record an expense into the existing ledger |
| `POST /api/payments/record-upi` | Record the existing UPI payment details |
| `GET /api/trips/{trip_id}/map-data`, `GET /api/trips/{trip_id}/places?q=...` | Map, place, route, and weather data |
| `GET|POST /api/itinerary/{trip_id}/suggestions` | List or suggest collaborative stops |
| `POST /api/itinerary/suggestions/{suggestion_id}/vote`, `/comments`, `/approve`, `/reject` | Vote/discuss; admin approval/rejection |
| `PUT /api/itinerary/{trip_id}/reorder` | Admin-only itinerary reorder |
| `GET|POST /api/trips/{trip_id}/bookings` | Read or store user-entered transport booking metadata |
| `GET|POST /api/trips/{trip_id}/media`, `GET /api/trips/{trip_id}/media/{media_id}/download` | Member-only shared media operations |
| `GET /api/ai/status/{trip_id}`, `POST /api/ai/plan-preview` | AI configuration status and non-mutating plan drafts |

The Socket.IO server shares the backend process. Its event names and room authorization are implemented in `backend/app/realtime/socket_server.py`.

## Code map

| Concern | Main files |
|---|---|
| Frontend routes and app shell | `client/src/App.jsx`, `client/src/pages/` |
| Dashboard and trip workspace | `client/src/pages/Dashboard.jsx`, `client/src/pages/TripRoom.jsx` |
| Expense ledger and existing settlement view | `client/src/components/LedgerPanel.jsx` |
| Completion confirmation and member roles | `client/src/components/MembersPanel.jsx`, `client/src/components/ConfirmModal.jsx` |
| Receipt UI, print layout, and PDF generator | `client/src/components/TripReceiptPanel.jsx`, `client/src/utils/tripReceiptPdf.js`, `client/src/index.css` |
| Trip and receipt routes | `backend/app/api/routes/trips.py` |
| Completion lifecycle | `backend/app/services/trip_service.py`, `backend/app/repositories/trip_repository.py` |
| Receipt assembly | `backend/app/services/receipt_service.py` |
| Authoritative balances/expenses | `backend/app/services/ledger_service.py`, `backend/app/services/splitwise_service.py` |
| Map and place providers | `backend/app/integrations/travel_providers.py`, `backend/app/services/travel_service.py`, `client/src/components/TripMapPanel.jsx` |
| External transport links and metadata | `client/src/utils/bookingLinks.js`, `client/src/components/TransportBookingPanel.jsx`, `backend/app/services/booking_service.py` |
| Shared media storage | `backend/app/integrations/media_storage.py`, `backend/app/services/media_service.py`, `client/src/components/TripMediaPanel.jsx` |
| AI boundary and provider | `backend/app/integrations/agent_orchestrator.py`, `backend/app/services/ai_hook_service.py`, `client/src/components/TripPlanningAssistant.jsx` |
| Settings, CORS, and database indexes | `backend/app/core/config.py`, `backend/app/core/database.py`, `backend/app/main.py` |
| Focused guides and integration setup | `docs/FEATURES_AND_INTEGRATIONS.md` |

## Providers and integration status

| Provider/service | Used for | Status, credentials, cost/limits |
|---|---|---|
| OpenStreetMap tiles | Map backgrounds | Public tile endpoint; no key. Requires attribution and policy-compliant use. Production traffic may need a contracted or self-hosted tile source. |
| OpenStreetMap Nominatim | Place search and autocomplete hints | Public endpoint; no API key. Requires an identifying User-Agent and strict usage limits. Browser hints are debounced and backend results cached; the in-process limit is not shared across multiple backend workers. |
| OSRM public demo | Driving route geometry/distance/time estimates | No key; best-effort demo service, not an SLA or live-traffic estimate. |
| Open-Meteo | Current conditions at a mapped stop | No key for current open-access endpoint; public-use terms/rate limits apply. Not a date-specific forecast. |
| IRCTC, redBus, Uber | External transport websites | Ordinary configurable HTTPS links. No booking APIs, scraping, affiliate account, in-app payment, or booking verification. |
| Ollama | AI itinerary drafts | First provider by default; runs locally with no paid API key. Configure backend-only `OLLAMA_BASE_URL` and `OLLAMA_MODEL`. A timeout/unavailable provider falls through to OpenAI when configured, then a deterministic local draft. |
| OpenAI Chat Completions | Secondary AI itinerary drafts | Kept as fallback; requires backend-only `OPENAI_API_KEY` and account/billing access. Never sent to the browser. |
| Local filesystem | Optional trip media bytes | No vendor account. Requires `TRIP_MEDIA_STORAGE_PATH` and a private persistent, backed-up volume in production. Google Drive/Photos OAuth and cloud object storage are not implemented. |
| jsPDF | Browser-generated receipt PDF | Local JavaScript library; no API key or external request. Print-to-PDF uses the browser's print dialog. |
| MongoDB | Application data | A reachable MongoDB instance is required. Production must not use the development localhost URI. |
| Google OAuth | Optional account sign-in | Requires a Google OAuth client ID configured for the frontend and backend. This is separate from Drive/Photos access. |

Provider setup, endpoints, known limits/costs, and honest unavailable states are detailed in [`docs/FEATURES_AND_INTEGRATIONS.md`](./docs/FEATURES_AND_INTEGRATIONS.md).

## Local development

### Prerequisites

- Python 3.11 or later
- Node.js 20 or later and npm
- MongoDB running locally or a MongoDB Atlas URI

### Backend

```powershell
cd backend
Copy-Item .env.example .env
# Edit .env: set JWT_SECRET and MONGO_URI for your local environment.
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:asgi_app --reload --host 127.0.0.1 --port 5000
```

`backend/.env.example` contains placeholders only. `CLIENT_URL` should include the local frontend origin during development, e.g. `http://localhost:5173`. AI uses the local-first chain `ollama` → `openai` → `local_draft`. To use Ollama, install/start Ollama, pull `llama3.2:3b` (`ollama pull llama3.2:3b`), then keep `AI_PROVIDER=ollama`, `OLLAMA_BASE_URL=http://127.0.0.1:11434`, and `OLLAMA_MODEL=llama3.2:3b` in the backend environment. If Ollama is unavailable, Tripper falls back without requiring an OpenAI key. AI drafts are unverified inspiration and never write to the agreed itinerary.

### Frontend

```powershell
cd client
Copy-Item .env.example .env
npm ci
npm run dev
```

Open `http://localhost:5173`. `VITE_API_URL` must point to the backend `/api` base URL. `VITE_*` values are public build-time settings; never put private keys in them.

### Useful commands

```powershell
# Backend
cd backend
.\.venv\Scripts\python.exe -m pytest -q

# Frontend
cd client
npm test
npm run lint
npm run build
```

The MongoDB-backed end-to-end test needs a reachable MongoDB instance. OpenAI calls are mocked in tests; no API key is required.

## Production deployment checklist

### Existing frontend deployment configuration

`client/vercel.json` keeps the Vite single-page-app rewrite and sets basic security headers. This repository config covers the **frontend only**. No backend host has been selected, no external account was created, and no deployment was performed.

In the frontend hosting project's environment settings, configure:

- `VITE_API_URL=https://<your-backend-origin>/api`
- `VITE_GOOGLE_CLIENT_ID=<public OAuth client ID>` only if Google sign-in is enabled
- `VITE_MAP_TILE_URL`, `VITE_MAP_PROVIDER_NAME`, and matching `VITE_MAP_ATTRIBUTION` if changing the default map tiles
- `VITE_TRAIN_BOOKING_URL`, `VITE_BUS_BOOKING_URL`, and `VITE_CAB_BOOKING_URL` only when changing the HTTPS links

Rebuild the frontend after changing any `VITE_*` variable.

### Backend environment and infrastructure

Production startup requires:

```env
APP_ENV=production
PORT=5000
MONGO_URI=<non-local MongoDB URI>
JWT_SECRET=<unique random secret, at least 32 characters>
CLIENT_URL=https://<frontend-origin>
```

`CLIENT_URL` may contain comma-separated HTTPS origins. Production CORS excludes localhost. Configure exact frontend origins, HTTPS, backend network access, and MongoDB network allowlists. `MONGO_URI` may contain credentials; store it only in the backend host's secret manager.

Optional settings:

| Variable | Needed when | Notes |
|---|---|---|
| `GOOGLE_CLIENT_ID` | Google sign-in enabled | Match the frontend OAuth client and authorized origins |
| `OPENAI_API_KEY` | AI drafts enabled | Backend secret; provider billing/terms apply |
| `OPENAI_API_BASE_URL`, `OPENAI_MODEL` | AI provider/model override | Backend configuration, not a browser key |
| `TRIP_MEDIA_STORAGE_PATH` | Trip file uploads enabled | Mount a persistent private volume at this path |
| `TRIP_MEDIA_MAX_FILE_BYTES` | Upload limit override | Defaults to 20 MiB; maximum 100 MiB |
| `NOMINATIM_BASE_URL`, `NOMINATIM_USER_AGENT`, `OSRM_BASE_URL`, `OPEN_METEO_BASE_URL` | Map/provider configuration | Public-provider usage policies still apply |

### Build/start and database notes

- Frontend build: `cd client && npm ci && npm run build`; publish `client/dist` using the existing frontend hosting setup.
- Backend start: from `backend/`, run `uvicorn app.main:asgi_app --host 0.0.0.0 --port ${PORT:-5000}`. Keep the ASGI process, REST API, and Socket.IO available at the same backend origin.
- Required data service: production MongoDB with backups and access restrictions. Startup creates/ensures indexes in `backend/app/core/database.py`.
- Migration: Batch 4 adds `completedAt` and `completedBy` when an admin completes a trip. These are additive fields; no destructive migration or backfill is required. Older `status: "ended"` trips remain readable, with the old completion time unavailable.
- Media: mount and back up a private persistent volume before enabling uploads. If the chosen backend host has no persistent filesystem, implement/configure a cloud storage adapter before turning media on; do not point media at a public static folder.
- No production environment, database, OAuth account, map account, or AI account has been created or tested here.

## Security, data, and limitations

- Production settings fail fast for a short/missing `JWT_SECRET`, local MongoDB URI, or missing/non-HTTPS `CLIENT_URL`.
- Passwords are hashed; auth and private APIs use bearer JWTs. Email syntax validation does not prove mailbox ownership.
- Trip APIs check membership; completion requires a current admin who is also a member. Ended trips use the existing lock behavior. The frontend role check only controls presentation—the backend remains authoritative.
- Media checks membership, file signature/type/size, uses generated storage keys, and serves files with `nosniff`. Local filesystem storage is not a cloud backup.
- AI output is explicitly unverified. It has no browsing or booking tool and does not mutate itinerary or ledger. Only selected trip context is sent when an authorized member submits a plan request; review provider policies before enabling.
- The hash chain is **tamper-evident**, not a blockchain and not proof that privileged database operators cannot rewrite data.
- Tripper records UPI/payment information but is not a payment processor. Transport links do not confirm a booking.
- Public map, place, routing, and weather services have availability and commercial-use limits. Map routes are estimates; weather is current conditions.
- The receipt is informational, generated on demand from the existing ledger and itinerary. It is not a regulated invoice, externally verified booking report, or frozen accounting export.
- Default jsPDF fonts may not render all non-Latin scripts. The browser print flow may offer better local-font support.

## Interview preparation

**Why FastAPI plus a React SPA?**  
The frontend owns responsive interaction and browser rendering. FastAPI provides typed request validation, dependency-based auth, and an API layer that shares one ASGI process with Socket.IO.

**How is trip access enforced?**  
Routes pass the authenticated user ID into a service. Services check membership before reading trip-scoped records; role-sensitive changes also check the existing admin IDs. UI checks are convenience only.

**How are settlements computed?**  
The ledger service reads persisted expenses and calls `splitwise_service.calculate_balances`, which provides simplified and exact person-to-person edges. The receipt calls the same ledger summary and formats those edges without recalculating them.

**What does the expense hash chain guarantee?**  
Each expense includes the previous hash and a SHA-256 hash of the previous hash, amount, description, and timestamp. This helps detect edits in the chain; it does not make the database immutable or protect against an operator rewriting the entire chain.

**How does the app avoid changing agreed plans with AI?**  
The AI adapter returns validated draft schemas and informational actions only. No AI route writes to itinerary, books travel, or sends payments.

**How does shared media work today?**  
MongoDB stores metadata while an optional local filesystem adapter stores bytes. Membership, signature/type, size, and generated storage keys are checked. Production requires persistent private storage; Drive OAuth is not implemented.

**What happens when an admin completes a trip twice?**  
The repository atomically transitions a non-ended trip and writes completion metadata. A repeat request returns the already-ended trip without overwriting the timestamp or logging a second completion event.

**How is the PDF generated?**  
An authorized member loads receipt data from the backend, then jsPDF creates the file in the browser. Printing uses a dedicated print stylesheet. Neither method introduces a PDF service or a second financial data source.

**What remains before production?**  
Choose/configure a backend host and persistent media storage, supply production MongoDB/JWT/origin settings, verify external provider policies and limits, decide whether optional AI/Google OAuth is appropriate, and run production-like deployment checks.

## Tests and validation

Run all backend and frontend checks with the commands in [Local development](#local-development). The batch-specific API test covers explicit completion, admin/member permissions, completed receipt fields, idempotency, exact settlement preservation, and existing ledger/UPI behavior. Frontend tests validate PDF output signature and invalid input handling.

**Latest Batch 4 validation:** backend **48 passed**; frontend **8 passed**; ESLint, Python
`compileall`, and the Vite production build passed. `npm audit` and `npm audit --omit=dev`
reported **0 vulnerabilities**; the AppMod advisory rescan found no known CVEs in the seven
previously affected direct/transitive packages after updating their lockfile-resolved versions.
No live provider credentials or deployment environment were used. Pytest reports an
`pytest-asyncio` fixture-loop-scope deprecation warning. Vite warns that the main JavaScript
chunk is 881.76 kB (over its 500 kB advisory threshold); the PDF and map features are separate
chunks. These are warnings, not failures.

For detailed feature ownership, API routes, provider setup, known costs/limits, storage notes, and test coverage, see [`docs/FEATURES_AND_INTEGRATIONS.md`](./docs/FEATURES_AND_INTEGRATIONS.md).
