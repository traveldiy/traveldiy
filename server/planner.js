import { keralaInterests, keralaPlanningAreas } from '../src/keralaPlaces.js'
import { keralaTripDestination } from '../src/destinations.js'
import { hotels } from '../src/hotels.js'
import { normalizeArrivalPoint } from '../src/arrivalPoint.js'
import { ApiError } from './stays.js'

const MAX_STOPS_PER_DAY = 4
const DAY_END_MIN = 21 * 60 + 30
const LAST_MINUTE = 23 * 60 + 55
const EVENING_START_MIN = 16 * 60 + 30
const PACE_STOPS = { relaxed: 2, balanced: 3, packed: 4 }
const SPEED_KMH = { DRIVE: 40, TRANSIT: 25 }
const ROAD_FACTOR = 1.35
const AIRPORTS = {
  cochin: { name: 'Cochin International Airport (COK)', lat: 10.152, lng: 76.4019, regions: ['kochi', 'alappuzha', 'munnar'] },
  trivandrum: { name: 'Trivandrum International Airport (TRV)', lat: 8.4821, lng: 76.9201, regions: ['trivandrum', 'varkala'] },
  calicut: { name: 'Calicut International Airport (CCJ)', lat: 11.1368, lng: 75.9553, regions: ['wayanad'] },
}

const dietNotes = {
  VEGETARIAN: 'vegetarian',
  PURE_VEGETARIAN: 'pure vegetarian',
  VEGAN: 'vegan',
}

export function distanceKm(from, to) {
  const radians = (degrees) => degrees * Math.PI / 180
  const latDelta = radians(to.lat - from.lat)
  const lngDelta = radians(to.lng - from.lng)
  const arc = Math.sin(latDelta / 2) ** 2 +
    Math.cos(radians(from.lat)) * Math.cos(radians(to.lat)) * Math.sin(lngDelta / 2) ** 2
  return 6371 * 2 * Math.atan2(Math.sqrt(arc), Math.sqrt(1 - arc))
}

export function parseDurationMinutes(text) {
  const match = /(\d+(?:\.\d+)?)(?:\s*[–-]\s*(\d+(?:\.\d+)?))?\s*(min|hour)/i.exec(text || '')
  if (!match) return 60
  const low = Number(match[1])
  const high = match[2] ? Number(match[2]) : low
  const unit = match[3].toLowerCase() === 'hour' ? 60 : 1
  return Math.max(15, Math.round(((low + high) / 2) * unit / 5) * 5)
}

export function timeToMinutes(time) {
  const [hours, minutes] = time.split(':').map(Number)
  return hours * 60 + minutes
}

export function minutesToTime(minutes) {
  const clamped = Math.max(0, Math.min(LAST_MINUTE, Math.round(minutes)))
  return `${String(Math.floor(clamped / 60)).padStart(2, '0')}:${String(clamped % 60).padStart(2, '0')}`
}

function fixedStart(place) {
  const match = /start(?:s|ing)? at (\d{1,2}):(\d{2})/i.exec(place.description || '')
  return match ? Number(match[1]) * 60 + Number(match[2]) : null
}

const prefersEvening = (place) => fixedStart(place) == null && /sunset/i.test(place.description || '')

function legMinutes(from, to, transport) {
  const km = distanceKm(from, to) * ROAD_FACTOR
  return Math.max(10, Math.ceil((km / SPEED_KMH[transport] * 60 + 5) / 5) * 5)
}

function argBest(items, score, direction = 1) {
  let best = items[0]
  let bestScore = score(best) * direction
  for (const item of items.slice(1)) {
    const value = score(item) * direction
    if (value < bestScore) {
      best = item
      bestScore = value
    }
  }
  return best
}

function centroid(points) {
  return {
    lat: points.reduce((sum, point) => sum + point.lat, 0) / points.length,
    lng: points.reduce((sum, point) => sum + point.lng, 0) / points.length,
  }
}

function twoOpt(path) {
  let improved = true
  while (improved) {
    improved = false
    for (let i = 1; i < path.length - 1; i += 1) {
      for (let j = i + 1; j < path.length; j += 1) {
        const tail = j + 1 < path.length
        const before = distanceKm(path[i - 1], path[i]) + (tail ? distanceKm(path[j], path[j + 1]) : 0)
        const after = distanceKm(path[i - 1], path[j]) + (tail ? distanceKm(path[i], path[j + 1]) : 0)
        if (after + 1e-9 < before) {
          path.splice(i, j - i + 1, ...path.slice(i, j + 1).reverse())
          improved = true
        }
      }
    }
  }
  return path
}

// Nearest-neighbour walk from the point closest to `from` (or farthest from `awayFrom`), then 2-opt.
export function tourOrder(places, { from = null, awayFrom = null } = {}) {
  if (places.length <= 1) return [...places]
  const remaining = [...places]
  let first
  if (from) first = argBest(remaining, (place) => distanceKm(from, place))
  else if (awayFrom) first = argBest(remaining, (place) => distanceKm(awayFrom, place), -1)
  else {
    const middle = centroid(remaining)
    first = argBest(remaining, (place) => distanceKm(middle, place), -1)
  }
  const path = [first]
  remaining.splice(remaining.indexOf(first), 1)
  while (remaining.length) {
    const next = argBest(remaining, (place) => distanceKm(path.at(-1), place))
    path.push(next)
    remaining.splice(remaining.indexOf(next), 1)
  }
  return twoOpt(path)
}

function chunkBalanced(items, parts) {
  const base = Math.floor(items.length / parts)
  const extra = items.length % parts
  const chunks = []
  let index = 0
  for (let part = 0; part < parts; part += 1) {
    const size = base + (part < extra ? 1 : 0)
    chunks.push(items.slice(index, index + size))
    index += size
  }
  return chunks
}

