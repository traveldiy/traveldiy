import { keralaPlanningAreas } from '../src/keralaPlaces.js'
import { keralaTripDestination } from '../src/destinations.js'
import { normalizeArrivalPoint } from '../src/arrivalPoint.js'
import { hotels } from '../src/hotels.js'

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
        required: ['theme', 'overnightArea', 'stops'],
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
    .map((place) => `- id: ${place.id} | ${place.name} | ${place.group} | ${place.category} | coordinates ${place.lat}, ${place.lng} | typical visit ${place.duration} | visit context: ${place.description || 'No additional venue context provided.'}`)
    .join('\n')
  const destinationHotels = hotels.filter((hotel) => hotel.destination === destination.id)
  const stayAreas = [...new Set(destinationHotels.map((hotel) => hotel.area))]
  const overnightAreas = stayAreas.length ? stayAreas : [...new Set(destination.places.map((place) => place.group))]
  const overnightAreaContext = overnightAreas.map((area) => {
    const areaHotels = destinationHotels.filter((hotel) => hotel.area === area)
    if (!areaHotels.length) return area
    const lat = areaHotels.reduce((sum, hotel) => sum + hotel.lat, 0) / areaHotels.length
    const lng = areaHotels.reduce((sum, hotel) => sum + hotel.lng, 0) / areaHotels.length
    return `${area} (approx hotel-area coordinates ${lat.toFixed(4)}, ${lng.toFixed(4)})`
  }).join('; ')

  return `You are a careful travel planner for ${destination.name}, ${destination.country}.
Create a ${days}-day itinerary using ONLY the places listed below, each used exactly once, grouped sensibly by area and energy level so travelers avoid backtracking.
Each day starts at ${startTime}.${stay ? ` Travelers already have a stay at "${stay.name}" (lat ${stay.lat}, lng ${stay.lng}); account for this when arranging daily stops.` : ''} Give realistic 24-hour HH:MM start times per stop that respect the typical visit durations and the visit context.
For every day, recommend an overnight base by setting overnightArea to exactly one of these area names: ${overnightAreas.join(', ')}. Approximate coordinates for those accommodation areas: ${overnightAreaContext}. Choose the most practical area for that day's stops and the next day's route using the supplied coordinates; avoid unnecessary hotel changes when the itinerary stays in the same area.

Traveler details: ${travelers} traveler(s), getting around by ${transport === 'DRIVE' ? 'car/taxi' : 'public transit'}, food preference: ${dietText[dietPreference]}.

Places and concise visit context (use these ids exactly):
${places}

Rules:
- Return every listed place id exactly once across all ${days} days; do not invent places.
- Set every day's overnightArea to one exact area name from the allowed overnight areas above; do not include the coordinate details in the value. This is a recommended base, not a confirmed booking.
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
    ? `Must include at least one place in each required area: ${requiredRegionIds.map((id) => `${areasById.get(id)} (${id})`).join(', ')}. Sightseeing stops and overnight bases must be limited to these selected areas.`
    : 'No specific area is mandatory; choose the route that best fits the trip.'
  const endpointRule = requiredRegionIds.length
    ? `Treat ${startArea} and ${endArea} as arrival and departure areas for route planning, not mandatory sightseeing stops. Do not invent an airport or other precise transport point.`
    : `Include at least one stop in ${startArea} on Day 1 and at least one stop in ${endArea} on Day ${days}. These are required arrival and departure areas.`
  const allowedOvernightAreas = requiredRegionIds.length
    ? requiredRegionIds.map((id) => areasById.get(id))
    : keralaPlanningAreas.map((area) => area.name)
  const placesById = new Map(places.map((place) => [place.id, place]))
  const requiredPlaces = mustVisitPlaceIds.map((id) => placesById.get(id)).filter(Boolean)
  const requiredPlaceInstruction = requiredPlaces.length
    ? `Must include these exact places: ${requiredPlaces.map((place) => `${place.name} (${place.id})`).join(', ')}.`
    : 'No individual place is mandatory.'
  const chosenInterests = interests.map((interest) => interestLabels[interest]).join(', ')
  const retryInstruction = retry
    ? `Your previous draft failed server-side validation. Start over and obey every hard constraint below; do not repeat a failure to meet the exact day count, normal-day stop count, transfer-day exception, known place IDs, area requirements, overnight base names, or valid times.

