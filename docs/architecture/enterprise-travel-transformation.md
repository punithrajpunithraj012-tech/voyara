# MYRAVO Travel — Enterprise Transformation Architecture

Status: Proposed target architecture, based on a read-only audit of the `main` branch.
Product scope: Travel planning and collaboration. This document does not expand MYRAVO into a general life/event planner.

## 1. Product boundary

MYRAVO is a travel-planning and trip-collaboration product. Its core journey is:

1. Discover a destination and useful places.
2. Create a trip with dates, travellers, preferences and budget.
3. Build and refine a day-by-day itinerary.
4. Invite travel companions and assign roles.
5. Coordinate itinerary changes and trip discussions.
6. Track trip expenses and settle shared costs.
7. Keep maps, weather, packing and safety information together.
8. Export or share a reliable trip plan.

The product must distinguish verified provider data, user-entered data, estimates and AI-generated suggestions. AI must never silently overwrite user-confirmed trip data.

## 2. Current repository baseline (audited)

Repository: `punithrajpunithraj012-tech/voyara`, default branch `main`.

- Frontend: React 18, Vite, React Router, Tailwind CSS, Leaflet.
- Backend: Node.js 22, Express, PostgreSQL via `pg`.
- Authentication: bcrypt password hashes and seven-day JWTs, currently stored by the browser in localStorage.
- Existing domains: users, trips, expenses, packing items, reminders, groups, group membership and timetable events.
- External providers: OpenStreetMap Nominatim/Overpass, OSRM, Open-Meteo, optional Groq AI, optional Brevo email.
- Existing UI already includes dashboard, itinerary planner, maps, destination discovery, weather, safety, budget, group travel, saved trips, packing and profile screens.
- PostgreSQL schema is created by application startup in `backend/src/db.js`; there is no migration framework visible in the audited files.
- Frontend and backend are separate deployables. Frontend API base defaults to `/api` and can be configured using `VITE_API_URL`.

### Findings to address before calling this enterprise-ready

1. **Group authorization and data integrity:** any group member can submit a replacement for the whole JSON `groups_.data` document. That payload includes member names, votes, expenses and itinerary. There are no distinct owner/editor/viewer permissions in the current group API. The UI also lets a member add arbitrary member names that are not authenticated accounts.
2. **Invite-code strength and abuse controls:** group codes are six hexadecimal characters and the join endpoint has no dedicated attempt throttling, expiry or revocation flow.
3. **Expense-to-trip ownership:** creating an expense checks that the expense belongs to the signed-in user, but does not verify that the supplied `tripId` belongs to that same user.
4. **Denormalized group state:** members are represented both in `group_members` and inside JSON. Votes, expenses and shared itineraries are also stored as one JSON document. Concurrent updates can overwrite one another.
5. **Input and response contracts:** trip itinerary accepts `z.any()`; group updates replace the entire data object. More explicit schemas, size limits and response DTOs are needed.
6. **Session controls:** JWTs are stored in localStorage, last seven days and have no server-side revocation/session inventory. Move toward secure, HttpOnly, SameSite cookies with CSRF protection, or a carefully designed short-lived access-token plus rotating refresh-token model.
7. **API protection:** login and AI endpoints have rate limits, but sensitive group join and password-reset completion flows need specific abuse controls. Rate limiting should be consistently applied and backed by a shared store if multiple API instances are used.
8. **Database lifecycle:** schema creation is embedded in startup code. Introduce ordered, versioned migrations, constraints, indexes and a tested backup/restore process.
9. **Travel-data accuracy:** itinerary generation uses public community map data, fixed three-stops-per-day logic and straight-line distance approximations. Estimates are hard-coded planning heuristics, not live prices. These limits are partly disclosed, but the product should show provenance and confidence in the UI and use actual route-provider estimates where available.
10. **Operational polish:** add automated tests, structured logs, request IDs, readiness checks, error monitoring and deployment checks. Some user-facing strings still refer to Voyara.
11. **Dependency hygiene:** `better-sqlite3` appears in the backend dependencies while the audited database implementation uses PostgreSQL. Confirm whether it is unused and remove it only after checking all imports.
12. **Data consistency:** money should be stored as integer minor units (for example paise) with an explicit ISO currency code, not floating-point values.

These are code-review findings from the files inspected, not the result of a live penetration test or production database inspection.

## 3. Target architecture