// Fixed-time events go last, sunset-style places just before them; everything else follows the tour.
function orderDay(places, from) {
  const fixed = places.filter((place) => fixedStart(place) != null).sort((a, b) => fixedStart(a) - fixedStart(b))
  const evening = places.filter(prefersEvening)
  const regular = places.filter((place) => fixedStart(place) == null && !prefersEvening(place))
  const ordered = tourOrder(regular, { from })
  const eveningOrdered = tourOrder(evening, { from: ordered.at(-1) || from })
  return [...ordered, ...eveningOrdered, ...fixed]
}

export function scheduleDay(places, { startMin, transport, from = null }) {
  let cursor = startMin
  let previous = from
  let lunched = false
  let overflow = false
  const items = []
  for (const [index, place] of places.entries()) {
    if (previous) cursor += legMinutes(previous, place, transport)
    if (index > 0 && !lunched && cursor >= 12 * 60 && cursor < 13 * 60 + 30) {
      cursor += 60
      lunched = true
    }
    const fixed = fixedStart(place)
    let start = cursor
    if (fixed != null) {
      if (cursor > fixed) overflow = true
      start = Math.max(cursor, fixed)
    } else if (prefersEvening(place)) {
      start = Math.max(cursor, EVENING_START_MIN)
    }
    const duration = parseDurationMinutes(place.duration)
    if (start + duration > DAY_END_MIN) overflow = true
    items.push({ place, startMin: start })
    cursor = start + duration
    previous = place
  }
  return { items, endMin: cursor, overflow }
}

function layoutDays(groups, { startMin, transport, initialFrom = null, minStops, maxStops, canMoveToNext, offsetFrom }) {
  const work = groups.map((group) => [...group])
  const days = []
  let previousLast = null
  for (let index = 0; index < work.length; index += 1) {
    let ordered
    let result
    for (;;) {
      ordered = orderDay(work[index], index === 0 ? initialFrom : previousLast)
      result = scheduleDay(ordered, { startMin, transport, from: offsetFrom?.(index, previousLast) ?? null })
      const movable = [...ordered].reverse().find((place) => fixedStart(place) == null)
      if (!result.overflow || !movable || ordered.length <= Math.max(1, minStops) ||
        index === work.length - 1 || !canMoveToNext(index) || work[index + 1].length >= maxStops) break
      work[index] = work[index].filter((place) => place !== movable)
      work[index + 1].unshift(movable)
    }
    days.push({ ...result, ordered })
    previousLast = ordered.at(-1) || previousLast
  }
  return days
}

export function placeTip(place) {
  const sentence = /^[^.!?]+[.!?]?/.exec((place.description || '').trim())?.[0]?.trim()
  const tip = place.tip || (sentence && sentence.length >= 12
    ? sentence
    : `Allow ${place.duration || 'a short visit'} here and confirm opening hours locally.`)
  return tip.length > 240 ? `${tip.slice(0, 237)}…` : tip
}

function themeFor(label, places) {
  const categories = [...new Set(places.map((place) => place.category))].slice(0, 2)
  const theme = categories.length ? `${label}: ${categories.join(' and ')}` : label
  return theme.slice(0, 80)
}

function generalTips({ transport, dietPreference }) {
  const tips = [
    'Kerala is hot and humid; carry water and favor outdoor visits in the cooler morning and evening hours.',
    'Dress modestly at temples and churches, and carry a light cover-up for shoulders and knees.',
    'Visit times are typical estimates; confirm opening hours, performance times and bookings locally.',
    transport === 'DRIVE'
      ? 'Road transfers, especially on hill roads, often take longer than estimates; start early on transfer days.'
      : 'Check bus and train timetables in advance for transfers between regions.',
    'Travel times are rough estimates from straight-line distance; check a live map before you leave.',
  ]
  if (dietNotes[dietPreference]) tips.splice(3, 0, `Ask venues about ingredients to confirm they suit your ${dietNotes[dietPreference]} preference.`)
  return tips.slice(0, 5)
}

function routeSummary(prefix, names, extra = '') {
  const path = names.filter((name, index) => name && name !== names[index - 1])
  return `${prefix}${path.length ? `: ${path.join(' → ')}` : ''}.${extra ? ` ${extra}` : ''}`.slice(0, 400)
}

function pickPlaces(pool, count, mustIds, interests) {
  const chosen = pool.filter((place) => mustIds.has(place.id))
  const rest = pool.filter((place) => !mustIds.has(place.id))
  const seenCategories = new Map()
  for (const place of chosen) seenCategories.set(place.category, (seenCategories.get(place.category) || 0) + 1)
  while (chosen.length < count && rest.length) {
    const next = argBest(rest, (place) => {
      const overlap = (place.interests || []).filter((interest) => interests.includes(interest)).length
      return 20 * overlap - 6 * (seenCategories.get(place.category) || 0)
    }, -1)
    chosen.push(next)
    rest.splice(rest.indexOf(next), 1)
    seenCategories.set(next.category, (seenCategories.get(next.category) || 0) + 1)
  }
  return chosen
}