`
    : ''

  return `${retryInstruction}You are a careful travel planner for Kerala, India.

FEASIBILITY GATE — decide before creating the itinerary:
1. Determine whether every selected must-visit area and exact must-visit place can be covered within exactly ${days} days, accounting for arrival and departure, meeting normal-day stop limits, allowing fewer stops only on a genuine long-distance regional transfer day, and keeping travel realistic.
2. If it is not realistically feasible, do not force or invent an itinerary. Return viability "not_viable", explain briefly in viabilityReason which area or travel constraint makes it infeasible and recommend adding days or selecting fewer must-visit areas. Return days as an empty array and tips as an empty array.
3. If feasible, return viability "viable" and an empty viabilityReason, then produce the itinerary under all rules below. Do not mark a trip not viable merely because optional places are omitted.

NON-NEGOTIABLE OUTPUT CONTRACT:
1. Return exactly ${days} day objects. This number is fixed; do not add, remove, combine, or split days.
2. Normal days must contain at least ${minStopsPerDay} and at most 4 stops. A genuine long-distance transfer between distant regions may have fewer stops, including zero, only when travelNote names both regions and clearly explains the transfer. Never repeat a stop to meet a daily minimum; all stop IDs must be unique and must come from the available places below.
3. Include all required areas and exact must-visit places listed in the trip details. When no individual places are mandatory, choose suitable places from the available list; do not treat an empty must-visit list as a missing requirement.
4. ${endpointRule}
5. Every overnightArea must exactly match one of the allowed area names. Every stop needs a valid 24-hour HH:MM time and a short tip. Return at least 3 general tips.
If constraints seem difficult, keep the exact day count and distribute distinct available places across normal days. Do not invent stops or repeat an ID to meet a minimum; use the transfer-day exception only for a genuinely long regional move with an explanatory travelNote.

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
- Return exactly ${days} days. Normal days need at least ${minStopsPerDay} and no more than 4 distinct stops. A genuine long-distance transfer between distant regions may have fewer, or no, attraction stops only if travelNote names the origin and destination regions and explains the transfer. Never repeat a place ID.
- Select places that match the trip interests and make the days feel complete, but do not try to include every available place.
- Include all mandatory areas above. Arrange stops in a geographically sensible order, cluster nearby places, and avoid unnecessary cross-state backtracking. The coordinates and area labels are supplied for this purpose.
- Account for travel between different areas in the day theme and travelNote. For a long regional transfer day below the normal stop minimum, explain the origin-to-destination move in travelNote instead of adding or repeating attractions. Do not invent exact drive times, distances, opening hours, or transport schedules; live route estimates are not available.
- ${endpointRule}
- Set overnightArea to one of these exact area names: ${allowedOvernightAreas.join(', ')}. Choose a sensible overnight base for each day, including the final day.
- Use realistic 24-hour HH:MM start times, respecting typical visit durations and the requested start time. Do not schedule before the daily start time.
- Tips must be brief and grounded in the supplied context. Do not invent ticket prices, schedules, or guaranteed experiences.
- Return a concise summary and 3 to 5 general practical tips.

