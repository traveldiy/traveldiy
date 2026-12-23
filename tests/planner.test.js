import assert from 'node:assert/strict'
import test from 'node:test'
import { destinations, keralaTripDestination } from '../src/destinations.js'
import { keralaPlanningAreas } from '../src/keralaPlaces.js'
import { parseKeralaItineraryEditRequest, parseKeralaPlanRequest } from '../server/keralaPlan.js'
import { validateItinerary, validateKeralaItinerary } from '../server/itinerary.js'
import { applyKeralaEdit, parseDurationMinutes, planDestinationItinerary, planKeralaItinerary, scheduleDay } from '../server/planner.js'
import { interpretKeralaEdit } from '../server/editLanguage.js'

const areaIds = keralaPlanningAreas.map((area) => area.id)
const baseBody = {
  travelers: 2,
  startDate: '2032-02-29',
  interests: ['scenic', 'beaches', 'culture'],
  pace: 'balanced',
  transport: 'DRIVE',
  dietPreference: 'ANY',
  startTime: '09:00',
  mustVisitPlaceIds: [],
}

function plan(overrides) {
  const input = parseKeralaPlanRequest({ ...baseBody, ...overrides })
  const raw = planKeralaItinerary(input)
  return { input, raw, result: validateKeralaItinerary(raw, input) }
}

test('parses visit durations into minutes', () => {
  assert.equal(parseDurationMinutes('30 min'), 30)
  assert.equal(parseDurationMinutes('30–60 min'), 45)
  assert.equal(parseDurationMinutes('1 hour'), 60)
  assert.equal(parseDurationMinutes('1–2 hours'), 90)
})

test('Kerala planner returns a valid plan or a clear not-viable error across many trip shapes', () => {
  let valid = 0
  for (const days of [1, 2, 3, 4, 5, 7, 10, 14]) {
    for (const startArea of areaIds) {
      for (const endArea of areaIds) {
        for (const required of [[], [startArea], [startArea, endArea], areaIds.slice(0, 3)]) {
          const body = { days, startArea, endArea, requiredRegionIds: [...new Set(required)] }
          let parsed
          try {
            parsed = parseKeralaPlanRequest({ ...baseBody, ...body })
          } catch (error) {
            assert.ok(error.status === 400 || error.status === 422)
            continue
          }
          try {
            const result = validateKeralaItinerary(planKeralaItinerary(parsed), parsed)
            assert.ok(result, `invalid plan for ${JSON.stringify(body)}`)
            assert.equal(result.days.length, days)
            valid += 1
          } catch (error) {
            assert.equal(error.status, 422, `${JSON.stringify(body)}: ${error.stack}`)
            assert.match(error.message, /not viable/)
          }
        }
      }
    }
  }
  assert.ok(valid > 100)
})

test('Kerala planner honors must-visit places, areas, and the arrival and departure areas', () => {
  const { result } = plan({
    days: 5,
    startArea: 'kochi',
    endArea: 'trivandrum',
    requiredRegionIds: ['kochi', 'munnar', 'varkala', 'trivandrum'],
    mustVisitPlaceIds: ['varkala-cliff'],
  })
  const regions = result.days.map((day) => day.overnightArea)
  assert.ok(result)
  assert.equal(result.days.length, 5)
  assert.ok(result.days.flatMap((day) => day.stops).some((stop) => stop.placeId === 'varkala-cliff'))
  assert.equal(regions[0], 'Kochi')
  assert.equal(regions.at(-1), 'Trivandrum')
  assert.ok(regions.indexOf('Munnar') > -1)
})

test('Kerala planner is deterministic and never double-books a day', () => {
  const first = plan({ days: 4, startArea: 'kochi', endArea: 'varkala', requiredRegionIds: ['kochi', 'varkala'] })
  const second = plan({ days: 4, startArea: 'kochi', endArea: 'varkala', requiredRegionIds: ['kochi', 'varkala'] })
  assert.deepEqual(first.raw, second.raw)
  for (const day of first.result.days) {
    const times = day.stops.map((stop) => stop.startTime)
    assert.deepEqual(times, [...times].sort())
    assert.ok(day.stops.length <= 4)
  }
})

