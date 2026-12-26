# Travel DIY

A React and Vite landing page for a personalized travel-planning concept.

## Get started

```sh
npm install
npm run dev
```

Open the local URL printed by Vite. Run `npm run build` for a production build and `npm run lint` to check the code.

## Current scope

The landing page links to destination guides for Kochi and Bali. Each guide has curated sample places, category filters, a shortlist, and trip preference fields. Travelers can create a locally generated draft or an AI-generated itinerary.

Destination guides show simplified OpenStreetMap boundary outlines with place pins; connector lines lead to approximate coordinates. Places awaiting verified coordinates are not plotted. The Munnar outline depicts the wider Devikulam area.

The locally generated draft is a front-end prototype: it does not calculate live travel times or exchange rates, or filter restaurants by diet. Destination photos are loaded from Unsplash and Wikimedia Commons and fonts from Google Fonts, so they require an internet connection. Wikimedia photo credits and license links appear on their cards; photos are cropped to fit. Locations without verified venue-specific photos show a placeholder.

## Firebase authentication and saved trips

Google and email/password sign-in, password reset, and Firestore trip saving are implemented. The Firebase web configuration supplied for this project is stored locally in `.env.local`; for another environment, copy `.env.example` to `.env.local` and fill in the Firebase web app configuration. Vite embeds `VITE_` variables in the browser bundle, so these values are public configuration, not secrets. Never put service-account keys or privileged API secrets in them. Restart the Vite server after changing environment variables.

Before using saved trips:

1. In Firebase Authentication, enable the Google and Email/Password sign-in providers. Add the site's hostnames, including `localhost` for local development, under Authentication → Settings → Authorized domains.
2. Create a Cloud Firestore database if one does not exist. Review and publish the owner-only rules in `firestore.rules` using the Firestore Rules console. If the project already has rules, merge these permissions with the existing rules instead of overwriting them. Verify no other matching rule grants broader access before storing personal information.
3. Sign in, build a draft, and use **Save trip to my account**. Saved trips for the current destination appear in **Saved trips**. Each trip is stored under `users/{uid}/trips/{tripId}` and can be reopened on another device with the same account.

Google sign-in uses a pop-up; allow pop-ups when prompted. Authentication and Firestore operations show errors if providers, domains, connectivity, or permissions are not configured. Configuring the web app alone does not publish security rules or enable Firebase services. The repository currently tracks previously committed dependency and build files; `.gitignore` does not untrack those files.
Firebase Authentication and Firestore have quotas and can incur charges depending on usage and billing configuration.

Place detail popups read public documents at `destinations/{destinationId}/placeDetails/{placeId}` in Firestore. Optional images use Firebase Storage paths under `place-details/`; video fields contain YouTube video IDs. Create or edit these documents and upload images using trusted administrator credentials, not client-side writes. Review and merge the read-only rules in `firestore.rules` and `storage.rules` with the project's existing rules before publishing them. Configure Firebase Storage and its bucket in each deployment; reads and storage may incur charges.

The hero uses the locally stored `public/hero-journey.m4v` and a still poster from the same footage. It starts muted and remains paused when reduced motion is requested.

## Direction for the planner

- Start with a small, curated set of destinations and places, including suggested visit durations and meal categories.
- Let travelers select places, trip dates, daily start times, and transport preferences.
- Use a server-side planning service to combine curated data, routing and opening hours, then validate the resulting schedule. GPT-6 Luna can help propose and explain an itinerary, but should not be the source of truth for schedules or business hours.
- Use Google Routes for supported route estimates, Open Exchange Rates for hourly currency data, and show timestamps and limitations when live data is unavailable.
- Keep AI credentials and privileged API calls on the server. Move curated-place data to Firebase only when its data model and access rules are ready.

## AI trip planning (OpenAI GPT-6 Luna)

"Plan with AI" calls a small Node API (`server/`) that holds the OpenAI API key, so the key never reaches the browser.

1. Create an API key at https://platform.openai.com/api-keys and add `OPENAI_API_KEY=...` to `.env.local` (optional: `OPENAI_MODEL`, default `gpt-6-luna`). Do not use a `VITE_` prefix.
2. Run the API in one terminal: `npm run api` (port 8787). Run the app in another: `npm run dev` (Vite proxies `/api`).

