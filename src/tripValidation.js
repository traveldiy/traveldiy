export function isValidSavedTrip(trip, destination, currencies, dietOptions) {
  if (!Array.isArray(trip.placeIds) || !trip.placeIds.length) return false
  const placeIds = new Set(trip.placeIds)
  const knownIds = new Set(destination.places.map((place) => place.id))
  if (placeIds.size !== trip.placeIds.length || [...placeIds].some((id) => !knownIds.has(id))) return false

  if (typeof trip.startDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(trip.startDate)) return false
  const date = new Date(`${trip.startDate}T12:00:00`)
  if (Number.isNaN(date.getTime()) || date.getFullYear() !== Number(trip.startDate.slice(0, 4)) ||
    date.getMonth() + 1 !== Number(trip.startDate.slice(5, 7)) ||
    date.getDate() !== Number(trip.startDate.slice(8, 10))) return false

  return typeof trip.startTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(trip.startTime) &&
    Number.isInteger(trip.days) && trip.days >= 1 && trip.days <= 14 &&
    Number.isInteger(trip.travelers) && trip.travelers >= 1 && trip.travelers <= 30 &&
    typeof trip.budget === 'number' && Number.isFinite(trip.budget) && trip.budget >= 1 &&
    currencies.includes(trip.currency) &&
    ['DRIVE', 'TRANSIT'].includes(trip.transport) &&
    dietOptions.some((option) => option.value === trip.dietPreference)
}