function circuitGroups(pool, total, count, mustIds, interests, routeOptions) {
  const targets = chunkBalanced(Array.from({ length: count }), total).map((chunk) => chunk.length)
  const groups = targets.map(() => [])
  const required = pool.filter((place) => mustIds.has(place.id))
  const available = pool.filter((place) => !mustIds.has(place.id))

  for (const place of required) {
    const open = groups.filter((group, index) => group.length < targets[index])
    const matching = open.find((group) => group.some((item) => item.circuitId === place.circuitId))
    const empty = open.find((group) => group.length === 0)
    const group = matching || empty || argBest(open, (items) => distanceKm(centroid(items), place))
    group.push(place)
  }

  for (const [index, group] of groups.entries()) {
    while (group.length < targets[index]) {
      let candidates = available
      if (!group.length) {
        const usedCircuits = new Set(groups.flat().map((place) => place.circuitId))
        const unused = available.filter((place) => !usedCircuits.has(place.circuitId))
        if (unused.length) candidates = unused
      }
      const next = argBest(candidates, (place) => {
        const overlap = (place.interests || []).filter((interest) => interests.includes(interest)).length
        const sameCircuit = group.some((item) => item.circuitId === place.circuitId)
        const categoryCount = group.filter((item) => item.category === place.category).length
        const distance = group.length ? distanceKm(centroid(group), place) : 0
        return 20 * overlap - 6 * categoryCount + (sameCircuit ? 45 : 0) - 2 * distance
      }, -1)
      group.push(next)
      available.splice(available.indexOf(next), 1)
    }
  }

  return tourOrder(groups.map((places) => ({ ...centroid(places), places })), routeOptions)
    .map((group) => group.places)
}

function permutations(items) {
  return items.length <= 1
    ? [items]
    : items.flatMap((item, index) => permutations([...items.slice(0, index), ...items.slice(index + 1)]).map((rest) => [item, ...rest]))
}

function bestRoute(startId, middle, endId, centers) {
  const length = (route) => route.slice(1).reduce((sum, id, index) => sum + distanceKm(centers.get(route[index]), centers.get(id)), 0)
  const tail = startId === endId && !middle.length ? [] : [endId]
  return argBest(permutations(middle).map((order) => [startId, ...order, ...tail]), length)
}

function bestSelectedRoute(selected, startId, endId, centers) {
  const length = (route) => {
    const journey = [startId, ...route, endId]
    return journey.slice(1).reduce((sum, id, index) => sum + distanceKm(centers.get(journey[index]), centers.get(id)), 0)
  }
  return argBest(permutations(selected), length)
}

function routeInsertion(route, candidates, centers, minStops, pools) {
  const options = []
  const fits = (candidate) => [...new Set(candidate)].every((id) => (
    pools.get(id).length >= candidate.filter((regionId) => regionId === id).length * minStops
  ))
  for (const id of candidates) {
    if (pools.get(id).length < minStops) continue
    if (route.length === 1) {
      const looped = [route[0], id, route[0]]
      if (fits(looped)) options.push({ route: looped, cost: 2 * distanceKm(centers.get(route[0]), centers.get(id)) })
      continue
    }
    for (let at = 1; at < route.length; at += 1) {
      const next = [...route.slice(0, at), id, ...route.slice(at)]
      if (!fits(next)) continue
      const cost = distanceKm(centers.get(route[at - 1]), centers.get(id)) +
        distanceKm(centers.get(id), centers.get(route[at])) -
        distanceKm(centers.get(route[at - 1]), centers.get(route[at]))
      options.push({ route: next, cost })
    }
  }
  return options.length ? argBest(options, (option) => option.cost) : null
}

