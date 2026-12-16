import { keralaPlanningAreas } from '../src/keralaPlaces.js'
import { keralaTripDestination } from '../src/destinations.js'

const dietText = {
  ANY: 'no dietary restriction',
  VEGETARIAN: 'vegetarian (no meat or fish)',
  PURE_VEGETARIAN: 'pure vegetarian (no meat, fish, or eggs)',
  VEGAN: 'vegan (no animal products)',
}
const interestLabels = {
  scenic: 'scenic views',
  beaches: 'beaches and coast',
  backwaters: 'backwaters and lakes',
  culture: 'culture and heritage',
  nature: 'nature and wildlife',
  food: 'food and cafés',
}
const paceLabels = {
  relaxed: 'relaxed, with room for breaks and unhurried visits',
  balanced: 'balanced, with a few well-paced visits each day',
  packed: 'active, while still allowing realistic time to travel',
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

export const keralaItinerarySchema = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    days: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          theme: { type: 'string' },
          travelNote: { type: 'string' },
          overnightArea: { type: 'string' },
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
        required: ['theme', 'travelNote', 'overnightArea', 'stops'],
        additionalProperties: false,
      },
    },
    tips: { type: 'array', items: { type: 'string' } },
  },
  required: ['summary', 'days', 'tips'],
  additionalProperties: false,
}

