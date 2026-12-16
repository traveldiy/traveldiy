import { destinations } from './destinations.js'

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
