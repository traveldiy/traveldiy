import { sanitizeStayChoice, sanitizeStayState } from './savedPlan.js'
import { keralaInterests, keralaPlanningAreas } from './keralaPlaces.js'
import { normalizeArrivalPoint } from './arrivalPoint.js'

const diets = new Set(['ANY', 'VEGETARIAN', 'PURE_VEGETARIAN', 'VEGAN'])
const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/
const restaurantSearchTerms = {
  ANY: 'restaurants',
  VEGETARIAN: 'vegetarian restaurants',
  PURE_VEGETARIAN: 'pure vegetarian restaurants',
  VEGAN: 'vegan restaurants',
}

function isIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function scheduleFromDraft(draft) {
  return draft.map((day, index) => ({
    label: typeof day.label === 'string' && day.label ? day.label : `Day ${index + 1}`,
    theme: typeof day.theme === 'string' ? day.theme.slice(0, 120) : '',
    travelNote: typeof day.travelNote === 'string' ? day.travelNote.slice(0, 240) : '',
    overnightArea: typeof day.overnightArea === 'string' ? day.overnightArea.slice(0, 80) : '',
    ...(day.arrivalPoint ? { arrivalPoint: day.arrivalPoint } : {}),
    ...(day.endPoint ? { endPoint: day.endPoint } : {}),
    stops: day.places.map((place) => ({
      placeId: place.id,
      startTime: typeof day.stopInfo?.[place.id]?.startTime === 'string' ? day.stopInfo[place.id].startTime : '',
      tip: typeof day.stopInfo?.[place.id]?.tip === 'string' ? day.stopInfo[place.id].tip.slice(0, 500) : '',
    })),
  }))
}

export function normalizeWorkingItinerary(value, destination) {
  if (!value || typeof value !== 'object' || value.version !== 1 || value.destinationId !== destination.id ||
    !isIsoDate(value.startDate) || !timePattern.test(value.startTime) ||
    !Array.isArray(value.schedule) || value.schedule.length < 1 || value.schedule.length > 14 ||
    value.days !== value.schedule.length) return null

  const knownPlaces = new Map(destination.places.filter((place) => !place.locationPending).map((place) => [place.id, place]))
  const seen = new Set()
  const schedule = []
  for (const [index, day] of value.schedule.entries()) {
    if (!day || !Array.isArray(day.stops)) return null
    const arrivalPoint = day.arrivalPoint == null ? null : normalizeArrivalPoint(day.arrivalPoint)
    if (day.arrivalPoint != null && !arrivalPoint) return null
    const endPoint = day.endPoint == null ? null : normalizeArrivalPoint(day.endPoint)
    if (day.endPoint != null && !endPoint) return null
    const stops = []
    for (const stop of day.stops) {
      if (!stop || typeof stop.placeId !== 'string' || !knownPlaces.has(stop.placeId) || seen.has(stop.placeId)) return null
      seen.add(stop.placeId)
      stops.push({
        placeId: stop.placeId,
        startTime: typeof stop.startTime === 'string' && timePattern.test(stop.startTime) ? stop.startTime : '',
        tip: typeof stop.tip === 'string' ? stop.tip.slice(0, 500) : '',
      })
    }
    schedule.push({
      label: typeof day.label === 'string' && day.label ? day.label.slice(0, 120) : `Day ${index + 1}`,
      theme: typeof day.theme === 'string' ? day.theme.slice(0, 120) : '',
      travelNote: typeof day.travelNote === 'string' ? day.travelNote.slice(0, 240) : '',
      overnightArea: typeof day.overnightArea === 'string' ? day.overnightArea.slice(0, 80) : '',
      ...(arrivalPoint ? { arrivalPoint } : {}),
      ...(endPoint ? { endPoint } : {}),
      stops,
    })
  }

  if (!seen.size) return null
  const placeIds = [...seen]
  if (Array.isArray(value.placeIds) &&
    (value.placeIds.length !== placeIds.length || value.placeIds.some((id) => !seen.has(id)))) return null

  const travelers = Number.isInteger(value.travelers) && value.travelers >= 1 && value.travelers <= 30 ? value.travelers : 2
  const stayState = sanitizeStayState(value.stayState) || { stays: [], assignments: [] }
  const stayChoice = sanitizeStayChoice(value.stayChoice) || { mode: 'need', tier: '4-star', own: null }
  const aiExtra = value.aiExtra && typeof value.aiExtra === 'object'
    ? {
      summary: typeof value.aiExtra.summary === 'string' ? value.aiExtra.summary.slice(0, 1000) : '',
      tips: Array.isArray(value.aiExtra.tips) ? value.aiExtra.tips.filter((tip) => typeof tip === 'string').slice(0, 10) : [],
    }
    : null
  let tripPreferences = null
  if (destination.id === 'kerala' && value.tripPreferences && typeof value.tripPreferences === 'object') {
    const requiredRegionIds = Array.isArray(value.tripPreferences.requiredRegionIds)
      ? [...new Set(value.tripPreferences.requiredRegionIds.filter((id) => keralaPlanningAreas.some((area) => area.id === id)))]
      : []
    tripPreferences = {
      interests: Array.isArray(value.tripPreferences.interests)
        ? [...new Set(value.tripPreferences.interests.filter((id) => keralaInterests.some((interest) => interest.id === id)))]
        : [],
      requiredRegionIds,
      mustVisitPlaceIds: Array.isArray(value.tripPreferences.mustVisitPlaceIds)
        ? [...new Set(value.tripPreferences.mustVisitPlaceIds.filter((id) => {
          const place = knownPlaces.get(id)
          return place && requiredRegionIds.includes(place.regionId)
        }))]
        : [],
      pace: ['relaxed', 'balanced', 'packed'].includes(value.tripPreferences.pace) ? value.tripPreferences.pace : 'balanced',
      startArea: keralaPlanningAreas.some((area) => area.id === value.tripPreferences.startArea) ? value.tripPreferences.startArea : 'kochi',
      endArea: keralaPlanningAreas.some((area) => area.id === value.tripPreferences.endArea) ? value.tripPreferences.endArea : 'trivandrum',
    }
  }

  return {
    version: 1,
    destinationId: destination.id,
    tripKey: typeof value.tripKey === 'string' ? value.tripKey.slice(0, 300) : `${destination.id}:${value.startDate}:${placeIds.join(',')}`,
    savedTripId: typeof value.savedTripId === 'string' ? value.savedTripId : null,
    startDate: value.startDate,
    startTime: value.startTime,
    days: schedule.length,
    travelers,
    transport: value.transport === 'TRANSIT' ? 'TRANSIT' : 'DRIVE',
    dietPreference: diets.has(value.dietPreference) ? value.dietPreference : 'ANY',
    placeIds,
    schedule,
    tripPreferences,
    stayChoice,
    stayState,
    aiExtra,
    completedPlaceIds: Array.isArray(value.completedPlaceIds)
      ? [...new Set(value.completedPlaceIds.filter((id) => seen.has(id)))]
      : [],
  }
}