GPT-6 Luna API usage is billed by tokens; check [OpenAI's current pricing](https://developers.openai.com/api/docs/pricing) and configure usage limits in your OpenAI account. The API verifies the user's Firebase login, accepts only known place IDs, rate-limits to 2 plans/minute and 20/day per user (200/day overall, adjustable with `GLOBAL_DAILY_LIMIT`), and rejects AI output that invents or drops places. Requests disable response storage; AI plans are saved to Firestore only when a user chooses to save them. Deploying needs a host for `server/`. Set `OPENAI_API_KEY` in the deployment's server-side environment variables. Daily limits are in memory and are not shared across instances.

### Optional Gemini routing

Set the following **server-side** environment variables to route each user's first AI planner request in a rolling minute to OpenAI and their second to Gemini:

- `AI_SECOND_PROVIDER=gemini`
- `GEMINI_API_KEY`: a Gemini API key; optionally set `GEMINI_MODEL` (defaults to `gemini-4-hydrogen`).
- `FIREBASE_SERVICE_ACCOUNT_JSON`: the JSON credentials of a service account with access to the existing Firestore database. Its `project_id` must match `VITE_FIREBASE_PROJECT_ID`. Use a least-privilege service account, store its credentials only in the server's secret environment, and never use a `VITE_` prefix.

This requires Node.js 22 or later. A Firestore transaction stores request timestamps under `_aiRouting` with hashed user IDs and enforces the two-request rolling limit across server instances. Existing Firestore rules deny client access to this collection; verify that no other deployed rule grants access. The documents persist until administratively removed. Firestore reads/writes may incur charges.

Automatic validation retries within a single Kerala request use the same provider as that request and may result in an additional provider call. The routing is not an automatic fallback when the first OpenAI call fails, and does not enforce provider-level daily/token quotas. Gemini and OpenAI can each rate-limit or charge for usage; check account limits and pricing. If shared routing is unavailable or Gemini is misconfigured, the API reports an error instead of routing unpredictably. Unset `AI_SECOND_PROVIDER` to retain OpenAI-only behavior.

Gemini free-tier inputs and outputs may be used to improve Google's products; Google requires paid services for API clients available to users in the EEA, UK, or Switzerland. Review [Gemini's terms](https://aistudio.google.com/docs/terms) and [pricing](https://aistudio.google.com/docs/pricing) before enabling it. Both providers receive trip details necessary to generate itineraries.

## Foreca weather forecasts

The planner requests daily forecasts from Foreca through the server; the API key is never sent to the browser. Create a Foreca Freemium key and add `FORECA_API_KEY=...` to `.env.local` for local development, or configure `FORECA_API_KEY` as a server-side environment variable in production. Restart the API server after changing the local key. Forecasts are available for today through 14 days ahead; dates outside that window and historical weather are not provided.

Foreca Freemium includes up to 2,000 requests per day and is for non-commercial use only. Check Foreca's current [plan terms](https://business.foreca.com/weather-api/pricing) before deploying for commercial use.

## Planner engine

Itineraries are built by a deterministic, algorithmic planner (`server/planner.js`): place selection by interests, region routing, nearest-neighbour + 2-opt ordering, time scheduling and structured edits (remove/move places, swap days, free a day, airport arrival/departure). It needs no AI keys and costs nothing per request. The API still requires login and a per-user rate limit.

Munnar attractions are organized into circuits. The planner favors stops in the same circuit on a day and respects selected favorites; if necessary, it can combine nearby circuits. Places awaiting a verified map location are visible as placeholders but cannot yet be selected or routed. Supplied map links appear in the relevant place details; some visit durations are explicitly marked as estimates. Seetha Devi Lake is only included when explicitly selected and requires prior permission. No star ratings are used yet. Munnar photos are individually selected from Wikimedia Commons with attribution and license links; some depict nearby scenery, and attractions without a verified photo retain a placeholder.

When Kerala areas are selected, sightseeing and overnight bases stay within those areas. Arrival and departure areas guide route ordering without adding attractions there; an exact airport or other transit point can be added through itinerary changes. With no areas selected, the planner chooses areas based on the trip preferences.

The earlier OpenAI/Gemini path remains in the code but is dormant; set `PLANNER_ENGINE=ai` to re-enable it.

Kerala edits keep must-visits and do not silently discard displaced stops. The planner tries to move stops to another day in the same region; if it cannot, it explains what to change. Flight edits estimate arrival formalities, road travel and departure check-in time, and report when stops must be moved. These are estimates, not live routing or airline requirements; travelers should confirm both.

The Kerala edit box uses a rule-based, non-AI interpreter for one change at a time: add, remove, move or swap named places; swap or free days; or specify an arrival, final destination or airport departure. Include the day and place name; unclear or unsupported requests need rephrasing. To start or end the trip at an airport, station, terminal, town or landmark, describe the location and confirm the map result. The extracted location search is sent to OpenStreetMap Nominatim and Photon. The chosen point is saved with the itinerary, shown on the day map and used for the relevant route leg. Arrival and road timings are estimates.

The Kerala itinerary suggests an overnight area for each night except the final day. On request, OpenStreetMap lodging within 5 km of that area's centre is ranked approximately by straight-line distance from the day's last stop and toward the next day's first stop. Alternatively, search for a locality and browse mapped stays within 5 km, or search for an existing stay. Filters use mapped star and hostel tags, which are often missing or outdated; unrated listings remain available separately. Results appear five at a time, up to 50 per category, and are not ranked by price, quality or live travel time. Prices and availability are not provided. Selections are saved per night and shown on the route map and working itinerary. Confirm details before booking.
