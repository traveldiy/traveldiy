const dietText = {
  ANY: 'no dietary restriction',
  VEGETARIAN: 'vegetarian (no meat or fish)',
  PURE_VEGETARIAN: 'pure vegetarian (no meat, fish, or eggs)',
  VEGAN: 'vegan (no animal products)',
}

export const itinerarySchema = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    days: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          theme: { type: 'string' },
          stops: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                placeId: { type: 'string' },
                startTime: { type: 'string' },
                tip: { type: 'string' },
              },
              required: ['placeId', 'startTime', 'tip'],
              additionalProperties: false,
            },
          },
        },
        required: ['theme', 'stops'],
        additionalProperties: false,
      },
    },
    tips: { type: 'array', items: { type: 'string' } },
  },
  required: ['summary', 'days', 'tips'],
  additionalProperties: false,
}

export function buildPrompt({ destination, stay, placeIds, days, travelers, transport, dietPreference, startTime }) {
  const places = destination.places
    .filter((place) => placeIds.includes(place.id))
    .map((place) => `- id: ${place.id} | ${place.name} | ${place.group} | ${place.category} | typical visit ${place.duration} | visit context: ${place.description || 'No additional venue context provided.'}`)
    .join('\n')

  return `You are a careful travel planner for ${destination.name}, ${destination.country}.
Create a ${days}-day itinerary using ONLY the places listed below, each used exactly once, grouped sensibly by area and energy level so travelers avoid backtracking.
Each day starts at ${startTime}.${stay ? ` Travelers are staying at "${stay.name}" (lat ${stay.lat}, lng ${stay.lng}); every day starts and ends there, so order stops to keep travel from and back to the stay short.` : ''} Give realistic 24-hour HH:MM start times per stop that respect the typical visit durations and the visit context.

Traveler details: ${travelers} traveler(s), getting around by ${transport === 'DRIVE' ? 'car/taxi' : 'public transit'}, food preference: ${dietText[dietPreference]}.

Places and concise visit context (use these ids exactly):
${places}

Rules:
- Return every listed place id exactly once across all ${days} days; do not invent places.
- Treat explicit start times in the visit context as fixed anchors and schedule those visits at the stated time. For example, schedule the Kathakali performance at 17:00 and arrange other stops around it; advise confirming current performance times and bookings.
- Use the place descriptions to choose an appropriate experience window: beaches and scenic viewpoints can suit early morning or late afternoon/evening for sunrise, sunset, or cooler conditions. Never schedule before the stated daily start time; if that rules out sunrise, prefer the evening option. Do not claim an exact sunrise, sunset, opening time, or schedule unless the context provides it; suggest confirming locally.
- Keep each tip to one short sentence. Do not invent opening hours, ticket prices, or event schedules.
- For cafes and restaurants, mention the food preference only in general terms and advise asking the venue; do not claim a menu is suitable.
- "tips" holds 3 to 5 short general tips (timing, heat, dress at religious sites, booking).
- "summary" is one or two sentences.`
}

export function validateItinerary(raw, { placeIds, days }) {
  if (!raw || typeof raw.summary !== 'string' || !Array.isArray(raw.days) || !Array.isArray(raw.tips)) return null
  if (raw.days.length !== days) return null
  const seen = new Set()
  const clean = (value, max) => String(value ?? '').slice(0, max)

  const outDays = []
  for (const day of raw.days) {
    if (!day || !Array.isArray(day.stops)) return null
    const stops = []
    for (const stop of day.stops) {
      if (!stop || !placeIds.includes(stop.placeId) || seen.has(stop.placeId)) return null
      seen.add(stop.placeId)
      stops.push({
        placeId: stop.placeId,
        startTime: /^\d{2}:\d{2}$/.test(stop.startTime) ? stop.startTime : '',
        tip: clean(stop.tip, 240),
      })
    }
    outDays.push({ theme: clean(day.theme, 80), stops })
  }
  if (seen.size !== placeIds.length) return null

  return {
    summary: clean(raw.summary, 400),
    days: outDays,
    tips: raw.tips.slice(0, 6).map((tip) => clean(tip, 200)),
  }
}
