import { destinations } from './destinations.js'

export const MAX_SAVED_TRIPS = 5
export const SAVED_TRIP_LIMIT_MESSAGE = `You've reached the limit of ${MAX_SAVED_TRIPS} saved trips. Delete a trip from My Trips before saving another.`

export function savedTripHref(trip) {
  if (!trip || typeof trip.id !== 'string' || !trip.id || typeof trip.destinationId !== 'string') return null
  const tripId = encodeURIComponent(trip.id)

  if (trip.destinationId === 'kerala') {
    return trip.workingItinerary && typeof trip.workingItinerary === 'object'
      ? `#/itinerary/kerala?tripId=${tripId}`
      : null
  }
  if (!destinations.some((destination) => destination.id === trip.destinationId)) return null
  return `#/plan/${encodeURIComponent(trip.destinationId)}?tripId=${tripId}`
}
