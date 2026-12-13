# Travel DIY

A React and Vite landing page for a personalized travel-planning concept.

## Get started

```sh
npm install
npm run dev
```

Open the local URL printed by Vite. Run `npm run build` for a production build and `npm run lint` to check the code.

## Current scope

The landing page links to destination guides for Kochi and Bali. Each guide has curated sample places, category filters, a shortlist, and trip preference fields. Travelers can create a locally generated draft that arranges selected places across their chosen dates.

The draft is a front-end prototype: it does not call Gemini or Google Routes, calculate live travel times or exchange rates, or filter restaurants by diet. Those services need further integration before they can provide live results. Destination photos are loaded from Unsplash and Wikimedia Commons and fonts from Google Fonts, so they require an internet connection. Wikimedia photo credits and license links appear on their cards; photos are cropped to fit. Locations without verified venue-specific photos show a placeholder.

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
- Use a server-side planning service to combine curated data, routing and opening hours, then validate the resulting schedule. Gemini can help propose and explain an itinerary, but should not be the source of truth for schedules or business hours.
- Use Google Routes for supported route estimates, Open Exchange Rates for hourly currency data, and show timestamps and limitations when live data is unavailable.
- Keep AI credentials and privileged API calls on the server. Move curated-place data to Firebase only when its data model and access rules are ready.

## AI trip planning (Gemini, free tier)

"Plan with AI" calls a small Node API (`server/`) that holds the Gemini key, so the key never reaches the browser.

1. Create a free key at https://aistudio.google.com/apikey and add `GEMINI_API_KEY=...` to `.env.local` (optional: `GEMINI_MODEL`, default `gemini-3.5-flash-lite`).
2. Run the API in one terminal: `npm run api` (port 8787). Run the app in another: `npm run dev` (Vite proxies `/api`).

The API verifies the user's Firebase login, accepts only known place IDs, rate-limits to 2 plans/minute and 20/day per user (200/day overall, adjustable with `GLOBAL_DAILY_LIMIT`), and rejects AI output that invents or drops places. Free-tier prompts may be used by Google to improve its products, so the app sends no personal data—only trip choices. AI plans are not saved to Firestore yet. Deploying needs a host for `server/` (limits are in memory and reset on restart).
