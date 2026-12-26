import { destinations } from '../src/destinations.js'
import { hotels, typicalNightlyUsd } from '../src/hotels.js'
import { estimateTrip, stayAdvice } from './estimate.js'
import { exchangeRates, fuelPrice, geocode, roadMatrix, searchPlaces, fuzzyPlaces, searchLodgingsNear } from './external.js'
import { keralaPlanningAreas } from '../src/keralaPlaces.js'

export class ApiError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

const COUNTRY = { kochi: 'in', bali: 'id', kerala: 'in' }
const BOUNDS = {
  kochi: { lat: [9.4, 10.5], lng: [75.9, 76.8] },
  bali: { lat: [-8.95, -8.0], lng: [114.4, 115.8] },
  kerala: { lat: [8.0, 12.9], lng: [74.5, 77.5] },
}
const TIERS = ['5-star', '4-star', '3-star', 'hostel']
const MAX_DAYS = 14

function findDestination(id) {
  const destination = destinations.find((item) => item.id === id)
  if (!destination) throw new ApiError(400, 'Unknown destination.')
  return destination
}

function pickPlaces(destination, placeIds) {
  if (!Array.isArray(placeIds) || !placeIds.length || placeIds.length > 30) throw new ApiError(400, 'Choose at least one valid place.')
  const places = [...new Set(placeIds)].map((id) => destination.places.find((place) => place.id === id))
  if (places.some((place) => !place)) throw new ApiError(400, 'Choose at least one valid place.')
  if (places.some((place) => place.locationPending)) throw new ApiError(422, 'A selected place needs a verified map location before it can be used for planning.')
  return places
}

const toPoint = (item, extra = {}) => ({ ...item, ...extra })

export function stayCandidatesFor(destinationId, tier, overnightArea) {
  const tierCandidates = hotels.filter((hotel) => hotel.destination === destinationId && hotel.tier === tier)
  const areaCandidates = overnightArea ? tierCandidates.filter((hotel) => hotel.area === overnightArea) : tierCandidates
  return {
    candidates: areaCandidates.length ? areaCandidates : tierCandidates,
    areaMatched: !overnightArea || areaCandidates.length > 0,
  }
}

function matrixRouter(points, matrix) {
  const index = new Map(points.map((point, position) => [point.key, position]))
  return (a, b) => {
    const from = index.get(a.key)
    const to = index.get(b.key)
    return { km: matrix.km[from][to], minutes: matrix.minutes[from][to] }
  }
}

async function liveRates() {
  try {
    return await exchangeRates()
  } catch (error) {
    console.error('Exchange rate lookup failed', error.message)
    return null
  }
}

function usdToLocal(range, rates, currency) {
  const rate = rates?.rates[currency]
  return rate ? { low: Math.round(range.low * rate), high: Math.round(range.high * rate), currency } : null
}

function nightlyUsd(hotel) {
  if (hotel.approxNightlyPriceUsd) return { range: hotel.approxNightlyPriceUsd, basis: 'hotel' }
  const typical = typicalNightlyUsd[`${hotel.destination}:${hotel.area}:${hotel.tier}`]
  return typical ? { range: typical, basis: 'typical' } : null
}

function publicHotel(hotel, rates, currency, extra = {}) {
  const price = nightlyUsd(hotel)
  return {
    id: hotel.id, name: hotel.name, area: hotel.area, tier: hotel.tier, lat: hotel.lat, lng: hotel.lng,
    website: hotel.website, mapsUrl: hotel.mapsUrl, oneLine: hotel.oneLine,
    nightly: price && usdToLocal(price.range, rates, currency),
    priceBasis: price?.basis,
    priceSource: price?.basis === 'hotel' ? hotel.priceSource : undefined,
    ...extra,
  }
}

export async function recommendStays(body) {
  const destination = findDestination(body.destinationId)
  if (!TIERS.includes(body.tier)) throw new ApiError(400, 'Choose a stay type.')
  const stayAreas = [...new Set(hotels.filter((hotel) => hotel.destination === destination.id).map((hotel) => hotel.area))]
  if (body.overnightArea !== undefined && !stayAreas.includes(body.overnightArea)) {
    throw new ApiError(400, 'Choose a valid overnight area.')
  }
  const places = pickPlaces(destination, body.placeIds).map((place) => toPoint(place, { key: place.id }))
  const { candidates: stayCandidates, areaMatched } = stayCandidatesFor(destination.id, body.tier, body.overnightArea)
  const candidates = stayCandidates.map((hotel) => toPoint(hotel, { key: hotel.id }))
  if (!candidates.length) return { hotels: [], currency: destination.localCurrency, areaMatched }

  const points = [...candidates, ...places]
  const route = matrixRouter(points, await roadMatrix(points))
  const rates = await liveRates()

  const ranked = candidates.map((hotel) => {
    const legs = places.map((place) => route(hotel, place))
    return {
      hotel,
      averageMinutes: legs.reduce((sum, leg) => sum + leg.minutes, 0) / legs.length,
      farthestKm: Math.max(...legs.map((leg) => leg.km)),
      farthestMinutes: Math.max(...legs.map((leg) => leg.minutes)),
    }
  }).sort((a, b) => a.averageMinutes - b.averageMinutes).slice(0, 4)

  return {
    currency: destination.localCurrency,
    areaMatched,
    hotels: ranked.map((entry) => publicHotel(entry.hotel, rates, destination.localCurrency, {
      averageMinutes: Math.round(entry.averageMinutes),
      farthestKm: Math.round(entry.farthestKm * 10) / 10,
      farthestMinutes: Math.round(entry.farthestMinutes),
    })),
  }
}

