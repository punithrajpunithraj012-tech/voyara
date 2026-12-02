# MYRAVO — Complete Travel Product Vision: AI and Maps

This document extends the enterprise architecture with the clarified product direction: MYRAVO is a comprehensive travel product, not a general-purpose life planner and not merely an itinerary generator.

## Product promise

**MYRAVO is the place to discover, plan, navigate, coordinate and manage an entire trip.**

A traveller should be able to move from the first idea to the journey home without needing to assemble their trip across disconnected tools. MYRAVO should combine travel discovery, itinerary, maps, budget, group coordination, travel utilities and a capable AI travel companion.

## 1. Product pillars

### Explore
- Search destinations, regions, attractions, restaurants, cafes, hotels, stays and activities.
- Browse curated collections, hidden gems and local experiences.
- Filter by dates, budget, interests, accessibility, travel style, distance and opening status when verified data is available.
- Save places into personal collections or a trip.
- Show source, last-updated time and data confidence for third-party information.

### Plan
- Create single-destination and multi-city trips.
- Store dates, travellers, preferences, transport, accommodation and trip currency.
- Build editable day-by-day itineraries with ordered stops, duration and notes.
- Add reservations and user-confirmed bookings without pretending MYRAVO has booked anything unless a booking provider confirms it.
- Share, print and export plans.
- Support changes to dates, group size, budget and travel preferences without regenerating the entire trip unnecessarily.

### Maps and navigation
- Provide a first-class, full-screen interactive map rather than a small decorative map embedded in a planner.
- Include destination search/autocomplete, geocoding, place details, categories, saved pins, current-location support (with permission), trip stops, route previews and map/list synchronization.
- Support multi-stop routes, route alternatives where available, travel modes (walking, driving, cycling and transit only where the provider supports them), distance and duration estimates.
- Let users select a place on the map to add it to a trip day, save it, compare it or ask MYRAVO AI about it.
- Display route geometry, stop order, estimated travel time and provenance. Never represent straight-line distance as driving time.
- Design map layers for attractions, food, stays, essentials, saved places and itinerary stops.
- Make map controls usable on mobile, with a collapsible place sheet and accessible list alternative.
- Plan a provider adapter so the UI is not locked to one map vendor.

#### Map provider evaluation

Evaluate at least:
1. **Google Maps Platform** for familiar map experience, Places data, geocoding and route services.
2. **Mapbox** for map styling/customization, vector maps and route/navigation capabilities.
3. **OpenStreetMap ecosystem** for open geographic data and flexible provider options, with careful selection of production-grade tile, geocoding, places and routing services.

Do not use public community endpoints as if they provide a commercial SLA. Compare providers using the actual MYRAVO web use cases and target launch geographies (initially India and popular international destinations): place coverage and freshness, address quality, route accuracy, mobile experience, terms/attribution, quotas, latency, support and projected cost at expected usage. Keep provider keys server-side where applicable, apply usage restrictions and quotas, and monitor spend. Select the primary provider after a working prototype and cost review; retain a graceful fallback where licensing and product design permit.

### Budget
- Set a trip budget by category and currency.
- Show estimates separately from actual recorded expenses.
- Record expenses in integer minor units plus ISO currency code.
- Split costs across actual trip members and track who paid, who owes and settlement state.
- Support currency conversion with a visible exchange-rate source and timestamp.
- Show planned versus actual spend, per-person estimates and remaining budget.
- Never fabricate current prices; clearly label model-generated estimates and their assumptions.

### Travel together
- Invite real registered users with secure expiring invitations.
- Define owner, editor and viewer roles.
- Collaborate on itinerary changes, saved places, votes, comments and trip updates.
- Track who changed what, with activity history.
- Support group expenses and transparent settlement calculations.
- Do not treat typed member names as authenticated participants.

### Travel essentials
- Packing lists and trip-specific reminders.
- Weather forecasts with source and forecast horizon.
- Safety and local travel guidance with clear source and freshness.
- Time zone and local-time awareness.
- Useful trip documents and emergency details, with privacy-conscious access.
- Offline-friendly access to saved itinerary essentials as a later milestone, subject to secure caching and data freshness design.

## 2. MYRAVO AI — an action-capable travel companion

AI is a first-class product capability, not a single “generate itinerary” endpoint. It should be available as a dedicated assistant and contextually inside Explore, Maps, Itinerary, Budget and Group Travel.

### AI capabilities

1. **Trip discovery:** understand free-form intent, ask for missing constraints, compare destinations and explain trade-offs.
2. **Research assistant:** find relevant places and current travel information through trusted provider/search tools; return sources and retrieval times.
3. **Itinerary builder:** produce a structured draft with days, stops, duration, notes and travel legs.
4. **Map-aware assistant:** answer questions about nearby places, route order, clusters of stops and alternatives using real map/routing results.
5. **Budget coach:** estimate category ranges, calculate per-person cost, identify budget pressure and suggest cheaper alternatives.
6. **Trip optimizer:** adapt a plan when dates, weather, traveller count, interests, opening hours or budget change.
7. **Group assistant:** summarize preferences and votes, compare options, prepare shared plans and explain expense splits, subject to each member's permissions.
8. **Travel companion:** answer questions during the trip using the saved itinerary, user-provided details and current data tools.
9. **Preparation assistant:** create packing lists, reminders, document checklists and pre-departure summaries.
10. **Post-trip assistant:** organize expenses, summarize the journey and help prepare a shareable trip recap.