test('a one-day Kerala trip can be planned without a stay', () => {
  const { result } = plan({
    days: 1,
    startArea: 'kochi',
    endArea: 'kochi',
    requiredRegionIds: ['kochi'],
  })
  assert.ok(result)
  assert.equal(result.days.length, 1)
  assert.ok(result.days[0].stops.length > 0)
  assert.ok(result.days[0].stops.every((stop) => keralaTripDestination.places.find((place) => place.id === stop.placeId)?.regionId === 'kochi'))
})

test('selected sightseeing areas exclude unselected arrival and departure areas', () => {
  const placeById = new Map(keralaTripDestination.places.map((place) => [place.id, place]))
  for (const body of [
    { days: 1, startArea: 'kochi', endArea: 'kochi', requiredRegionIds: ['munnar'], mustVisitPlaceIds: ['munnar-tea-museum'] },
    { days: 3, startArea: 'kochi', endArea: 'trivandrum', requiredRegionIds: ['munnar'] },
    { days: 2, startArea: 'kochi', endArea: 'trivandrum', requiredRegionIds: ['varkala', 'trivandrum'] },
  ]) {
    const { input, result } = plan(body)
    assert.ok(input.places.every((place) => body.requiredRegionIds.includes(place.regionId)))
    assert.ok(result.days.every((day) => body.requiredRegionIds.includes(keralaPlanningAreas.find((area) => area.name === day.overnightArea)?.id)))
    assert.ok(result.days.flatMap((day) => day.stops).every((stop) => body.requiredRegionIds.includes(placeById.get(stop.placeId).regionId)))
    assert.ok(!result.summary.includes('Kochi'))
  }
})

test('a selected area with too few available places does not pull in other regions', () => {
  assert.throws(() => plan({
    days: 14, startArea: 'kochi', endArea: 'trivandrum', requiredRegionIds: ['varkala'],
  }), (error) => error.status === 422 && /selected areas/.test(error.message))
})

test('without selected areas the planner can still choose other areas around the route', () => {
  const { result } = plan({ days: 2, startArea: 'kochi', endArea: 'trivandrum', requiredRegionIds: [] })
  assert.equal(result.days[0].overnightArea, 'Kochi')
  assert.equal(result.days[1].overnightArea, 'Trivandrum')
})

test('a Munnar-only itinerary can add the Kochi airport as an arrival point', () => {
  const { result } = plan({
    days: 2, startArea: 'kochi', endArea: 'kochi', requiredRegionIds: ['munnar'],
  })
  const action = {
    type: 'arrival', day: 1, time: '07:00',
    location: { name: 'Cochin International Airport', lat: 10.152, lng: 76.4019, kind: 'airport' },
  }
  const itinerary = {
    version: 1, destinationId: 'kerala', startDate: baseBody.startDate, startTime: '09:00',
    days: 2, travelers: 2, transport: 'DRIVE', dietPreference: 'ANY',
    tripPreferences: { interests: baseBody.interests, requiredRegionIds: ['munnar'], mustVisitPlaceIds: [], pace: 'balanced', startArea: 'kochi', endArea: 'kochi' },
    schedule: result.days.map((day, index) => ({ label: `Day ${index + 1}`, ...day })),
  }
  const parsed = parseKeralaItineraryEditRequest({ itinerary, action })
  const edited = applyKeralaEdit(parsed.itinerary, action).itinerary
  const validated = validateKeralaItinerary(edited, {
    places: keralaTripDestination.places, days: 2, requiredRegionIds: ['munnar'],
    mustVisitPlaceIds: [], minStopsPerDay: 0, startAreaId: 'kochi', endAreaId: 'kochi', allowEmptyDays: true,
  })
  assert.ok(validated)
  assert.equal(validated.days[0].arrivalPoint.name, 'Cochin International Airport')
  assert.ok(validated.days.flatMap((day) => day.stops).every((stop) => (
    keralaTripDestination.places.find((place) => place.id === stop.placeId).regionId === 'munnar'
  )))
})

