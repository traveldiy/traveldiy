import { keralaTripDestination } from '../src/destinations.js'
import { keralaInterests, keralaPlanningAreas } from '../src/keralaPlaces.js'
import { ApiError } from './stays.js'

export function parseKeralaPlanRequest(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ApiError(400, 'Request body must be a JSON object.')
  }
  const days = Number(body.days)
  const travelers = Number(body.travelers)
  const startDate = body.startDate
  const interests = Array.isArray(body.interests) ? [...new Set(body.interests)] : []
  const requiredRegionIds = Array.isArray(body.requiredRegionIds) ? [...new Set(body.requiredRegionIds)] : []
  if (body.mustVisitPlaceIds != null && !Array.isArray(body.mustVisitPlaceIds)) {
    throw new ApiError(400, 'Choose valid places to include in your itinerary.')
  }
  const mustVisitPlaceIds = Array.isArray(body.mustVisitPlaceIds) ? [...new Set(body.mustVisitPlaceIds)] : []
  const areaIds = new Set(keralaPlanningAreas.map((area) => area.id))
  const interestIds = new Set(keralaInterests.map((interest) => interest.id))
  const placesById = new Map(keralaTripDestination.places.map((place) => [place.id, place]))

  if (!Number.isInteger(days) || days < 1 || days > 14) throw new ApiError(400, 'Trip length must be between 1 and 14 days.')
  if (!Number.isInteger(travelers) || travelers < 1 || travelers > 30) throw new ApiError(400, 'Travelers must be between 1 and 30.')
  const parsedStartDate = /^\d{4}-\d{2}-\d{2}$/.test(startDate || '')
    ? new Date(`${startDate}T00:00:00.000Z`)
    : null
  if (!parsedStartDate || Number.isNaN(parsedStartDate.getTime()) || parsedStartDate.toISOString().slice(0, 10) !== startDate) {
    throw new ApiError(400, 'Choose a valid trip start date.')
  }
  if (!interests.length || interests.some((interest) => !interestIds.has(interest))) {
    throw new ApiError(400, 'Choose at least one valid trip interest.')
  }
  if (requiredRegionIds.length > days || requiredRegionIds.some((id) => !areaIds.has(id))) {
    throw new ApiError(400, 'Choose valid must-visit areas and allow at least one day per area.')
  }
  if (mustVisitPlaceIds.length > days * 4 || mustVisitPlaceIds.some((id) => {
    const place = placesById.get(id)
    return !place || !requiredRegionIds.includes(place.regionId)
  })) {
    throw new ApiError(400, 'Choose valid must-visit places from your selected areas and allow enough time for them.')
  }
  if (!areaIds.has(body.startArea) || !areaIds.has(body.endArea)) {
    throw new ApiError(400, 'Choose valid arrival and departure areas.')
  }
  if (!['relaxed', 'balanced', 'packed'].includes(body.pace)) throw new ApiError(400, 'Choose a valid trip pace.')
  if (!['DRIVE', 'TRANSIT'].includes(body.transport)) throw new ApiError(400, 'Transport is not valid.')
  if (!['ANY', 'VEGETARIAN', 'PURE_VEGETARIAN', 'VEGAN'].includes(body.dietPreference)) {
    throw new ApiError(400, 'Food preference is not valid.')
  }
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(body.startTime)) throw new ApiError(400, 'Start time is not valid.')

  const routeAreaIds = [body.startArea, body.endArea]
  const matchingPlaces = keralaTripDestination.places.filter((place) => (
    place.interests.some((interest) => interests.includes(interest)) ||
    requiredRegionIds.includes(place.regionId) ||
    routeAreaIds.includes(place.regionId) ||
    mustVisitPlaceIds.includes(place.id)
  ))
  if (matchingPlaces.length < days) {
    throw new ApiError(400, 'There are not enough matching places for every trip day. Add interests or choose fewer days.')
  }

  return {
    places: matchingPlaces,
    placeIds: matchingPlaces.map((place) => place.id),
    days,
    minStopsPerDay: matchingPlaces.length >= days * 2 ? 2 : 1,
    travelers,
    transport: body.transport,
    dietPreference: body.dietPreference,
    startTime: body.startTime,
    startDate,
    interests,
    pace: body.pace,
    mustVisitPlaceIds,
    startArea: keralaPlanningAreas.find((area) => area.id === body.startArea).name,
    endArea: keralaPlanningAreas.find((area) => area.id === body.endArea).name,
    startAreaId: body.startArea,
    endAreaId: body.endArea,
    requiredRegionIds,
  }
}