Before returning a viable plan, privately verify the day count is exactly ${days}, every normal day has ${minStopsPerDay}–4 distinct valid stops, any below-minimum day is a genuine long regional transfer with a clear origin-to-destination travelNote, no stop ID is repeated, all required areas and must-visits appear, the arrival and departure rules are followed, all overnightArea values are allowed, and all stop times and tips are valid. If those requirements cannot be met realistically, return the not_viable response instead.`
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
const availablePlaces = keralaTripDestination.places.filter((place) => !place.locationPending).map((place) => (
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
- Use only available place IDs, use each place at most once, keep every must-visit place, and include at least one place from each required area. Each day can have at most 4 attraction stops.
- ${preferences.requiredRegionIds.length
    ? 'Arrival and departure areas are transit preferences, not mandatory sightseeing areas. Keep the existing selected areas and favorite places unless the traveler explicitly requests a change.'
    : `If Day 1 has attraction stops, at least one must be in ${areaNames.get(preferences.startArea)}. If Day ${itinerary.days} has attraction stops, at least one must be in ${areaNames.get(preferences.endArea)}. These are the trip's existing arrival and departure area preferences; do not change them.`}
- A day may have no attraction stops only when it is a transfer or departure day and its travelNote explains the plan. Keep at least one attraction stop somewhere in the full trip.
- For an airport arrival or departure, describe the transfer in that day's travelNote; an airport is not an attraction stop and does not satisfy an attraction-area requirement. If the traveler requests an airport outside the selected departure area, account for the transfer without pretending the airport is in that area. Do not invent an airport attraction ID, flight number, departure time, route duration, or fare. Recommend confirming airport and airline details.
- Set overnightArea to one of these exact area names: ${keralaPlanningAreas.map((area) => area.name).join(', ')}. Use an empty string only for a transfer-only day when the traveler leaves and will not stay overnight.
- Use realistic 24-hour HH:MM start times for attraction stops. Keep tips short and grounded in the supplied context.
- Return a concise summary and 3 to 5 general practical tips.`
}

export function validateItinerary(raw, { destination, placeIds, days }) {
  if (!raw || typeof raw.summary !== 'string' || !Array.isArray(raw.days) || !Array.isArray(raw.tips)) return null
  if (raw.days.length !== days) return null
  const stayAreas = new Set(hotels
    .filter((hotel) => hotel.destination === destination.id)
    .map((hotel) => hotel.area))
  if (!stayAreas.size) destination.places.forEach((place) => stayAreas.add(place.group))
  const seen = new Set()
  const clean = (value, max) => String(value ?? '').slice(0, max)

  const outDays = []
  for (const day of raw.days) {
    if (!day || !Array.isArray(day.stops) || !stayAreas.has(day.overnightArea)) return null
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
    outDays.push({ theme: clean(day.theme, 80), overnightArea: day.overnightArea, stops })
  }
  if (seen.size !== placeIds.length) return null

  return {
    summary: clean(raw.summary, 400),
    days: outDays,
    tips: raw.tips.slice(0, 6).map((tip) => clean(tip, 200)),
  }
}

const MIN_LONG_TRANSFER_KM = 80

function distanceBetweenRegionsKm(from, to) {
  const radians = (degrees) => degrees * Math.PI / 180
  const latDelta = radians(to.lat - from.lat)
  const lngDelta = radians(to.lng - from.lng)
  const arc = Math.sin(latDelta / 2) ** 2 +
    Math.cos(radians(from.lat)) * Math.cos(radians(to.lat)) * Math.sin(lngDelta / 2) ** 2
  return 6371 * 2 * Math.atan2(Math.sqrt(arc), Math.sqrt(1 - arc))
}

function hasExplainedLongTransfer(dayIndex, day, previousDays, startAreaId, placeById, regionCenters, areaIdByName) {
  const note = day.travelNote.trim().toLowerCase()
  if (!/(transfer|drive|journey|road|route|travel)/.test(note)) return false

  const previousDay = previousDays.at(-1)
  const fromRegions = dayIndex === 0
    ? [startAreaId]
    : [
      ...(previousDay?.stops || []).map((stop) => placeById.get(stop.placeId)?.regionId),
      areaIdByName.get(previousDay?.overnightArea),
    ]
  const toRegions = [
    ...day.stops.map((stop) => placeById.get(stop.placeId)?.regionId),
    areaIdByName.get(day.overnightArea),
  ]
  const regionNames = new Map(keralaPlanningAreas.map((area) => [area.id, area.name.toLowerCase()]))

  return fromRegions.some((fromId) => toRegions.some((toId) => {
    const from = regionCenters.get(fromId)
    const to = regionCenters.get(toId)
    const fromName = regionNames.get(fromId)
    const toName = regionNames.get(toId)
    return fromId && toId && fromId !== toId && from && to &&
      note.includes(fromName) && note.includes(toName) &&
      distanceBetweenRegionsKm(from, to) >= MIN_LONG_TRANSFER_KM
  }))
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
  const areaIdByName = new Map(keralaPlanningAreas.map((area) => [area.name, area.id]))
  const regionPoints = new Map()
  for (const place of places) {
    if (!Number.isFinite(place.lat) || !Number.isFinite(place.lng)) continue
    const points = regionPoints.get(place.regionId) || []
    points.push(place)
    regionPoints.set(place.regionId, points)
  }
  if (!regionPoints.has(startAreaId)) {
    const arrivalPlaces = keralaTripDestination.places.filter((place) => place.regionId === startAreaId && Number.isFinite(place.lat) && Number.isFinite(place.lng))
    if (arrivalPlaces.length) regionPoints.set(startAreaId, arrivalPlaces)
  }
  const regionCenters = new Map([...regionPoints].map(([regionId, points]) => [
    regionId,
    {
      lat: points.reduce((sum, place) => sum + place.lat, 0) / points.length,
      lng: points.reduce((sum, place) => sum + place.lng, 0) / points.length,
    },
  ]))
  const seenPlaces = new Set()
  const seenRegions = new Set()
  const clean = (value, max) => String(value ?? '').slice(0, max)
  const cleanDays = []

  for (const [dayIndex, day] of raw.days.entries()) {
    if (!day || !Array.isArray(day.stops) || day.stops.length > 4 ||
      typeof day.theme !== 'string' || !day.theme.trim() ||
      typeof day.travelNote !== 'string' ||
      typeof day.overnightArea !== 'string' ||
      (!areaNames.has(day.overnightArea) && !(allowEmptyDays && day.stops.length === 0 && day.overnightArea === ''))) return null
    if (!allowEmptyDays && requiredRegionIds.length && !requiredRegionIds.includes(areaIdByName.get(day.overnightArea))) return null

    const arrivalPoint = day.arrivalPoint == null ? null : normalizeArrivalPoint(day.arrivalPoint)
    if (day.arrivalPoint != null && !arrivalPoint) return null
    const endPoint = day.endPoint == null ? null : normalizeArrivalPoint(day.endPoint)
    if (day.endPoint != null && !endPoint) return null
    const travelNote = clean(day.travelNote, 240)
    if (day.stops.length === 0 && !travelNote.trim()) return null
    const stops = []
    for (const stop of day.stops) {
      const place = placeById.get(stop?.placeId)
      if (!place || seenPlaces.has(place.id) ||
        (!allowEmptyDays && requiredRegionIds.length && !requiredRegionIds.includes(place.regionId)) ||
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

    if (!allowEmptyDays && day.stops.length < minStopsPerDay &&
      !hasExplainedLongTransfer(dayIndex, { ...day, travelNote }, cleanDays, startAreaId, placeById, regionCenters, areaIdByName)) return null

    const dayRegions = new Set(stops.map(({ placeId }) => placeById.get(placeId).regionId))
    if (!requiredRegionIds.length && stops.length && dayIndex === 0 && !dayRegions.has(startAreaId)) return null
    if (!requiredRegionIds.length && stops.length && dayIndex === days - 1 && !dayRegions.has(endAreaId)) return null

    cleanDays.push({
      theme: clean(day.theme, 80),
      travelNote,
      overnightArea: day.overnightArea,
      ...(arrivalPoint ? { arrivalPoint } : {}),
      ...(endPoint ? { endPoint } : {}),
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