test('Munnar plans group nearby circuit stops', () => {
  const { result } = plan({
    days: 2,
    startArea: 'munnar',
    endArea: 'munnar',
    requiredRegionIds: ['munnar'],
    interests: ['scenic', 'nature'],
  })
  const places = new Map(keralaTripDestination.places.map((place) => [place.id, place]))
  const circuits = result.days.map((day) => new Set(day.stops.map((stop) => places.get(stop.placeId).circuitId)))
  assert.ok(circuits.every((day) => day.size === 1))
  assert.notEqual([...circuits[0]][0], [...circuits[1]][0])
  assert.ok(result.days.every((day) => day.theme.includes([...new Set(day.stops.map((stop) => places.get(stop.placeId).group))][0])))
  assert.ok(result.days.flatMap((day) => day.stops).every((stop) => !places.get(stop.placeId).locationPending))
  assert.ok(!result.days.flatMap((day) => day.stops).some((stop) => stop.placeId === 'seetha-devi-lake'))
})

test('Munnar plans preserve selected places across circuits and flag restricted access', () => {
  const body = {
    days: 2,
    startArea: 'munnar',
    endArea: 'munnar',
    requiredRegionIds: ['munnar'],
    mustVisitPlaceIds: ['seetha-devi-lake', 'mattupetty-dam'],
  }
  const { result } = plan(body)
  const stops = result.days.flatMap((day) => day.stops)
  assert.ok(body.mustVisitPlaceIds.every((id) => stops.some((stop) => stop.placeId === id)))
  assert.match(stops.find((stop) => stop.placeId === 'seetha-devi-lake').tip, /permission/i)
})

test('newly located Munnar places can all be selected and routed', () => {
  const mustVisitPlaceIds = [
    'carmelagiri-elephant-park', 'lockhart-gap-viewpoint', 'chinnakanal-waterfalls',
    'vattavada-strawberry-farm', 'vattavada-beauty-viewpoint', 'kolukkumalai-jeep-point',
    'muniyara-dolmens', 'bhramaram-viewpoint',
  ]
  const { input, result } = plan({
    days: 4, startArea: 'munnar', endArea: 'munnar', requiredRegionIds: ['munnar'], mustVisitPlaceIds,
  })
  const stops = result.days.flatMap((day) => day.stops)
  for (const id of mustVisitPlaceIds) {
    const place = input.places.find((item) => item.id === id)
    assert.ok(place && !place.locationPending && Number.isFinite(place.lat) && Number.isFinite(place.lng), id)
    assert.ok(place.mapsUrl?.startsWith('https://maps.app.goo.gl/'), id)
    assert.ok(stops.some((stop) => stop.placeId === id), id)
  }
  const safari = input.places.find((place) => place.id === 'kolukkumalai-jeep-point')
  const safariStop = stops.find((stop) => stop.placeId === safari.id)
  assert.equal(parseDurationMinutes(safari.duration), 270)
  assert.match(safariStop.tip, /4:00 AM/)
  assert.ok(safariStop.startTime >= '09:00')
})

test('places awaiting map locations cannot be planned or added by edit', () => {
  const body = {
    ...baseBody,
    days: 1,
    startArea: 'munnar',
    endArea: 'munnar',
    requiredRegionIds: ['munnar'],
    mustVisitPlaceIds: ['periyakanal-falls'],
  }
  assert.throws(() => parseKeralaPlanRequest(body), (error) => error.status === 422 && /map location/.test(error.message))
  const { itinerary } = editInput({ type: 'add_place', placeId: 'periyakanal-falls', day: 1 })
  assert.throws(() => applyKeralaEdit(itinerary, { type: 'add_place', placeId: 'periyakanal-falls', day: 1 }),
    (error) => error.status === 422 && /map location/.test(error.message))
})

test('Kerala planner rejects trips with more required areas than days', () => {
  assert.throws(() => plan({ days: 2, startArea: 'kochi', endArea: 'trivandrum', requiredRegionIds: ['kochi', 'munnar', 'wayanad'] }), (error) => error.status === 422)
})

test('scheduler puts a fixed-time event at its published time and flags conflicts', () => {
  const kathakali = keralaTripDestination.places.find((place) => place.id === 'kathakali-performance') ||
    destinations.flatMap((destination) => destination.places).find((place) => /Kathakali/.test(place.name))
  const other = destinations.find((destination) => destination.id === 'kochi').places.find((place) => place !== kathakali)
  const early = scheduleDay([other, kathakali], { startMin: 9 * 60, transport: 'DRIVE' })
  assert.equal(early.items[1].startMin, 17 * 60)
  assert.equal(early.overflow, false)
  assert.equal(scheduleDay([other, kathakali], { startMin: 17 * 60 + 30, transport: 'DRIVE' }).overflow, true)
})