Use a **modular monolith** first. Do not split into microservices prematurely. It is simpler to deploy, test and operate while preserving clear domain boundaries.

### Runtime topology

- Web client: React + Vite SPA.
- API: versioned Express REST API (`/api/v1`) with domain modules.
- Primary database: managed PostgreSQL.
- Optional shared cache/rate-limit store: Redis-compatible service only when multiple instances or measured load require it.
- Background jobs: add a worker only for durable asynchronous tasks such as email delivery, export generation and scheduled notifications.
- Object storage: use a managed object store if/when user-uploaded trip media is introduced; do not store large files in PostgreSQL rows.
- External adapters: maps/geocoding/places, routing, weather, AI and email. Each adapter must have timeouts, retry budgets, clear failure states and provider attribution.

### Backend module boundaries

- Identity: registration, login, sessions, password recovery, profile.
- Trips: trip lifecycle, traveller membership, roles, invitations.
- Discovery: destination search, places, map data and saved places.
- Itinerary: days, ordered stops, notes, travel estimates and revisions.
- Finance: trip budgets, expenses, splits, settlements and currency.
- Collaboration: trip activity, comments/updates and notifications.
- Travel utilities: packing, weather, safety and route previews.
- AI planning: structured suggestions and explanations, never direct unreviewed writes.
- Platform: validation, authorization policies, logging, rate limiting, health and migrations.

## 4. Target relational data model

Retain PostgreSQL and migrate away from large mutable JSON documents for core business data.

- `users`: identity and profile.
- `sessions`: hashed refresh/session tokens, expiry, rotation and revocation metadata.
- `trips`: owner, title, destination, date range, timezone, currency, visibility, status and timestamps.
- `trip_members`: trip/user relationship, role (`owner`, `editor`, `viewer`), invitation/join state and timestamps.
- `trip_invitations`: hashed, high-entropy invite token, role, expiry, use limit, revocation and creator.
- `itinerary_days`: trip, local date, title and display order.
- `itinerary_items`: day, place/provider reference, name, coordinates, notes, start time, duration and display order.
- `saved_places`: user or trip ownership, provider reference and user notes.
- `budgets`: trip, currency, target amount in minor units and contingency.
- `expenses`: trip, creator, payer, amount in minor units, currency, category, date and receipt metadata.
- `expense_splits`: expense, trip member and amount in minor units; enforce split totals.
- `packing_items`: trip, item, quantity, category, checked state and assignee.
- `trip_activity`: append-only record of important trip changes.
- `comments` and `notifications`: add when collaboration UX requires them.

Use foreign keys, check constraints, unique constraints, indexes and transactions. Every query involving a trip resource must apply trip membership and role authorization at the data-access boundary. Avoid trusting client-supplied member names or role values.

## 5. API conventions

- Prefix all client APIs with `/api/v1`; document request/response schemas.
- Use stable resource paths, pagination for lists, consistent error envelopes and correct HTTP status codes.
- Validate all input at the boundary and return only explicit response DTO fields.
- Authorize every object by trip membership and role; do not rely on unguessable IDs alone.
- Use idempotency keys for operations that may be retried, especially expense creation and invitations.
- Add optimistic concurrency using a version field for collaboratively edited trip/itinerary resources.
- Keep provider-specific response formats inside adapters; expose MYRAVO-owned DTOs to the frontend.

Example resource families:

- `/api/v1/trips`
- `/api/v1/trips/:tripId/members`
- `/api/v1/trips/:tripId/invitations`
- `/api/v1/trips/:tripId/itinerary/days`
- `/api/v1/trips/:tripId/expenses`
- `/api/v1/trips/:tripId/packing-items`
- `/api/v1/discovery/places`
- `/api/v1/routes/preview`
- `/api/v1/weather/forecast`
- `/api/v1/ai/itinerary-suggestions`

## 6. Security baseline

- Use secure password hashing (retain bcrypt with an appropriate work factor or migrate after benchmarking).
- Prefer HttpOnly, Secure, SameSite cookies for browser sessions, with CSRF protection and session revocation/rotation.
- Apply least-privilege trip roles and server-side object-level authorization to every read/write.
- Store invite tokens hashed; use high entropy, expiry, revocation, attempt limits and audit events.
- Rate-limit authentication, reset, invite, AI and expensive provider-backed endpoints.
- Set strict CORS allowlists, Helmet headers, body-size limits and request timeouts.
- Keep secrets only in hosting secret stores; never expose provider keys in Vite variables.
- Redact passwords, tokens, reset codes and sensitive personal data from logs.
- Add dependency scanning, secret scanning, static checks and authorization regression tests.