export function planKeralaItinerary(input) {
  const {
    places, days, minStopsPerDay, startAreaId, endAreaId, requiredRegionIds,
    mustVisitPlaceIds = [], interests, pace, transport, startTime, dietPreference,
  } = input
  const areaName = new Map(keralaPlanningAreas.map((area) => [area.id, area.name]))
  const notViable = (reason) => new ApiError(
    422,
    `This plan is not viable for ${days} day${days === 1 ? '' : 's'}: ${reason} Add days or choose fewer must-visit areas.`,
  )

  const pools = new Map()
  for (const place of places) pools.set(place.regionId, [...(pools.get(place.regionId) || []), place])
  const centers = new Map([...pools].map(([id, pool]) => [id, centroid(pool)]))
  for (const id of [startAreaId, endAreaId]) {
    if (!centers.has(id)) {
      const areaPlaces = keralaTripDestination.places.filter((place) => place.regionId === id && Number.isFinite(place.lat) && Number.isFinite(place.lng))
      if (areaPlaces.length) centers.set(id, centroid(areaPlaces))
    }
  }
  const mustIds = new Set(mustVisitPlaceIds)
  const perDay = Math.max(minStopsPerDay, PACE_STOPS[pace] ?? 3)

  const core = requiredRegionIds.length
    ? [...new Set(requiredRegionIds)]
    : [...new Set([startAreaId, endAreaId])]
  if (core.length > days) throw notViable(`${core.length} areas, including your arrival and departure areas, need at least one day each.`)
  const empty = core.find((id) => !pools.get(id)?.length)
  if (empty) throw notViable(`${areaName.get(empty)} has no matching places.`)

  let route = requiredRegionIds.length
    ? bestSelectedRoute(core, startAreaId, endAreaId, centers)
    : bestRoute(startAreaId, core.filter((id) => id !== startAreaId && id !== endAreaId), endAreaId, centers)
  const allocate = () => {
    const alloc = route.map(() => 1)
    for (const id of new Set(route)) {
      const mustCount = pools.get(id).filter((place) => mustIds.has(place.id)).length
      const slots = route.flatMap((regionId, index) => regionId === id ? [index] : [])
      const needed = Math.max(1, Math.ceil(mustCount / MAX_STOPS_PER_DAY))
      if (needed > slots.length) alloc[slots[0]] += needed - slots.length
    }
    return alloc
  }
  let alloc = allocate()
  const totalDays = () => alloc.reduce((sum, value) => sum + value, 0)
  const regionDays = (id) => route.reduce((sum, regionId, index) => regionId === id ? sum + alloc[index] : sum, 0)
  if (totalDays() > days) throw notViable('your must-visit places need more days.')

  while (totalDays() < days) {
    const growable = [...new Set(route)].filter((id) => pools.get(id).length >= (regionDays(id) + 1) * minStopsPerDay)
    if (growable.length) {
      const id = argBest(growable, (regionId) => pools.get(regionId).length / regionDays(regionId), -1)
      alloc[route.indexOf(id)] += 1
      continue
    }
    const extra = routeInsertion(route, [...pools.keys()].filter((id) => !route.includes(id)), centers, minStopsPerDay, pools)
    if (!extra) throw notViable('there are not enough matching places to fill every day.')
    route = extra.route
    alloc = allocate()
    if (totalDays() > days) throw notViable('there are not enough matching places to fill every day.')
  }

  const queues = new Map()
  for (const id of new Set(route)) {
    const first = route.indexOf(id)
    const last = route.lastIndexOf(id)
    const previousId = route.slice(0, first).reverse().find((regionId) => regionId !== id)
    const nextId = route.slice(last + 1).find((regionId) => regionId !== id)
    const total = regionDays(id)
    const mustCount = pools.get(id).filter((place) => mustIds.has(place.id)).length
    const count = Math.min(pools.get(id).length, Math.max(total * minStopsPerDay, Math.min(total * perDay, total * MAX_STOPS_PER_DAY), mustCount))
    const routeOptions = {
      from: previousId ? centers.get(previousId) : null,
      awayFrom: !previousId && nextId ? centers.get(nextId) : null,
    }
    if (pools.get(id).every((place) => place.circuitId)) {
      queues.set(id, circuitGroups(pools.get(id), total, count, mustIds, interests, routeOptions))
    } else {
      const chosen = pickPlaces(pools.get(id), count, mustIds, interests)
      queues.set(id, chunkBalanced(tourOrder(chosen, routeOptions), total))
    }
  }

  const dayRegions = []
  const groups = []
  const firstOfSegment = []
  route.forEach((id, index) => {
    for (let k = 0; k < alloc[index]; k += 1) {
      dayRegions.push(id)
      groups.push(queues.get(id).shift())
      firstOfSegment.push(k === 0)
    }
  })

  const startMin = timeToMinutes(startTime)
  const laidOut = layoutDays(groups, {
    startMin,
    transport,
    minStops: minStopsPerDay,
    maxStops: MAX_STOPS_PER_DAY,
    canMoveToNext: (index) => dayRegions[index] === dayRegions[index + 1],
    offsetFrom: (index, previous) => (
      index > 0 && previous && previous.regionId !== dayRegions[index] ? previous : null
    ),
  })

  const outputDays = laidOut.map((day, index) => {
    const regionId = dayRegions[index]
    const name = areaName.get(regionId)
    const previousRegion = index > 0 ? dayRegions[index - 1] : null
    let travelNote = ''
    if (previousRegion && previousRegion !== regionId) {
      const km = Math.round(distanceKm(centers.get(previousRegion), centers.get(regionId)) / 5) * 5
      travelNote = `Road transfer from ${areaName.get(previousRegion)} to ${name}, roughly ${km} km in a straight line; allow extra time for the journey.`
    } else if (!day.ordered.length) {
      travelNote = `Free day in ${name} to relax or revisit a favorite.`
    }
    if (day.overflow) travelNote = `${travelNote} A full day: skip a stop if you want a slower pace.`.trim()
    return {
      theme: day.ordered.some((place) => place.circuitId)
        ? `${name}: ${[...new Set(day.ordered.map((place) => place.circuitId).filter(Boolean))].join(' & ')}`.slice(0, 80)
        : themeFor(name, day.ordered),
      travelNote: travelNote.slice(0, 240),
      overnightArea: name,
      stops: day.items.map(({ place, startMin: start }) => ({
        placeId: place.id,
        startTime: minutesToTime(start),
        tip: placeTip(place),
      })),
    }
  })

  const labels = new Map(keralaInterests.map((interest) => [interest.id, interest.label.toLowerCase()]))
  return {
    viability: 'viable',
    viabilityReason: '',
    summary: routeSummary(
      `${days}-day Kerala itinerary`,
      dayRegions.map((id) => areaName.get(id)),
      `Built around ${interests.map((id) => labels.get(id)).filter(Boolean).join(', ')}.`,
    ),
    days: outputDays,
    tips: generalTips({ transport, dietPreference }),
  }
}