test('destination planner uses every selected place once and valid overnight areas', () => {
  for (const destination of destinations.filter((item) => ['kochi', 'bali'].includes(item.id))) {
    for (const days of [1, 2, 3, 5]) {
      const placeIds = destination.places.map((place) => place.id)
      const input = { destination, stay: null, placeIds, days, transport: 'DRIVE', dietPreference: 'ANY', startTime: '09:00' }
      const result = validateItinerary(planDestinationItinerary(input), input)
      assert.ok(result, `${destination.id} ${days} days`)
      assert.equal(result.days.length, days)
    }
  }
})

function editInput(action) {
  const input = parseKeralaPlanRequest({ ...baseBody, days: 5, startArea: 'kochi', endArea: 'munnar', requiredRegionIds: ['kochi', 'munnar'], mustVisitPlaceIds: [] })
  const fixtureMunnarIds = new Set(['munnar-tea-country', 'eravikulam-national-park', 'mattupetty-dam', 'top-station'])
  input.places = input.places.filter((place) => place.regionId !== 'munnar' || fixtureMunnarIds.has(place.id))
  const result = validateKeralaItinerary(planKeralaItinerary(input), input)
  const itinerary = {
    version: 1,
    destinationId: 'kerala',
    startDate: baseBody.startDate,
    startTime: '09:00',
    days: 5,
    travelers: 2,
    transport: 'DRIVE',
    dietPreference: 'ANY',
    tripPreferences: { interests: baseBody.interests, requiredRegionIds: input.requiredRegionIds, mustVisitPlaceIds: [], pace: 'balanced', startArea: 'kochi', endArea: 'munnar' },
    schedule: result.days.map((day, index) => ({ label: `Day ${index + 1}`, ...day })),
  }
  return parseKeralaItineraryEditRequest({ itinerary, action })
}

test('structured edits keep the itinerary valid', () => {
  const base = editInput({ type: 'remove_place', placeId: 'x' })
  const firstStop = base.itinerary.schedule[1].stops[0].placeId
  const actions = [
    { type: 'remove_place', placeId: firstStop },
    { type: 'move_place', placeId: firstStop, day: 3 },
    { type: 'swap_days', day: 2, withDay: 3 },
    { type: 'clear_day', day: 2, leaving: false },
    { type: 'airport', day: 5, direction: 'departure', time: '20:30' },
    { type: 'airport', day: 5, direction: 'departure' },
    { type: 'airport', day: 1, direction: 'arrival', time: '10:15' },
  ]
  for (const action of actions) {
    const parsed = editInput(action)
    let edited
    try {
      edited = applyKeralaEdit(parsed.itinerary, action)
    } catch (error) {
      assert.equal(error.status, 422, `${action.type}: ${error.stack}`)
      continue
    }
    const result = validateKeralaItinerary(edited.itinerary, {
      places: keralaTripDestination.places,
      days: 5,
      requiredRegionIds: parsed.itinerary.tripPreferences.requiredRegionIds,
      mustVisitPlaceIds: [],
      minStopsPerDay: 0,
      startAreaId: 'kochi',
      endAreaId: 'munnar',
      allowEmptyDays: true,
    })
    assert.ok(result, `${action.type} produced an invalid itinerary`)
  }
})

test('edits explain why they are rejected', () => {
  const parsed = editInput({ type: 'remove_place', placeId: 'x' })
  assert.throws(() => applyKeralaEdit(parsed.itinerary, { type: 'move_place', placeId: 'not-in-trip', day: 1 }), (error) => error.status === 422 && /not in your itinerary/.test(error.message))
  assert.throws(() => applyKeralaEdit(parsed.itinerary, { type: 'clear_day', day: 9 }), (error) => error.status === 422 && /Day 9/.test(error.message))
  assert.throws(() => applyKeralaEdit(parsed.itinerary, { type: 'explode' }), (error) => error.status === 400)
})