export const keralaPlanResponseSchema = {
  ...keralaItinerarySchema,
  properties: {
    ...keralaItinerarySchema.properties,
    viability: { type: 'string', enum: ['viable', 'not_viable'] },
    viabilityReason: { type: 'string' },
  },
  required: [...keralaItinerarySchema.required, 'viability', 'viabilityReason'],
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

export function buildKeralaPrompt({
  places,
  days,
  travelers,
  transport,
  dietPreference,
  startDate,
  startTime,
  interests,
  pace,
  startArea,
  endArea,
  requiredRegionIds,
  mustVisitPlaceIds = [],
  minStopsPerDay,
}, { retry = false } = {}) {
  const placeContext = places.map((place) => (
    `- id: ${place.id} | ${place.name} | area: ${place.group} (${place.regionId}) | ${place.category} | typical visit ${place.duration} | coordinates ${place.lat}, ${place.lng} | interests: ${place.interests.join(', ')} | context: ${place.description || 'No additional context.'}`
  )).join('\n')
  const areasById = new Map(keralaPlanningAreas.map((area) => [area.id, area.name]))
  const requiredAreas = requiredRegionIds.length
    ? `Must include at least one place in each required area: ${requiredRegionIds.map((id) => `${areasById.get(id)} (${id})`).join(', ')}.`
    : 'No specific area is mandatory; choose the route that best fits the trip.'
  const placesById = new Map(places.map((place) => [place.id, place]))
  const requiredPlaces = mustVisitPlaceIds.map((id) => placesById.get(id)).filter(Boolean)
  const requiredPlaceInstruction = requiredPlaces.length
    ? `Must include these exact places: ${requiredPlaces.map((place) => `${place.name} (${place.id})`).join(', ')}.`
    : 'No individual place is mandatory.'
  const chosenInterests = interests.map((interest) => interestLabels[interest]).join(', ')
  const retryInstruction = retry
    ? `Your previous draft failed server-side validation. Start over and obey every hard constraint below; do not repeat a failure to meet the exact day count, daily stop count, known place IDs, area requirements, overnight base names, or valid times.

`
    : ''

  return `${retryInstruction}You are a careful travel planner for Kerala, India.

FEASIBILITY GATE — decide before creating the itinerary:
1. Determine whether every selected must-visit area and exact must-visit place can be covered within exactly ${days} days, while also including the arrival and departure areas, meeting the daily stop limits, and keeping travel realistic.
2. If it is not realistically feasible, do not force or invent an itinerary. Return viability "not_viable", explain briefly in viabilityReason which area or travel constraint makes it infeasible and recommend adding days or selecting fewer must-visit areas. Return days as an empty array and tips as an empty array.
3. If feasible, return viability "viable" and an empty viabilityReason, then produce the itinerary under all rules below. Do not mark a trip not viable merely because optional places are omitted.

NON-NEGOTIABLE OUTPUT CONTRACT:
1. Return exactly ${days} day objects. This number is fixed; do not add, remove, combine, or split days.
2. Every day must contain at least ${minStopsPerDay} and at most 4 stops. All stop IDs must be unique and must come from the available places below.
3. Include all required areas and exact must-visit places listed in the trip details. When no individual places are mandatory, choose suitable places from the available list; do not treat an empty must-visit list as a missing requirement.
4. Day 1 must include a place in ${startArea}; Day ${days} must include a place in ${endArea}.
5. Every overnightArea must exactly match one of the allowed area names. Every stop needs a valid 24-hour HH:MM time and a short tip. Return at least 3 general tips.
If constraints seem difficult, keep the exact day count and satisfy the daily stop minimum by distributing distinct available places across the days. Never return a partial or approximate plan.

Create a complete ${days}-day itinerary across Kerala using ONLY the place IDs listed below.

Trip preferences: ${chosenInterests}.
Pace: ${paceLabels[pace]}.
Start area: ${startArea}. End area: ${endArea}.
${requiredAreas}
${requiredPlaceInstruction}
Travelers: ${travelers}. Getting around by ${transport === 'DRIVE' ? 'car or taxi' : 'public transit'}. Food preference: ${dietText[dietPreference]}. The first day's schedule starts at ${startTime}.
Trip start date: ${startDate}. Use it only for cautious seasonal context; do not claim a live forecast or event schedule.

Available places:
${placeContext}

Rules:
- Return exactly ${days} days, with at least ${minStopsPerDay} and no more than 4 distinct stops each day. Use a place at most once.
- Select places that match the trip interests and make the days feel complete, but do not try to include every available place.
- Include all mandatory areas above. Arrange stops in a geographically sensible order, cluster nearby places, and avoid unnecessary cross-state backtracking. The coordinates and area labels are supplied for this purpose.
- Account for travel between different areas in the day theme and travelNote. Do not invent exact drive times, distances, opening hours, or transport schedules; live route estimates are not available.
- Include at least one stop in ${startArea} on Day 1 and at least one stop in ${endArea} on Day ${days}. These are required arrival and departure areas.
- Set overnightArea to one of these exact area names: ${keralaPlanningAreas.map((area) => area.name).join(', ')}. Choose a sensible overnight base for each day, including the final day.
- Use realistic 24-hour HH:MM start times, respecting typical visit durations and the requested start time. Do not schedule before the daily start time.
- Tips must be brief and grounded in the supplied context. Do not invent ticket prices, schedules, or guaranteed experiences.
- Return a concise summary and 3 to 5 general practical tips.

Before returning a viable plan, privately verify the day count is exactly ${days}, every day has ${minStopsPerDay}–4 distinct valid stops, all required areas and must-visits appear, Day 1 and Day ${days} use the specified route areas, all overnightArea values are allowed, and all stop times and tips are valid. If those requirements cannot be met realistically, return the not_viable response instead.`
}

export function buildKeralaEditPrompt({ itinerary, request }) {
const placesById = new Map(keralaTripDestination.places.map((place) => [place.id, place]))
const currentDays = itinerary.schedule.map((day, index) => ({
  day: index + 1,
  date: day.label,
  theme: day.theme,
  travelNote: day.travelNote,
  overnightArea: day.overnightArea,
  stops: day.stops.map((stop) => ({
    placeId: stop.placeId,
    name: placesById.get(stop.placeId)?.name,
    startTime: stop.startTime,
  })),
}))
const availablePlaces = keralaTripDestination.places.map((place) => (
  `- ${place.id} | ${place.name} | ${place.group} (${place.regionId}) | ${place.category} | typical visit ${place.duration} | ${place.description || 'No additional context.'}`
)).join('\n')
const preferences = itinerary.tripPreferences
const areaNames = new Map(keralaPlanningAreas.map((area) => [area.id, area.name]))

return `You are editing an existing ${itinerary.days}-day Kerala, India itinerary. Apply the traveler's request while keeping the same trip dates, length, traveler count, transport, and food preference.

Current trip: start date ${itinerary.startDate}, daily start time ${itinerary.startTime}, ${itinerary.travelers} traveler(s), transport ${itinerary.transport}, food preference ${dietText[itinerary.dietPreference]}.
Interests: ${preferences.interests.join(', ') || 'not specified'}; pace: ${preferences.pace}; arrival area: ${areaNames.get(preferences.startArea)}; departure area: ${areaNames.get(preferences.endArea)}.
Required areas: ${preferences.requiredRegionIds.join(', ') || 'none'}.
Places the traveler marked as must-visit (keep these): ${preferences.mustVisitPlaceIds.join(', ') || 'none'}.

Current itinerary:
${JSON.stringify(currentDays)}

Available places (use these IDs exactly; do not invent attractions):
${availablePlaces}

Traveler's edit request: ${JSON.stringify(request)}

Rules:
- Return exactly ${itinerary.days} days. Keep days not affected by the request as unchanged as practical, including their stop order. Modify only what is needed to satisfy the request.
- Use only available place IDs, use each place at most once, keep every must-visit place, and include at least one place from each required area.
- A day may have no attraction stops only when it is a transfer or departure day and its travelNote explains the plan. Keep at least one attraction stop somewhere in the full trip.
- For an airport or flight departure, put the transfer in travelNote; do not invent an airport attraction ID, flight number, departure time, route duration, or fare. Recommend confirming airport and airline details.
- Set overnightArea to one of these exact area names: ${keralaPlanningAreas.map((area) => area.name).join(', ')}. Use an empty string only for a transfer-only day when the traveler leaves and will not stay overnight.
- Use realistic 24-hour HH:MM start times for attraction stops. Keep tips short and grounded in the supplied context.
- Return a concise summary and 3 to 5 general practical tips.`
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

export function validateKeralaItinerary(raw, {
  places,
  days,
  requiredRegionIds,
  mustVisitPlaceIds = [],
  minStopsPerDay,
  startAreaId,
  endAreaId,
  allowEmptyDays = false,
}) {
  if (!raw || typeof raw.summary !== 'string' || !raw.summary.trim() ||
    !Array.isArray(raw.days) || raw.days.length !== days ||
    !Array.isArray(raw.tips) || raw.tips.filter((tip) => typeof tip === 'string' && tip.trim()).length < 3) return null

  const placeById = new Map(places.map((place) => [place.id, place]))
  const areaNames = new Set(keralaPlanningAreas.map((area) => area.name))
  const seenPlaces = new Set()
  const seenRegions = new Set()
  const clean = (value, max) => String(value ?? '').slice(0, max)
  const cleanDays = []

  for (const [dayIndex, day] of raw.days.entries()) {
    if (!day || !Array.isArray(day.stops) || day.stops.length > 4 ||
      (!allowEmptyDays && day.stops.length < minStopsPerDay) ||
      typeof day.theme !== 'string' || !day.theme.trim() ||
      typeof day.travelNote !== 'string' ||
      typeof day.overnightArea !== 'string' ||
      (!areaNames.has(day.overnightArea) && !(allowEmptyDays && day.stops.length === 0 && day.overnightArea === ''))) return null

    const travelNote = clean(day.travelNote, 240)
    if (allowEmptyDays && day.stops.length === 0 && !travelNote.trim()) return null
    const stops = []
    for (const stop of day.stops) {
      const place = placeById.get(stop?.placeId)
      if (!place || seenPlaces.has(place.id) ||
        typeof stop.startTime !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(stop.startTime) ||
        typeof stop.tip !== 'string' || !stop.tip.trim()) return null
      seenPlaces.add(place.id)
      seenRegions.add(place.regionId)
      stops.push({
        placeId: place.id,
        startTime: stop.startTime,
        tip: clean(stop.tip, 240),
      })
    }

    const dayRegions = new Set(stops.map(({ placeId }) => placeById.get(placeId).regionId))
    if (stops.length && dayIndex === 0 && !dayRegions.has(startAreaId)) return null
    if (stops.length && dayIndex === days - 1 && !dayRegions.has(endAreaId)) return null

    cleanDays.push({
      theme: clean(day.theme, 80),
      travelNote,
      overnightArea: day.overnightArea,
      stops,
    })
  }

  if (!seenPlaces.size) return null
  if (requiredRegionIds.some((regionId) => !seenRegions.has(regionId))) return null
  if (mustVisitPlaceIds.some((placeId) => !seenPlaces.has(placeId))) return null

  return {
    summary: clean(raw.summary, 400),
    days: cleanDays,
    tips: raw.tips.slice(0, 6).map((tip) => clean(tip, 200)),
  }
}