export function planDestinationItinerary({ destination, stay, placeIds, days, transport, startTime, dietPreference }) {
  const availablePlaces = destination.places.filter((place) => !place.locationPending)
  const places = availablePlaces.filter((place) => placeIds.includes(place.id))
  const destinationHotels = hotels.filter((hotel) => hotel.destination === destination.id)
  const areaNames = destinationHotels.length
    ? [...new Set(destinationHotels.map((hotel) => hotel.area))]
    : [...new Set(availablePlaces.map((place) => place.group))]
  const areaCenters = areaNames.map((area) => {
    const points = destinationHotels.length
      ? destinationHotels.filter((hotel) => hotel.area === area)
      : availablePlaces.filter((place) => place.group === area)
    return { area, ...centroid(points) }
  })

  const from = stay ? { lat: stay.lat, lng: stay.lng } : null
  const groups = chunkBalanced(tourOrder(places, { from }), days)
  const laidOut = layoutDays(groups, {
    startMin: timeToMinutes(startTime),
    transport,
    initialFrom: from,
    minStops: 1,
    maxStops: Math.max(MAX_STOPS_PER_DAY + 2, Math.ceil(places.length / days) + 1),
    canMoveToNext: () => true,
  })

  let previousArea = areaCenters[0].area
  const outputDays = laidOut.map((day) => {
    const last = day.ordered.at(-1)
    const area = last ? argBest(areaCenters, (center) => distanceKm(center, last)).area : previousArea
    previousArea = area
    const groupsOfDay = [...new Set(day.ordered.map((place) => place.group))]
    return {
      theme: (groupsOfDay.length ? groupsOfDay.join(' & ') : 'Free day to relax').slice(0, 80),
      overnightArea: area,
      stops: day.items.map(({ place, startMin }) => ({
        placeId: place.id,
        startTime: minutesToTime(startMin),
        tip: placeTip(place),
      })),
    }
  })

  return {
    summary: routeSummary(
      `${days}-day ${destination.name} itinerary`,
      outputDays.flatMap((day) => day.stops.length ? [destination.places.find((place) => place.id === day.stops[0].placeId).group] : []),
      'Stops are grouped by location and timed from typical visit lengths.',
    ),
    days: outputDays,
    tips: [
      'Visit times are typical estimates; confirm opening hours and bookings locally.',
      'Travel times are rough estimates from straight-line distance; check a live map before you leave.',
      'Carry water and plan outdoor visits for the cooler parts of the day.',
      ...(dietNotes[dietPreference] ? [`Ask venues about ingredients to confirm they suit your ${dietNotes[dietPreference]} preference.`] : []),
    ],
  }
}

const EDIT_TYPES = new Set(['remove_place', 'add_place', 'move_place', 'swap_places', 'swap_days', 'clear_day', 'airport', 'arrival', 'endpoint'])

function editError(message) {
  return new ApiError(422, message)
}

function cleanAction(action) {
  if (!action || typeof action !== 'object' || !EDIT_TYPES.has(action.type)) {
    throw new ApiError(400, 'Choose a valid itinerary change.')
  }
  const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '')
  const time = text(action.time, 5)
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new ApiError(400, 'Enter a valid 24-hour flight or arrival time.')
  if (action.type === 'airport' && !['arrival', 'departure'].includes(action.direction)) {
    throw new ApiError(400, 'Choose whether this is an arrival or a departure.')
  }
  const location = ['arrival', 'endpoint'].includes(action.type) ? normalizeArrivalPoint({ ...action.location, time }) : null
  if (['arrival', 'endpoint'].includes(action.type) && !location) throw new ApiError(400, 'Search for and select a valid location in Kerala.')
  return {
    type: action.type,
    placeId: text(action.placeId, 80),
    withPlaceId: text(action.withPlaceId, 80),
    day: Number(action.day),
    withDay: Number(action.withDay),
    direction: action.direction,
    time,
    note: text(action.note, 200),
    leaving: action.leaving === true,
    airport: text(action.airport, 20),
    location,
  }
}