test('arrival edit accepts the browser payload without stop tips and preserves every place', () => {
  const action = { type: 'airport', direction: 'arrival', day: 1, time: '11:00' }
  const { itinerary } = editInput(action)
  itinerary.schedule.forEach((day) => day.stops.forEach((stop) => { stop.tip = '' }))
  const original = itinerary.schedule.flatMap((day) => day.stops.map((stop) => stop.placeId)).sort()
  const result = applyKeralaEdit(itinerary, action)
  const validated = validateKeralaItinerary(result.itinerary, {
    places: keralaTripDestination.places,
    days: itinerary.days,
    requiredRegionIds: itinerary.tripPreferences.requiredRegionIds,
    mustVisitPlaceIds: [],
    minStopsPerDay: 0,
    startAreaId: 'kochi',
    endAreaId: 'munnar',
    allowEmptyDays: true,
  })
  assert.ok(validated)
  assert.deepEqual(validated.days.flatMap((day) => day.stops.map((stop) => stop.placeId)).sort(), original)
  assert.ok(validated.days[0].stops.every((stop) => stop.startTime >= '13:00'))
  assert.match(validated.days[0].travelNote, /11:00/)
})

test('flight edits relocate stops without silently dropping places and report the time crunch', () => {
  const action = { type: 'airport', direction: 'departure', day: 2, time: '12:00' }
  const { itinerary } = editInput(action)
  const mustVisit = itinerary.schedule[1].stops[0].placeId
  itinerary.tripPreferences.mustVisitPlaceIds = [mustVisit]
  const original = itinerary.schedule.flatMap((day) => day.stops.map((stop) => stop.placeId)).sort()
  const { itinerary: result, notes } = applyKeralaEdit(itinerary, action)
  assert.deepEqual(result.days.flatMap((day) => day.stops.map((stop) => stop.placeId)).sort(), original)
  assert.ok(result.days.some((day, index) => index !== 1 && day.stops.some((stop) => stop.placeId === mustVisit)))
  assert.equal(result.days[1].stops.length, 0)
  assert.ok(notes.some((note) => /tight/.test(note)))
  assert.ok(notes.some((note) => /Moved/.test(note)))
})

test('an impossible late flight edit explains how to resolve it without dropping stops', () => {
  const action = { type: 'airport', direction: 'arrival', day: 5, time: '23:30' }
  const { itinerary } = editInput(action)
  const original = structuredClone(itinerary)
  assert.throws(() => applyKeralaEdit(itinerary, action), (error) =>
    error.status === 422 && /enough time/.test(error.message) && /Try/.test(error.message))
  assert.deepEqual(itinerary, original)
})

test('removing the only stop makes an explained free day and preserves tips on other days', () => {
  const { itinerary } = editInput({ type: 'clear_day', day: 2 })
  const stop = itinerary.schedule[1].stops[0]
  itinerary.schedule[1].stops = [stop]
  const { itinerary: result } = applyKeralaEdit(itinerary, { type: 'remove_place', placeId: stop.placeId })
  assert.equal(result.days[1].stops.length, 0)
  assert.match(result.days[1].travelNote, /Free day/)
  assert.ok(result.days.flatMap((day) => day.stops).every((item) => item.tip))
})

test('ordinary structured edits produce valid itineraries, not just 422 responses', () => {
  const { itinerary } = editInput({ type: 'clear_day', day: 2 })
  const placeId = itinerary.schedule[1].stops[0].placeId
  for (const action of [
    { type: 'remove_place', placeId },
    { type: 'move_place', placeId, day: 3 },
    { type: 'swap_days', day: 2, withDay: 3 },
    { type: 'clear_day', day: 2 },
  ]) {
    const result = applyKeralaEdit(itinerary, action).itinerary
    assert.ok(validateKeralaItinerary(result, {
      places: keralaTripDestination.places,
      days: itinerary.days,
      requiredRegionIds: itinerary.tripPreferences.requiredRegionIds,
      mustVisitPlaceIds: [],
      minStopsPerDay: 0,
      startAreaId: 'kochi',
      endAreaId: 'munnar',
      allowEmptyDays: true,
    }), action.type)
  }
})