Security review should use the OWASP API Security Top 10 as a baseline, particularly object-level authorization, authentication, property-level authorization and resource-consumption controls.

## 7. Travel experience and design system

Keep the existing MYRAVO visual direction: deep burgundy, warm ivory, terracotta and antique gold; no generic blue SaaS template.

Create shared tokens and components for:
- typography, spacing, surfaces, borders, elevation and motion;
- desktop sidebar and compact mobile navigation;
- forms, date pickers, searchable destination inputs and map controls;
- trip cards, itinerary timeline, place cards and expense summaries;
- loading, empty, offline, provider-unavailable and error states;
- accessible keyboard focus, contrast, reduced motion and responsive breakpoints.

The primary signed-in journey should be trip-centric: dashboard → discover → create trip → invite travellers → itinerary → budget → share/export. Keep maps, weather, safety and packing available as supporting trip tools.

## 8. AI and external-data policy

- AI output must be structured, schema-validated and labelled as a suggestion.
- Require user confirmation before saving AI-generated changes.
- Preserve user-entered facts and never invent live availability, ratings, reviews, opening hours, traffic or prices.
- Store provider name, retrieval time and attribution where relevant.
- Public OSM/Overpass/OSRM endpoints have fair-use limits and no uptime guarantee; use graceful fallbacks and do not imply commercial SLA.
- Route estimates should come from a routing provider, not straight-line distance. Display estimate ranges and assumptions.
- Budget estimates must identify currency, traveller count, dates and estimate source.

## 9. Delivery sequence and acceptance gates

### Phase 0 — Safety and baseline
- Keep the existing `main` branch stable.
- Work on a dedicated feature branch.
- Record baseline frontend build and backend startup/API health.
- Add migration and test conventions before schema changes.

### Phase 1 — Security and data integrity
- Fix group permissions and replace JSON group mutations with relational operations.
- Verify expense trip ownership.
- Add secure invitation lifecycle and throttling.
- Add object-level authorization tests using two separate users.
- Add request validation and explicit DTOs.

Acceptance: a non-member cannot read or mutate a trip; a viewer cannot edit; an editor cannot change ownership or roles; users cannot attach expenses to another user's trip; invite codes expire and can be revoked.

### Phase 2 — Trip domain and collaboration
- Introduce normalized trips, trip_members, invitations, itinerary days/items and expense/split tables.
- Add migration/backfill plan for existing users and trips.
- Add optimistic concurrency and activity history.
- Keep old endpoints temporarily only if needed for a safe transition.

Acceptance: trip create/edit/share/leave flows work across multiple accounts without lost updates or cross-trip access.

### Phase 3 — Travel planning quality
- Improve destination discovery and provider adapters.
- Use route estimates for itinerary order and time.
- Add date-aware itinerary, transport notes, user preferences and accessibility fields.
- Clearly separate AI suggestions from confirmed itinerary data.

Acceptance: itinerary results are editable, geographically plausible, date-aware and clearly labelled where information is estimated or unavailable.

### Phase 4 — Product experience
- Build the shared design system and redesign dashboard, trip detail, itinerary, map and budget around the trip.
- Add responsive and accessible states.
- Remove remaining Voyara branding and legacy labels.

Acceptance: core flows work at mobile and desktop widths, with no dead controls or misleading demo states.

### Phase 5 — Production readiness
- Add CI checks, automated unit/integration/e2e tests, structured logs and error monitoring.
- Verify database backup and restore.
- Add readiness/liveness checks, deployment rollback steps and provider-failure tests.
- Run security and performance reviews.

Acceptance: release checklist passes in staging and production smoke tests pass after deployment.

## 10. Immediate next engineering tasks

1. Establish repeatable local install/build/test commands and capture current failures.
2. Add a test harness for API authorization and trip ownership.
3. Implement the Phase 1 security fixes before expanding features.
4. Introduce SQL migrations and the normalized trip domain incrementally.
5. Redesign the trip-centric frontend only after the new API contracts are agreed.

Do not claim enterprise compliance or production readiness until the relevant controls, tests, operational processes and evidence exist.