function distanceKm(a, b) {
  const rad = Math.PI / 180
  const lat = (b.lat - a.lat) * rad
  const lng = (b.lng - a.lng) * rad
  const h = Math.sin(lat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(lng / 2) ** 2
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)))
}

export function rankNightStays(stays, lastPlace, nextPlace, limit = 6) {
  const ranked = stays.map((stay, index) => ({
    stay,
    index,
    score: (lastPlace ? distanceKm(lastPlace, stay) : 0) + (nextPlace ? 0.4 * distanceKm(stay, nextPlace) : 0),
  }))
  ranked.sort((a, b) => a.score - b.score || a.index - b.index)
  const result = []
  for (const { stay } of ranked) {
    if (!result.some((item) => distanceKm(item, stay) < 0.05 && item.name.toLowerCase() === stay.name.toLowerCase())) result.push(stay)
    if (result.length === limit) break
  }
  return result
}

export async function recommendNightStays(body) {
  if (body.destinationId !== 'kerala' || !keralaPlanningAreas.some((area) => area.name === body.overnightArea)) {
    throw new ApiError(400, 'Choose a valid Kerala overnight area.')
  }
  const destination = findDestination(body.destinationId)
  if (!Array.isArray(body.placeIds) || body.placeIds.length > 4 ||
    (body.nextPlaceId != null && typeof body.nextPlaceId !== 'string')) throw new ApiError(400, 'The itinerary is not valid.')
  const places = pickPlacesAllowEmpty(destination, body.placeIds)
  const nextPlace = body.nextPlaceId ? pickPlaces(destination, [body.nextPlaceId])[0] : null
  const center = await geocode(`${body.overnightArea}, Kerala, India`, COUNTRY.kerala)
  if (!validKeralaPoint(center)) throw new ApiError(404, `Could not locate ${body.overnightArea}. Choose a locality instead.`)
  const stays = (await searchLodgingsNear(center)).filter((stay) => distanceKm(center, stay) <= 5)
  return { stays: rankNightStays(stays, places.at(-1) || center, nextPlace, 500) }
}

function validKeralaPoint(point) {
  const bounds = BOUNDS.kerala
  return point && Number.isFinite(point.lat) && Number.isFinite(point.lng) &&
    point.lat >= bounds.lat[0] && point.lat <= bounds.lat[1] &&
    point.lng >= bounds.lng[0] && point.lng <= bounds.lng[1]
}

export async function localityStays(body) {
  if (body.destinationId !== 'kerala' || !validKeralaPoint(body.location)) throw new ApiError(400, 'Choose a valid locality in Kerala.')
  const stays = (await searchLodgingsNear(body.location)).filter((stay) => distanceKm(body.location, stay) <= 5)
  return { stays: rankNightStays(stays, body.location, null, 500) }
}

export async function lookupStay(body) {
  const destination = findDestination(body.destinationId)
  const query = typeof body.query === 'string' ? body.query.trim() : ''
  if (query.length < 3 || query.length > 120) throw new ApiError(400, 'Enter the name or address of your stay.')
  let match
  try {
    match = await geocode(`${query}, ${destination.name}`, COUNTRY[destination.id])
  } catch {
    throw new ApiError(502, 'Could not look up that address right now. Please try again.')
  }
  const bounds = BOUNDS[destination.id]
  if (!match || match.lat < bounds.lat[0] || match.lat > bounds.lat[1] || match.lng < bounds.lng[0] || match.lng > bounds.lng[1]) {
    throw new ApiError(404, `We couldn’t find that place near ${destination.name}. Try adding the area or street.`)
  }
  return { name: query, lat: match.lat, lng: match.lng, displayName: match.displayName }
}

export async function searchStays(body) {
  const destination = findDestination(body.destinationId)
  const query = typeof body.query === 'string' ? body.query.trim() : ''
  if (query.length < 3 || query.length > 120) throw new ApiError(400, 'Enter the name or address of your stay.')
  const { lat, lng } = BOUNDS[destination.id]
  const box = [lng[0], lat[0], lng[1], lat[1]]
  const attempt = async (fn) => { try { return await fn() } catch { return null } }
  const [exact, fuzzy] = await Promise.all([
    attempt(() => searchPlaces(query, COUNTRY[destination.id], box)),
    attempt(() => fuzzyPlaces(query, box)),
  ])
  if (exact === null && fuzzy === null) throw new ApiError(502, 'Could not search the map right now. Please try again.')
  const results = []
  for (const item of [...(exact || []), ...(fuzzy || [])]) {
    const near = results.some((other) => Math.abs(other.lat - item.lat) < 0.0005 && Math.abs(other.lng - item.lng) < 0.0005)
    if (!near && results.length < 8) results.push(item)
  }
  if (!results.length) throw new ApiError(404, `No matches near ${destination.name}. Try the hotel name with its area, or just the area.`)
  return {
    results: results.map((item) => ({ ...item, name: item.displayName.split(',')[0].trim().slice(0, 120) })),
  }
}