export function restoreSavedItinerary(value, tripId, destination) {
  if (!value || typeof value !== 'object' || value.destinationId !== destination.id ||
    typeof tripId !== 'string' || !tripId || !value.workingItinerary ||
    typeof value.workingItinerary !== 'object' || Array.isArray(value.workingItinerary)) return null

  return normalizeWorkingItinerary({ ...value.workingItinerary, savedTripId: tripId }, destination)
}

export function workingItineraryStorageKey(destinationId) {
  return `traveldiy:working-itinerary:${destinationId}`
}

function plannerReturnStorageKey(destinationId) {
  return `traveldiy:planner-return:${destinationId}`
}

const keralaPlannerDraftKey = 'traveldiy:kerala-planner-draft'
const keralaFavoritePlacesKey = 'traveldiy:kerala-favorite-places'

export function readWorkingItinerary(destinationId) {
  const value = window.localStorage.getItem(workingItineraryStorageKey(destinationId))
  return value ? JSON.parse(value) : null
}

export function writeWorkingItinerary(destinationId, value) {
  window.localStorage.setItem(workingItineraryStorageKey(destinationId), JSON.stringify(value))
}

export function readPlannerReturn(destinationId) {
  const key = plannerReturnStorageKey(destinationId)
  const value = window.localStorage.getItem(key)
  if (value) window.localStorage.removeItem(key)
  return value ? JSON.parse(value) : null
}

export function writePlannerReturn(destinationId, value) {
  window.localStorage.setItem(plannerReturnStorageKey(destinationId), JSON.stringify(value))
}

export function readKeralaPlannerDraft() {
  const value = window.localStorage.getItem(keralaPlannerDraftKey)
  if (!value) return null
  const plannerDraft = JSON.parse(value)
  window.localStorage.removeItem(keralaPlannerDraftKey)
  return plannerDraft
}

export function writeKeralaPlannerDraft(value) {
  window.localStorage.setItem(keralaPlannerDraftKey, JSON.stringify(value))
}

export function readKeralaFavoritePlaceIds() {
  const value = window.localStorage.getItem(keralaFavoritePlacesKey)
  if (value === null) return null
  const placeIds = JSON.parse(value)
  if (!Array.isArray(placeIds)) throw new TypeError('Saved Kerala favorites are invalid.')
  return [...new Set(placeIds.filter((placeId) => typeof placeId === 'string'))]
}

export function writeKeralaFavoritePlaceIds(placeIds) {
  if (!Array.isArray(placeIds) || placeIds.some((placeId) => typeof placeId !== 'string')) {
    throw new TypeError('Kerala favorites must be an array of place IDs.')
  }
  window.localStorage.setItem(keralaFavoritePlacesKey, JSON.stringify([...new Set(placeIds)]))
}

export function mapsDirectionsUrl(point, transport = 'DRIVE', origin = null) {
  if (!point || !Number.isFinite(point.lat) || !Number.isFinite(point.lng)) return null
  const params = new URLSearchParams({
    api: '1',
    destination: `${point.lat},${point.lng}`,
    travelmode: transport === 'TRANSIT' ? 'transit' : 'driving',
  })
  if (origin && Number.isFinite(origin.lat) && Number.isFinite(origin.lng)) params.set('origin', `${origin.lat},${origin.lng}`)
  return `https://www.google.com/maps/dir/?${params}`
}

export function mapsRestaurantSearchUrl(dietPreference) {
  const query = restaurantSearchTerms[dietPreference] || restaurantSearchTerms.ANY
  const params = new URLSearchParams({ api: '1', query: `${query} near me` })
  return `https://www.google.com/maps/search/?${params}`
}