test('a selected arrival point starts the day, affects scheduling and survives edit validation', () => {
  const action = {
    type: 'arrival', day: 1, time: '10:00',
    location: { name: 'Aluva Railway Station', lat: 10.107, lng: 76.351, kind: 'station' },
  }
  const { itinerary } = editInput(action)
  const edited = applyKeralaEdit(itinerary, action).itinerary
  assert.deepEqual(edited.days[0].arrivalPoint, { ...action.location, time: '10:00' })
  assert.ok(edited.days[0].stops.every((stop) => stop.startTime > '10:30'))
  assert.match(edited.days[0].travelNote, /Aluva Railway Station/)
  const validated = validateKeralaItinerary(edited, {
    places: keralaTripDestination.places,
    days: itinerary.days,
    requiredRegionIds: itinerary.tripPreferences.requiredRegionIds,
    mustVisitPlaceIds: [],
    minStopsPerDay: 0,
    startAreaId: 'kochi',
    endAreaId: 'munnar',
    allowEmptyDays: true,
  })
  assert.deepEqual(validated.days[0].arrivalPoint, { ...action.location, time: '10:00' })
  const parsedAgain = parseKeralaItineraryEditRequest({
    action: { type: 'remove_place', placeId: validated.days[2].stops[0].placeId },
    itinerary: { ...itinerary, version: 1, destinationId: 'kerala', schedule: validated.days },
  })
  assert.deepEqual(parsedAgain.itinerary.schedule[0].arrivalPoint, validated.days[0].arrivalPoint)
})

test('arrival points must have valid coordinates, type and time', () => {
  const { itinerary } = editInput({ type: 'arrival' })
  for (const location of [
    { name: 'Invalid', lat: 90, lng: 76, kind: 'airport' },
    { name: 'Invalid', lat: 10, lng: 76, kind: 'unknown' },
    { name: '', lat: 10, lng: 76, kind: 'station' },
  ]) {
    assert.throws(() => applyKeralaEdit(itinerary, { type: 'arrival', day: 1, time: '', location }), (error) => error.status === 400)
  }
})

test('natural language changes resolve to supported deterministic edits', () => {
  const { itinerary } = editInput({ type: 'clear_day', day: 2 })
  const cases = [
    ['Move Fort Kochi Beach to day 3', { type: 'move_place', placeId: 'fort-kochi-beach', day: 3 }],
    ['Remove Fort Kochi Beach from day 2', { type: 'remove_place', placeId: 'fort-kochi-beach' }],
    ['Remove Strawberry Farm', { type: 'remove_place', placeId: 'vattavada-strawberry-farm' }],
    ['Add Muniyara Dolmens to day 2', { type: 'add_place', placeId: 'muniyara-dolmens', day: 2 }],
    ['Add Kolukkumalai Jeep Safari to day 3', { type: 'add_place', placeId: 'kolukkumalai-jeep-point', day: 3 }],
    ['Make the third day a free day', { type: 'clear_day', day: 3 }],
    ['Swap day 2 and day 3', { type: 'swap_days', day: 2, withDay: 3 }],
    ['Swap days 2 and 3', { type: 'swap_days', day: 2, withDay: 3 }],
    ['I arrive at Aluva railway station at 11 AM on day 1', { type: 'arrival', day: 1, time: '11:00', query: 'Aluva railway station', kind: 'station' }],
    ['My flight lands at 11am at Kochi airport on day 1', { type: 'arrival', day: 1, time: '11:00', query: 'Kochi airport', kind: 'airport' }],
    ['Start from Edappally on the first day at 2:30 pm', { type: 'arrival', day: 1, time: '14:30', query: 'Edappally', kind: 'landmark' }],
    ['Depart from Kochi airport at 8 PM on the last day', { type: 'airport', direction: 'departure', day: 5, time: '20:00', airport: 'cochin' }],
    ['end the trip at Cochin International airport as well', { type: 'endpoint', day: 5, time: '', query: 'Cochin International airport', kind: 'airport' }],
  ]
  for (const [request, expected] of cases) assert.deepEqual(interpretKeralaEdit(request, itinerary), expected, request)
  const action = interpretKeralaEdit(cases[0][0], itinerary)
  const result = applyKeralaEdit(itinerary, action).itinerary
  assert.ok(result.days[2].stops.some((stop) => stop.placeId === 'fort-kochi-beach'))
})