export function applyKeralaEdit(itinerary, rawAction, catalog = keralaTripDestination.places) {
  const action = cleanAction(rawAction)
  const placeById = new Map(catalog.map((place) => [place.id, place]))
  const areaName = new Map(keralaPlanningAreas.map((area) => [area.id, area.name]))
  const preferences = itinerary.tripPreferences
  const schedule = itinerary.schedule.map((day) => ({
    ...day,
    stops: day.stops.map((stop) => ({ ...stop, tip: stop.tip?.trim() || placeTip(placeById.get(stop.placeId)) })),
  }))
  const protectedDays = new Set(schedule.flatMap((day, index) => (
    day.arrivalPoint || day.endPoint || /(?:arrive at|transfer to) .+airport/i.test(day.travelNote) ? [index] : []
  )))
  const touched = new Set()
  const startOverrides = new Map()
  const airportOverrides = new Map()
  const notes = []

  const dayIndex = (value) => {
    const index = Number(value) - 1
    if (!Number.isInteger(index) || index < 0 || index >= schedule.length) throw editError(`Day ${value} is not part of this itinerary.`)
    return index
  }
  const nameOf = (id) => placeById.get(id)?.name || id
  const locate = (placeId) => {
    for (const [dayAt, day] of schedule.entries()) {
      const stopAt = day.stops.findIndex((stop) => stop.placeId === placeId)
      if (stopAt >= 0) return { dayAt, stopAt }
    }
    return null
  }
  const requireInTrip = (placeId) => {
    const found = locate(placeId)
    if (!found) throw editError(`${placeById.has(placeId) ? nameOf(placeId) : 'That place'} is not in your itinerary.`)
    return found
  }
  const insertCheapest = (dayAt, stop) => {
    const stops = schedule[dayAt].stops
    const point = placeById.get(stop.placeId)
    let bestAt = stops.length
    let bestCost = Infinity
    for (let at = 0; at <= stops.length; at += 1) {
      const before = stops[at - 1] ? placeById.get(stops[at - 1].placeId) : null
      const after = stops[at] ? placeById.get(stops[at].placeId) : null
      const cost = (before ? distanceKm(before, point) : 0) + (after ? distanceKm(point, after) : 0) -
        (before && after ? distanceKm(before, after) : 0)
      if (cost < bestCost) {
        bestCost = cost
        bestAt = at
      }
    }
    stops.splice(bestAt, 0, stop)
    touched.add(dayAt)
  }
  const isProtectedDay = (day) => day.arrivalPoint || day.endPoint || /(?:arrive at|transfer to) .+airport|^free day/i.test(day.travelNote)
  const startForDay = (dayAt) => {
    if (startOverrides.has(dayAt)) return startOverrides.get(dayAt)
    const arrival = schedule[dayAt].arrivalPoint
    const buffer = arrival?.kind === 'airport' ? 120 : arrival?.kind === 'landmark' ? 0 : 30
    return arrival?.time ? Math.max(timeToMinutes(itinerary.startTime), timeToMinutes(arrival.time) + buffer) : timeToMinutes(itinerary.startTime)
  }
  const fitsDay = (dayAt, stops) => {
    if (!stops.length && !schedule[dayAt].endPoint) return true
    const places = stops.map((stop) => placeById.get(stop.placeId))
    const previous = schedule[dayAt - 1]?.stops.at(-1)
    const previousPlace = previous && placeById.get(previous.placeId)
    const airport = airportOverrides.get(dayAt)
    const startMin = startForDay(dayAt)
    const from = airport?.direction === 'arrival' ? airport.point : schedule[dayAt].arrivalPoint ||
      (previousPlace && places.length && previousPlace.regionId !== places[0].regionId ? previousPlace : null)
    const result = scheduleDay(places, { startMin, transport: itinerary.transport, from })
    if (result.overflow) return false
    if (airport?.direction === 'departure' && airport.time) {
      return result.endMin + legMinutes(places.at(-1), airport.point, itinerary.transport) <= airport.time - 180
    }
    const endPoint = schedule[dayAt].endPoint
    if (endPoint?.time) {
      const last = places.at(-1) || from || previousPlace
      if (!last) return false
      return result.endMin + legMinutes(last, endPoint, itinerary.transport) <= timeToMinutes(endPoint.time)
    }
    return true
  }
  const relocate = (stops, avoidDay) => {
    for (const stop of stops) {
      const place = placeById.get(stop.placeId)
      const candidates = schedule
        .map((day, dayAt) => ({ day, dayAt }))
        .filter(({ day, dayAt }) => dayAt !== avoidDay && day.stops.length < MAX_STOPS_PER_DAY &&
          !day.leaving && !isProtectedDay(day) &&
          day.stops.some((existing) => placeById.get(existing.placeId).regionId === place.regionId))
        .sort((a, b) => Math.abs(a.dayAt - avoidDay) - Math.abs(b.dayAt - avoidDay))
      let target
      for (const candidate of candidates) {
        const ordered = orderDay([...candidate.day.stops.map((item) => placeById.get(item.placeId)), place], null)
        const byId = new Map([...candidate.day.stops, stop].map((item) => [item.placeId, item]))
        const trial = ordered.map((item) => byId.get(item.id))
        if (!fitsDay(candidate.dayAt, trial)) continue
        candidate.day.stops = trial
        touched.add(candidate.dayAt)
        target = candidate
        break
      }
      if (!target) {
        throw editError(`There isn't enough time to move ${place.name} to another day in ${areaName.get(place.regionId)}. Try freeing another day in that area or reducing your selected places and rebuilding.`)
      }
      notes.push(`Moved ${place.name} to Day ${target.dayAt + 1}.`)
    }
  }
  const setOvernight = (dayAt) => {
    const day = schedule[dayAt]
    const last = day.stops.at(-1)
    if (last) day.overnightArea = areaName.get(placeById.get(last.placeId).regionId)
  }

  switch (action.type) {
    case 'remove_place': {
      const { dayAt, stopAt } = requireInTrip(action.placeId)
      schedule[dayAt].stops.splice(stopAt, 1)
      touched.add(dayAt)
      break
    }
    case 'add_place': {
      const place = placeById.get(action.placeId)
      if (!place) throw editError('That place is not available.')
      if (place.locationPending) throw editError(`${place.name} needs a verified map location before it can be added.`)
      if (locate(action.placeId)) throw editError(`${place.name} is already in your itinerary.`)
      const dayAt = dayIndex(action.day)
      if (schedule[dayAt].stops.length >= MAX_STOPS_PER_DAY) throw editError(`Day ${dayAt + 1} already has ${MAX_STOPS_PER_DAY} stops. Remove or move one first.`)
      insertCheapest(dayAt, { placeId: place.id, startTime: '', tip: placeTip(place) })
      break
    }
    case 'move_place': {
      const { dayAt, stopAt } = requireInTrip(action.placeId)
      const targetAt = dayIndex(action.day)
      const [stop] = schedule[dayAt].stops.splice(stopAt, 1)
      touched.add(dayAt)
      if (targetAt !== dayAt && schedule[targetAt].stops.length >= MAX_STOPS_PER_DAY) {
        let moved = false
        for (const candidate of [...schedule[targetAt].stops].reverse()) {
          const saved = schedule.map((day) => [...day.stops])
          const savedTouched = new Set(touched)
          const noteCount = notes.length
          schedule[targetAt].stops = schedule[targetAt].stops.filter((item) => item !== candidate)
          try {
            relocate([candidate], targetAt)
            insertCheapest(targetAt, { ...stop, startTime: '' })
            if (!fitsDay(targetAt, schedule[targetAt].stops)) throw editError('The day is too full.')
            moved = true
            break
          } catch (error) {
            if (!(error instanceof ApiError) || error.status !== 422) throw error
            saved.forEach((stops, index) => { schedule[index].stops = stops })
            touched.clear()
            savedTouched.forEach((index) => touched.add(index))
            notes.length = noteCount
          }
        }
        if (!moved) throw editError(`Day ${targetAt + 1} is full and its stops could not be moved elsewhere. Try a different day or move a stop first.`)
        break
      }
      insertCheapest(targetAt, { ...stop, startTime: '' })
      break
    }
    case 'swap_places': {
      const first = requireInTrip(action.placeId)
      const second = requireInTrip(action.withPlaceId)
      if (action.placeId === action.withPlaceId) throw editError('Choose two different places to swap.')
      const a = schedule[first.dayAt].stops[first.stopAt]
      schedule[first.dayAt].stops[first.stopAt] = { ...schedule[second.dayAt].stops[second.stopAt], startTime: '' }
      schedule[second.dayAt].stops[second.stopAt] = { ...a, startTime: '' }
      touched.add(first.dayAt)
      touched.add(second.dayAt)
      break
    }
    case 'swap_days': {
      const first = dayIndex(action.day)
      const second = dayIndex(action.withDay)
      if (first === second) throw editError('Choose two different days to swap.')
      const content = ({ theme, travelNote, overnightArea, arrivalPoint, endPoint, stops }) => ({ theme, travelNote, overnightArea, arrivalPoint, endPoint, stops })
      const a = content(schedule[first])
      Object.assign(schedule[first], content(schedule[second]))
      Object.assign(schedule[second], a)
      touched.add(first)
      touched.add(second)
      break
    }
    case 'clear_day': {
      const dayAt = dayIndex(action.day)
      const displaced = schedule[dayAt].stops
      schedule[dayAt].stops = []
      schedule[dayAt].leaving = action.leaving
      relocate(displaced, dayAt)
      schedule[dayAt].theme = action.leaving ? 'Travel day' : 'Free day'
      schedule[dayAt].travelNote = action.note || (action.leaving
        ? 'Travel day with no attraction stops; confirm transport details locally.'
        : 'Free day to rest or explore at your own pace.')
      if (action.leaving) schedule[dayAt].overnightArea = ''
      touched.add(dayAt)
      break
    }
    case 'endpoint': {
      const dayAt = dayIndex(action.day)
      if (dayAt !== schedule.length - 1) throw editError('The trip’s final destination must be on the last day.')
      const day = schedule[dayAt]
      if (/(?:transfer to) .+airport/i.test(day.travelNote) && !day.endPoint) {
        throw editError(`Day ${dayAt + 1} already has a flight transfer. Update that flight separately before changing its destination.`)
      }
      day.endPoint = action.location
      const endNote = `End at ${action.location.name}; confirm road travel times${action.time ? ` and arrival by ${action.time}` : ''}.`
      day.travelNote = day.travelNote ? `${day.travelNote.slice(0, Math.max(0, 239 - endNote.length)).trim()} ${endNote}`.trim() : endNote
      if (!action.time) {
        const last = day.stops.at(-1)
        const place = last && placeById.get(last.placeId)
        if (place && /^([01]\d|2[0-3]):[0-5]\d$/.test(last.startTime) &&
          timeToMinutes(last.startTime) + parseDurationMinutes(place.duration) + legMinutes(place, action.location, itinerary.transport) > DAY_END_MIN) {
          notes.push(`The final transfer may make day ${dayAt + 1} run late. Consider moving an earlier stop or allowing more travel time.`)
        }
        notes.push('No end time was specified; check the route and any flight or check-in requirements.')
        break
      }
      let moved = 0
      while (day.stops.length && !fitsDay(dayAt, day.stops)) {
        const movable = [...day.stops].reverse().find((stop) => !preferences.mustVisitPlaceIds.includes(stop.placeId)) || day.stops.at(-1)
        day.stops = day.stops.filter((stop) => stop !== movable)
        relocate([movable], dayAt)
        moved += 1
      }
      if (!fitsDay(dayAt, day.stops)) {
        throw editError(`There is not enough time to reach ${action.location.name} on day ${dayAt + 1}. Try a later arrival time or another day.`)
      }
      if (moved) notes.push(`Day ${dayAt + 1} is tight, so ${moved} stop${moved === 1 ? ' was' : 's were'} moved to allow time for the journey.`)
      notes.push('The final transfer is an estimate; check the route and any flight or check-in requirements.')
      touched.add(dayAt)
      break
    }
    case 'arrival':
    case 'airport': {
      const dayAt = dayIndex(action.day)
      const day = schedule[dayAt]
      const direction = action.type === 'arrival' ? 'arrival' : action.direction
      const regionId = placeById.get(day.stops[0]?.placeId)?.regionId ||
        keralaPlanningAreas.find((area) => area.name === day.overnightArea)?.id
      const airport = action.location || AIRPORTS[action.airport] || Object.values(AIRPORTS).find((item) => item.regions.includes(regionId))
      if (!airport) throw editError('Choose a day with a known Kerala area before adding an airport transfer.')
      if (direction === 'arrival') {
        const point = action.location || { name: airport.name, lat: airport.lat, lng: airport.lng, kind: 'airport', time: action.time }
        const buffer = point.kind === 'airport' ? 120 : point.kind === 'landmark' ? 0 : 30
        day.arrivalPoint = point
        day.travelNote = action.time
          ? `Start from ${airport.name} at ${action.time}${buffer ? `; allow ${buffer} minutes after arrival` : ''}, then travel to your first stop. Check transfer times.`
          : `Start from ${airport.name}; confirm your arrival time and transfer to the first stop.`
        airportOverrides.set(dayAt, { direction: 'arrival', point })
        if (action.time) {
          startOverrides.set(dayAt, Math.max(timeToMinutes(itinerary.startTime), timeToMinutes(action.time) + buffer))
        } else {
          if (day.endPoint) throw editError(`Day ${dayAt + 1} already has a final destination. Update that destination separately before adding a flight transfer.`)
          notes.push('Add your arrival time to check whether the stops fit after arriving and travelling to the first stop.')
        }
      } else {
        if (day.arrivalPoint) throw editError(`Day ${dayAt + 1} already has an arrival point. Choose another day for departure.`)
        day.leaving = true
        day.travelNote = action.time
          ? `Transfer to ${airport.name} for your ${action.time} flight; allow three hours at the airport plus road travel. Confirm timing locally.`
          : `Transfer to ${airport.name} for your flight; confirm flight and transfer timing.`
        day.theme = 'Departure day'
        if (action.time) {
          airportOverrides.set(dayAt, { direction: 'departure', point: airport, time: timeToMinutes(action.time) })
        } else {
          const displaced = day.stops
          day.stops = []
          relocate(displaced, dayAt)
          day.overnightArea = ''
          notes.push('Add your departure time to see whether sightseeing can fit before your flight.')
        }
      }
      if (action.time) {
        let moved = 0
        while (day.stops.length && !fitsDay(dayAt, day.stops)) {
          const movable = [...day.stops].reverse().find((stop) => !preferences.mustVisitPlaceIds.includes(stop.placeId)) || day.stops.at(-1)
          day.stops = day.stops.filter((stop) => stop !== movable)
          relocate([movable], dayAt)
          moved += 1
        }
        if (moved) notes.unshift(`Day ${dayAt + 1} is tight after allowing for arrival or departure and travel, so ${moved} stop${moved === 1 ? ' was' : 's were'} moved.`)
        if (!day.stops.length && direction === 'departure') day.overnightArea = ''
        notes.push('Road travel times are estimates; check the route and any carrier requirements before travelling.')
      }
      touched.add(dayAt)
      break
    }
    default:
      throw new ApiError(400, 'Choose a valid itinerary change.')
  }

  let previousLast = null
  for (const [dayAt, day] of schedule.entries()) {
    if (touched.has(dayAt) && protectedDays.has(dayAt) &&
      !(['airport', 'arrival', 'endpoint'].includes(action.type) && dayAt === dayIndex(action.day))) {
      throw editError(`Day ${dayAt + 1} has an arrival or airport transfer. Update that travel day separately so its timing is not lost.`)
    }
    if (touched.has(dayAt) && day.stops.length) {
      const places = day.stops.map((stop) => placeById.get(stop.placeId))
      const startMin = startForDay(dayAt)
      const regionChanged = previousLast && previousLast.regionId !== places[0].regionId
      if (!fitsDay(dayAt, day.stops)) {
        throw editError(`Day ${dayAt + 1} would be too rushed or miss a fixed-time stop. Try moving a stop to another day in the same area.`)
      }
      const airport = airportOverrides.get(dayAt)
      const from = airport?.direction === 'arrival' ? airport.point : day.arrivalPoint || (regionChanged ? previousLast : null)
      const { items } = scheduleDay(places, { startMin, transport: itinerary.transport, from })
      day.stops = day.stops.map((stop, at) => ({ ...stop, startTime: minutesToTime(items[at].startMin) }))
      setOvernight(dayAt)
      if (!['airport', 'arrival', 'endpoint', 'clear_day'].includes(action.type)) {
        day.theme = themeFor(areaName.get(places.at(-1).regionId), places)
      }
    }
    if (!day.stops.length && !day.travelNote.trim()) day.travelNote = 'Free day to rest or explore at your own pace.'
    if (day.stops.length) previousLast = placeById.get(day.stops.at(-1).placeId)
    delete day.leaving
  }

  const seen = new Set(schedule.flatMap((day) => day.stops.map((stop) => placeById.get(stop.placeId).id)))
  const seenRegions = new Set([...seen].map((id) => placeById.get(id).regionId))
  for (const id of preferences.mustVisitPlaceIds) {
    if (!seen.has(id)) throw editError(`${nameOf(id)} is one of your must-visit places, so this change would drop it. Remove it from your favorites and rebuild if you really want to skip it.`)
  }
  for (const id of preferences.requiredRegionIds) {
    if (!seenRegions.has(id)) throw editError(`This change would leave ${areaName.get(id)} with no stops, but it is one of your must-visit areas.`)
  }
  if (!seen.size) throw editError('Your itinerary needs at least one attraction stop.')
  const firstDay = schedule[0]
  const lastDay = schedule.at(-1)
  const regionsOf = (day) => new Set(day.stops.map((stop) => placeById.get(stop.placeId).regionId))
  if (!preferences.requiredRegionIds.length && firstDay.stops.length && !regionsOf(firstDay).has(preferences.startArea)) {
    throw editError(`Day 1 must include a stop in ${areaName.get(preferences.startArea)}, your arrival area.`)
  }
  if (!preferences.requiredRegionIds.length && lastDay.stops.length && !regionsOf(lastDay).has(preferences.endArea)) {
    throw editError(`Day ${schedule.length} must include a stop in ${areaName.get(preferences.endArea)}, your departure area.`)
  }
  for (const [dayAt, day] of schedule.entries()) {
    if (day.stops.length > MAX_STOPS_PER_DAY) throw editError(`Day ${dayAt + 1} would have more than ${MAX_STOPS_PER_DAY} stops.`)
  }

  const labels = new Map(keralaInterests.map((interest) => [interest.id, interest.label.toLowerCase()]))
  const interests = preferences.interests.map((id) => labels.get(id)).filter(Boolean)
  return {
    notes,
    itinerary: {
      summary: routeSummary(
        `${schedule.length}-day Kerala itinerary`,
        schedule.map((day) => day.overnightArea),
        interests.length ? `Built around ${interests.join(', ')}.` : '',
      ),
      days: schedule.map(({ theme, travelNote, overnightArea, arrivalPoint, endPoint, stops }) => ({ theme, travelNote, overnightArea, ...(arrivalPoint ? { arrivalPoint } : {}), ...(endPoint ? { endPoint } : {}), stops })),
      tips: generalTips({ transport: itinerary.transport, dietPreference: itinerary.dietPreference }),
    },
  }
}

export const keralaAirports = AIRPORTS