function resolveStay(destination, input) {
  if (input?.hotelId) {
    const hotel = hotels.find((item) => item.id === input.hotelId && item.destination === destination.id)
    if (!hotel) throw new ApiError(400, 'Unknown stay.')
    return toPoint(hotel, { key: hotel.id, price: nightlyUsd(hotel) })
  }
  const custom = input?.custom
  const bounds = BOUNDS[destination.id]
  const valid = custom && typeof custom.name === 'string' && custom.name.length <= 120
    && Number.isFinite(custom.lat) && Number.isFinite(custom.lng)
    && custom.lat >= bounds.lat[0] && custom.lat <= bounds.lat[1] && custom.lng >= bounds.lng[0] && custom.lng <= bounds.lng[1]
  if (!valid) throw new ApiError(400, 'A stay location is not valid.')
  return { key: `custom:${custom.lat.toFixed(5)},${custom.lng.toFixed(5)}`, name: custom.name, lat: custom.lat, lng: custom.lng, tier: 'custom' }
}

export async function estimateTripCosts(body) {
  const destination = findDestination(body.destinationId)
  if (!Array.isArray(body.days) || !body.days.length || body.days.length > MAX_DAYS) throw new ApiError(400, 'The itinerary is not valid.')
  const dayPlaces = body.days.map((ids) => {
    if (!Array.isArray(ids)) throw new ApiError(400, 'The itinerary is not valid.')
    return pickPlacesAllowEmpty(destination, ids)
  })
  const nights = Math.max(body.days.length - 1, 1)
  if (!Array.isArray(body.nightStays) || body.nightStays.length !== nights) throw new ApiError(400, 'Choose a stay for each night.')
  const travelers = Number(body.travelers)
  if (!Number.isInteger(travelers) || travelers < 1 || travelers > 20) throw new ApiError(400, 'Travelers must be between 1 and 20.')
  if (!/^\d{2}:\d{2}$/.test(body.startTime)) throw new ApiError(400, 'Start time is not valid.')
  if (!['DRIVE', 'TRANSIT'].includes(body.transport)) throw new ApiError(400, 'Transport is not valid.')

  const nightStays = body.nightStays.map((stay) => resolveStay(destination, stay))
  const uniqueStays = [...new Map(nightStays.map((stay) => [stay.key, stay])).values()]
  const placesById = new Map(dayPlaces.flat().map((place) => [place.id, toPoint(place, { key: place.id })]))
  const points = [...uniqueStays, ...placesById.values()]
  if (points.length > 40) throw new ApiError(400, 'Too many locations.')

  const route = matrixRouter(points, await roadMatrix(points))
  const [fuelInfo, rates] = await Promise.all([body.transport === 'DRIVE' ? fuelPrice(destination.id) : null, liveRates()])
  const local = destination.localCurrency

  const stays = nightStays.map((stay) => {
    const nightly = stay.price ? usdToLocal(stay.price.range, rates, local) : null
    return { ...stay, nightly: nightly && { low: nightly.low, high: nightly.high }, priceBasis: stay.price?.basis }
  })

  const estimate = estimateTrip({
    days: dayPlaces.map((places) => places.map((place) => place.id)),
    nightStays: stays,
    placesById,
    startTime: body.startTime,
    travelers,
    fuel: fuelInfo && { ...fuelInfo, mode: 'DRIVE' },
    route,
  })

  const advice = stayAdvice({
    places: [...placesById.values()],
    days: dayPlaces.map((places) => places.map((place) => place.id)),
    nightStays: stays,
    route,
  })
  if (estimate.days.some((day) => day.farFromStay)) {
    advice.messages.push('Some days begin with a long drive from your stay to the first stop. A stay closer to that day’s places would save time and fuel.')
  }

  const userCurrency = /^[A-Z]{3}$/.test(body.currency) ? body.currency : local
  const rate = rates && rates.rates[userCurrency] && rates.rates[local] ? rates.rates[userCurrency] / rates.rates[local] : null
  return {
    ...estimate,
    advice,
    currency: local,
    fuel: fuelInfo,
    conversion: rate ? { currency: userCurrency, rate, asOf: rates.asOf } : null,
    stayNames: uniqueStays.map((stay) => stay.name),
    mode: body.transport,
  }
}

function pickPlacesAllowEmpty(destination, ids) {
  return ids.length ? pickPlaces(destination, ids) : []
}
