import { keralaTripDestination } from '../src/destinations.js'
import { keralaInterests, keralaPlanningAreas } from '../src/keralaPlaces.js'
import { normalizeArrivalPoint } from '../src/arrivalPoint.js'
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
  if (requiredRegionIds.some((id) => !areaIds.has(id))) {
    throw new ApiError(400, 'Choose valid must-visit areas.')
  }
  if (requiredRegionIds.length > days) {
    throw new ApiError(422, `This plan is not viable for ${days} day${days === 1 ? '' : 's'} because ${requiredRegionIds.length} must-visit areas require at least one day each. Add days or choose fewer must-visit areas.`)
  }
  if (mustVisitPlaceIds.some((id) => {
    const place = placesById.get(id)
    return !place || !requiredRegionIds.includes(place.regionId)
  })) {
    throw new ApiError(400, 'Choose valid must-visit places from your selected areas.')
  }
  if (mustVisitPlaceIds.some((id) => placesById.get(id).locationPending)) {
    throw new ApiError(422, 'A selected place needs a verified map location before it can be added to an itinerary.')
  }
  if (mustVisitPlaceIds.length > days * 4) {
    throw new ApiError(422, `This plan is not viable for ${days} day${days === 1 ? '' : 's'} because ${mustVisitPlaceIds.length} must-visit places exceed the daily stop limit. Add days or choose fewer must-visit places.`)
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

  const matchingPlaces = keralaTripDestination.places.filter((place) => !place.locationPending &&
    (!place.manualSelectionOnly || mustVisitPlaceIds.includes(place.id)) &&
    (requiredRegionIds.length
      ? requiredRegionIds.includes(place.regionId)
      : place.interests.some((interest) => interests.includes(interest)) ||
        [body.startArea, body.endArea].includes(place.regionId)))
  if (matchingPlaces.length < days) {
    if (requiredRegionIds.length) {
      throw new ApiError(422, 'There are not enough available places in your selected areas for every trip day. Choose fewer days or add another area.')
    }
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

export function parseKeralaItineraryEditRequest(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ApiError(400, 'Request body must be a JSON object.')
  }
  const request = typeof body.request === 'string' ? body.request.trim() : ''
  const action = body.action && typeof body.action === 'object' && !Array.isArray(body.action) ? body.action : null
  if (!action && (!request || request.length > 1000)) throw new ApiError(400, 'Describe the itinerary change in 1,000 characters or fewer.')

  const raw = body.itinerary
  const days = Number(raw?.days)
  const travelers = Number(raw?.travelers)
  const parsedStartDate = /^\d{4}-\d{2}-\d{2}$/.test(raw?.startDate || '')
    ? new Date(`${raw.startDate}T00:00:00.000Z`)
    : null
  if (raw?.version !== 1 || raw.destinationId !== 'kerala' ||
    !Number.isInteger(days) || days < 1 || days > 14 ||
    !Array.isArray(raw.schedule) || raw.schedule.length !== days ||
    !parsedStartDate || Number.isNaN(parsedStartDate.getTime()) || parsedStartDate.toISOString().slice(0, 10) !== raw.startDate ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(raw.startTime) ||
    !Number.isInteger(travelers) || travelers < 1 || travelers > 30 ||
    !['DRIVE', 'TRANSIT'].includes(raw.transport) ||
    !['ANY', 'VEGETARIAN', 'PURE_VEGETARIAN', 'VEGAN'].includes(raw.dietPreference)) {
    throw new ApiError(400, 'The current itinerary is not valid. Rebuild it and try again.')
  }

  const areaIds = new Set(keralaPlanningAreas.map((area) => area.id))
  const areaNames = new Set(keralaPlanningAreas.map((area) => area.name))
  const interestIds = new Set(keralaInterests.map((interest) => interest.id))
  const placesById = new Map(keralaTripDestination.places.map((place) => [place.id, place]))
  const preferences = raw.tripPreferences && typeof raw.tripPreferences === 'object'
    ? raw.tripPreferences
    : {}
  const requiredRegionIds = Array.isArray(preferences.requiredRegionIds)
    ? [...new Set(preferences.requiredRegionIds)]
    : []
  const mustVisitPlaceIds = Array.isArray(preferences.mustVisitPlaceIds)
    ? [...new Set(preferences.mustVisitPlaceIds)]
    : []
  const interests = Array.isArray(preferences.interests) ? [...new Set(preferences.interests)] : []
  const startArea = preferences.startArea
  const endArea = preferences.endArea
  if (requiredRegionIds.length > days || requiredRegionIds.some((id) => !areaIds.has(id)) ||
    interests.some((id) => !interestIds.has(id)) ||
    mustVisitPlaceIds.some((id) => {
      const place = placesById.get(id)
      return !place || place.locationPending || !requiredRegionIds.includes(place.regionId)
    }) ||
    mustVisitPlaceIds.length > days * 4 ||
    !areaIds.has(startArea) || !areaIds.has(endArea) ||
    !['relaxed', 'balanced', 'packed'].includes(preferences.pace)) {
    throw new ApiError(400, 'The current itinerary preferences are not valid. Rebuild it and try again.')
  }

  const seenPlaceIds = new Set()
  const schedule = raw.schedule.map((day) => {
    if (!day || !Array.isArray(day.stops) || day.stops.length > 4 ||
      typeof day.theme !== 'string' || !day.theme.trim() ||
      typeof day.travelNote !== 'string' || day.travelNote.length > 240 ||
      typeof day.overnightArea !== 'string') {
      throw new ApiError(400, 'The current itinerary contains an invalid day. Rebuild it and try again.')
    }
    if (day.overnightArea && !areaNames.has(day.overnightArea)) {
      throw new ApiError(400, 'The current itinerary contains an invalid overnight area. Rebuild it and try again.')
    }
    if (!day.stops.length && !day.travelNote.trim()) {
      throw new ApiError(400, 'A transfer-only day needs a travel note before it can be edited.')
    }
    if (day.stops.length && !areaNames.has(day.overnightArea)) {
      throw new ApiError(400, 'The current itinerary contains an invalid overnight area. Rebuild it and try again.')
    }
    const arrivalPoint = day.arrivalPoint == null ? null : normalizeArrivalPoint(day.arrivalPoint)
    if (day.arrivalPoint != null && !arrivalPoint) throw new ApiError(400, 'The arrival location is invalid. Choose it again.')
    const endPoint = day.endPoint == null ? null : normalizeArrivalPoint(day.endPoint)
    if (day.endPoint != null && !endPoint) throw new ApiError(400, 'The final destination is invalid. Choose it again.')

    return {
      label: typeof day.label === 'string' ? day.label.slice(0, 120) : '',
      theme: day.theme.slice(0, 120),
      travelNote: day.travelNote,
      overnightArea: day.overnightArea,
      ...(arrivalPoint ? { arrivalPoint } : {}),
      ...(endPoint ? { endPoint } : {}),
      stops: day.stops.map((stop) => {
        const place = placesById.get(stop?.placeId)
        if (!place || place.locationPending || seenPlaceIds.has(place.id) ||
          (stop.startTime !== '' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(stop.startTime))) {
          throw new ApiError(400, 'The current itinerary contains an invalid or repeated place. Rebuild it and try again.')
        }
        seenPlaceIds.add(place.id)
        return {
          placeId: place.id,
          startTime: stop.startTime,
          tip: typeof stop.tip === 'string' ? stop.tip.slice(0, 240) : '',
        }
      }),
    }
  })

  if (!seenPlaceIds.size || mustVisitPlaceIds.some((id) => !seenPlaceIds.has(id))) {
    throw new ApiError(400, 'The current itinerary is missing selected places. Rebuild it and try again.')
  }

  return {
    request,
    action,
    itinerary: {
      startDate: raw.startDate,
      startTime: raw.startTime,
      days,
      travelers,
      transport: raw.transport,
      dietPreference: raw.dietPreference,
      schedule,
      tripPreferences: {
        interests,
        requiredRegionIds,
        mustVisitPlaceIds,
        pace: preferences.pace,
        startArea,
        endArea,
      },
    },
  }
}