### AI interaction model

- Maintain trip context: destination, dates, timezone, travellers, budget, currency, preferences, confirmed itinerary and saved places.
- Use typed tools for place search, place details, route preview, weather, currency conversion, budget calculation, itinerary draft, trip read/update and group summaries.
- Use strict structured output schemas for itinerary and expense-related suggestions.
- Validate every tool argument and enforce user/trip authorization on the server; model instructions are not a security boundary.
- Distinguish read-only research from actions that change saved data.
- Require explicit confirmation before consequential writes such as replacing itinerary days, inviting members, changing shared plans or recording expenses.
- Use version checks when applying AI edits so concurrent changes are not overwritten.
- Show a concise activity trail: searching places, checking routes, comparing costs, drafting itinerary.
- Show citations/provenance for live facts and label estimates, assumptions and unknowns.
- Handle tool failures honestly and provide partial results rather than inventing missing information.
- Keep provider/model integration behind an AI service interface so models can be evaluated or changed without rewriting product features.
- Add prompt-injection defenses for untrusted web/place content and do not let external content authorize actions.

### Example end-to-end request

User: “Plan five days in Kerala for four friends, within ₹25,000 per person. We like nature, food and adventure.”

MYRAVO AI should:
1. Clarify travel dates and starting city if missing.
2. Research candidate destinations and real places.
3. Compare travel feasibility and likely cost ranges.
4. Build a draft five-day plan.
5. Request route estimates and place coordinates from map services.
6. Calculate a per-person and group budget using explicit assumptions.
7. Show the itinerary on the map and flag long transfers or timing conflicts.
8. Let the user edit or approve the draft before saving it.
9. Keep confirmed details separate from estimates and suggestions.

## 3. Product navigation and experience

Use a coherent trip-centric information architecture:

- **Home:** upcoming trips, quick actions, recommendations and travel overview.
- **Explore:** destination and place discovery.
- **My Trips:** trip list, trip detail, itinerary and shared planning.
- **Map:** full-screen map and route workspace.
- **AI Assistant:** conversational travel companion with current-trip context.
- **Profile:** preferences, saved collections, currency, privacy and account settings.

On mobile, prioritize a compact bottom navigation and context-sensitive trip actions. On desktop, use a persistent sidebar and a larger map/planner workspace. Avoid duplicating every feature as a top-level navigation item; keep packing, weather, safety, budget and collaboration inside the active trip context where appropriate.

## 4. Visual design direction

Retain MYRAVO's established direction:
- deep burgundy, warm ivory, terracotta and antique gold;
- no generic blue SaaS styling;
- refined typography, spacious layouts, strong hierarchy and restrained motion;
- beautiful destination photography balanced with functional data density;
- map styling that harmonizes with the brand without sacrificing geographic clarity;
- consistent empty, loading, error, offline and provider-unavailable states;
- responsive, accessible interactions and reduced-motion support.

The UI must feel like one integrated travel product, not a collection of unrelated dashboard cards.

## 5. Delivery priorities

### Milestone A — Product and technical baseline
- Confirm the end-to-end journeys and current local build health.
- Keep the current main branch and production deployment stable.
- Prototype the map-provider adapter and compare provider coverage, terms and cost.
- Define typed API contracts for trips, places, routes, itinerary and AI tools.

### Milestone B — Trustworthy foundations
- Fix trip/group authorization and expense ownership.
- Introduce migrations and normalized trip, member, itinerary and expense data.
- Add API tests for two-user and multi-role access.
- Add provider timeouts, quotas, caching where allowed and clear failure states.

### Milestone C — Map and travel planning
- Deliver destination search, place detail, saved pins and full-screen map.
- Deliver multi-stop route preview and itinerary/map synchronization.
- Improve itinerary editing and travel-time-aware scheduling.

### Milestone D — AI travel companion
- Introduce a provider-independent AI orchestration layer.
- Implement read-only research and map/weather/budget tools first.
- Add structured itinerary drafts with user approval.
- Add contextual assistant experiences in trip, map and budget screens.
- Evaluate hallucination rate, factual grounding, tool success, latency and cost.

### Milestone E — Complete travel product
- Finish trip budgets, expense splitting, collaboration, packing, reminders, weather and safety.
- Add share/export and offline-friendly trip essentials.
- Refine responsive UI and accessibility across the complete core journey.

### Milestone F — Production readiness
- Automated unit, integration and end-to-end tests.
- Structured logging, monitoring, alerting and request tracing.
- Backup/restore verification, deployment rollback and provider-failure testing.
- Security, performance, accessibility and cost reviews.

## 6. Definition of “ready”

MYRAVO is not “complete” merely because all pages exist. The core experience is ready when a new user can discover a destination, create a trip, build and edit a map-aware itinerary, understand the budget, invite companions, use AI with grounded information, access travel essentials and share the plan—on desktop and mobile—with reliable authorization, clear error states and tested data integrity.
