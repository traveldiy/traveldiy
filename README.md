# Travel DIY

A React and Vite landing page for a personalized travel-planning concept.

## Get started

```sh
npm install
npm run dev
```

Open the local URL printed by Vite. Run `npm run build` for a production build and `npm run lint` to check the code.

## Current scope

The destination cards open a destination-specific preview. The itinerary builder, curated place data, Firebase, maps, transit information, and AI integration are not implemented yet. Destination photos are loaded from Unsplash and fonts from Google Fonts, so they require an internet connection.

The hero uses the locally stored `public/hero-journey.m4v` and a still poster from the same footage. It starts muted and remains paused when reduced motion is requested.

## Direction for the planner

- Start with a small, curated set of destinations and places, including suggested visit durations and meal categories.
- Let travelers select places, trip dates, daily start times, and transport preferences.
- Use a server-side planning service to combine curated data, routing and opening hours, then validate the resulting schedule. AI can help propose and explain an itinerary, but should not be the source of truth for schedules or business hours.
- Store trip and curated-place data in Firebase when the data model and access rules are ready. Keep AI credentials and privileged API calls on the server.