test('ending at a selected airport preserves visits and survives validation and subsequent edits', () => {
  const { itinerary } = editInput({ type: 'clear_day', day: 2 })
  itinerary.schedule[4].stops = itinerary.schedule[4].stops.slice(0, 1)
  const original = itinerary.schedule.flatMap((day) => day.stops.map((stop) => stop.placeId)).sort()
  const parsed = interpretKeralaEdit('end the trip at Cochin International airport as well', itinerary)
  const location = { name: 'Cochin International Airport', lat: 10.152, lng: 76.4019, kind: parsed.kind }
  const edited = applyKeralaEdit(itinerary, { ...parsed, location }).itinerary
  assert.deepEqual(edited.days[4].endPoint, { ...location, time: '' })
  assert.deepEqual(edited.days.flatMap((day) => day.stops.map((stop) => stop.placeId)).sort(), original)
  assert.ok(edited.days[4].stops.length, 'an unspecified flight must not clear the final day')
  const validated = validateKeralaItinerary(edited, {
    places: keralaTripDestination.places,
    days: itinerary.days,
    requiredRegionIds: itinerary.tripPreferences.requiredRegionIds,
    mustVisitPlaceIds: [],
    minStopsPerDay: 0,
    startAreaId: 'kochi',
    endAreaId: 'munnar',
    allowEmptyDays: true,
  })
  assert.deepEqual(validated.days[4].endPoint, edited.days[4].endPoint)
  const parsedAgain = parseKeralaItineraryEditRequest({
    request: 'make day 2 a free day',
    itinerary: { ...itinerary, version: 1, destinationId: 'kerala', schedule: validated.days },
  })
  assert.deepEqual(parsedAgain.itinerary.schedule[4].endPoint, edited.days[4].endPoint)
})

test('an endpoint can share a day with an arrival, and impossible deadlines are rejected', () => {
  const { itinerary } = editInput({ type: 'clear_day', day: 2 })
  itinerary.schedule[4].stops = itinerary.schedule[4].stops.slice(0, 1)
  itinerary.schedule[4].arrivalPoint = { name: 'Munnar', lat: 10.0889, lng: 77.0595, kind: 'landmark', time: '10:00' }
  itinerary.schedule[4].stops[0].startTime = '11:00'
  const location = { name: 'Cochin International Airport', lat: 10.152, lng: 76.4019, kind: 'airport' }
  const result = applyKeralaEdit(itinerary, { type: 'endpoint', day: 5, time: '', location }).itinerary
  assert.deepEqual(result.days[4].arrivalPoint, itinerary.schedule[4].arrivalPoint)
  assert.equal(result.days[4].endPoint.name, location.name)
  assert.equal(result.days[4].stops[0].startTime, '11:00')
  assert.throws(() => applyKeralaEdit(itinerary, { type: 'endpoint', day: 5, time: '09:00', location }), (error) =>
    error.status === 422 && /not enough time|enough time/.test(error.message))
})

test('an untimed final destination preserves even a busy final day and warns about late travel', () => {
  const { itinerary } = editInput({ type: 'clear_day', day: 2 })
  itinerary.schedule[4].stops.at(-1).startTime = '21:00'
  const stops = structuredClone(itinerary.schedule[4].stops)
  const location = { name: 'Cochin International Airport', lat: 10.152, lng: 76.4019, kind: 'airport' }
  const result = applyKeralaEdit(itinerary, { type: 'endpoint', day: 5, time: '', location })
  assert.deepEqual(result.itinerary.days[4].stops, stops)
  assert.ok(result.notes.some((note) => /run late/.test(note)))
  assert.ok(result.notes.some((note) => /No end time/.test(note)))
})

test('ambiguous and compound natural language requests do not become partial edits', () => {
  const { itinerary } = editInput({ type: 'clear_day', day: 2 })
  for (const request of [
    'Do not remove Fort Kochi Beach',
    'Don’t remove Fort Kochi Beach',
    'Remove Fort Kochi Beach and move Princess Street to day 3',
    'Move Fort Kochi Beach',
    'Move Fort Kochi Beach from day 4 to day 3',
    'Move Fort Kochi Beach to day 3 at 3 PM',
    'Remove Fort Kochi Beach and some other place',
    'Remove Fort Kochi Beach from day 4',
    'Arrive at the airport on day 1',
    'Depart from Kannur airport on day 5',
    'Make my trip more relaxing',
    'Arrive at Kochi airport at 25:00 on day 1',
    'Arrive at Kochi airport at 11 on day 1',
    'Arrive at Kochi airport at 7:00 in the evening on day 1',
    'Arrive at Kochi airport on day twenty',
    'Arrive at Kochi airport on Monday',
    'End the trip at Kochi airport on day 2',
    'End the trip at Kochi airport at 9 PM for my flight',
  ]) {
    assert.throws(() => interpretKeralaEdit(request, itinerary), (error) => error.status === 422, request)
  }
})
