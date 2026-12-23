import assert from 'node:assert/strict'
import test from 'node:test'
import { keralaTripDestination } from '../src/destinations.js'
import { keralaInterests, keralaPlanningAreas } from '../src/keralaPlaces.js'
import { buildKeralaEditPrompt, buildKeralaPrompt, keralaItinerarySchema, keralaPlanResponseSchema, validateKeralaItinerary } from '../server/itinerary.js'
import { parseKeralaItineraryEditRequest, parseKeralaPlanRequest } from '../server/keralaPlan.js'

const places = [
  'fort-kochi-beach',
  'chinese-fishing-nets',
  'varkala-cliff',
  'varkala-beach',
  'top-station',
].map((id) => keralaTripDestination.places.find((place) => place.id === id))

const stop = (placeId) => ({ placeId, startTime: '09:00', tip: 'Check local conditions before you go.' })
const day = (area, stops) => ({
  theme: `Explore ${area}`,
  travelNote: '',
  overnightArea: area,
  stops,
})
const itinerary = {
  summary: 'A two-day coastal trip.',
  days: [
    day('Kochi', [stop('fort-kochi-beach'), stop('chinese-fishing-nets')]),
    day('Varkala', [stop('varkala-cliff'), stop('varkala-beach')]),
  ],
  tips: ['Check local conditions.', 'Carry water.', 'Allow time for transfers.'],
}
const validationInput = {
  places,
  days: 2,
  minStopsPerDay: 2,
  requiredRegionIds: ['kochi', 'varkala'],
  mustVisitPlaceIds: ['fort-kochi-beach', 'varkala-cliff'],
  startAreaId: 'kochi',
  endAreaId: 'varkala',
}

test('Kerala itinerary schema requires day themes, travel notes, overnight areas, and stops', () => {
  assert.equal(keralaItinerarySchema.type, 'object')
  assert.deepEqual(keralaItinerarySchema.required, ['summary', 'days', 'tips'])
  assert.equal(keralaItinerarySchema.additionalProperties, false)
  assert.deepEqual(keralaPlanResponseSchema.required, ['summary', 'days', 'tips', 'viability', 'viabilityReason'])
  assert.deepEqual(keralaPlanResponseSchema.properties.viability.enum, ['viable', 'not_viable'])
  assert.deepEqual(
    keralaItinerarySchema.properties.days.items.required,
    ['theme', 'travelNote', 'overnightArea', 'stops'],
  )
})

test('Kerala prompt carries day count, interest, route, and must-visit context', () => {
  const prompt = buildKeralaPrompt({
    places,
    days: 2,
    travelers: 2,
    transport: 'DRIVE',
    dietPreference: 'ANY',
    startDate: '2032-02-29',
    startTime: '09:00',
    interests: ['scenic', 'beaches'],
    pace: 'balanced',
    startArea: 'Kochi',
    endArea: 'Trivandrum',
    requiredRegionIds: ['kochi', 'varkala'],
    mustVisitPlaceIds: ['varkala-cliff'],
    minStopsPerDay: 2,
  })

  assert.match(prompt, /complete 2-day itinerary across Kerala/)
  assert.match(prompt, /NON-NEGOTIABLE OUTPUT CONTRACT/)
  assert.match(prompt, /FEASIBILITY GATE/)
  assert.match(prompt, /Return viability "not_viable"/)
  assert.match(prompt, /If feasible, return viability "viable" and an empty viabilityReason/)
  assert.match(prompt, /Return exactly 2 day objects/)
  assert.match(prompt, /genuine long-distance transfer between distant regions may have fewer stops/)
  assert.match(prompt, /Never repeat a stop to meet a daily minimum/)
  assert.match(prompt, /scenic views, beaches and coast/)
  assert.match(prompt, /Must include at least one place in each required area: Kochi \(kochi\), Varkala \(varkala\)/)
  assert.match(prompt, /Must include these exact places: Varkala Cliff \(varkala-cliff\)/)
  assert.match(prompt, /Treat Kochi and Trivandrum as arrival and departure areas for route planning, not mandatory sightseeing stops/)
  assert.match(prompt, /Sightseeing stops and overnight bases must be limited to these selected areas/)
  assert.match(prompt, /Trip start date: 2032-02-29/)
  assert.match(prompt, /Do not invent exact drive times/)
  for (const place of places) assert.ok(prompt.includes(place.id))
})

test('Kerala prompt keeps exact trip length binding when no must-visit places are selected', () => {
  const promptInput = {
    places,
    days: 5,
    travelers: 2,
    transport: 'DRIVE',
    dietPreference: 'ANY',
    startDate: '2032-02-29',
    startTime: '09:00',
    interests: ['scenic', 'beaches'],
    pace: 'balanced',
    startArea: 'Kochi',
    endArea: 'Trivandrum',
    requiredRegionIds: [],
    mustVisitPlaceIds: [],
    minStopsPerDay: 1,
  }
  const prompt = buildKeralaPrompt(promptInput)
  const retryPrompt = buildKeralaPrompt(promptInput, { retry: true })

  assert.match(prompt, /Return exactly 5 day objects/)
  assert.match(prompt, /No individual place is mandatory/)
  assert.match(prompt, /do not treat an empty must-visit list as a missing requirement/)
  assert.match(retryPrompt, /previous draft failed server-side validation/i)
  assert.match(retryPrompt, /exact day count, normal-day stop count, transfer-day exception, known place IDs, area requirements, overnight base names, or valid times/)
})

test('Kerala itinerary validator accepts distinct stops across required areas', () => {
  const result = validateKeralaItinerary(itinerary, validationInput)
  assert.equal(result.days.length, 2)
  assert.equal(result.days[1].overnightArea, 'Varkala')
  assert.equal(result.days[1].stops[0].placeId, 'varkala-cliff')
})

test('a selected-area plan rejects unselected sightseeing stops and overnight bases', () => {
  const input = {
    ...validationInput,
    requiredRegionIds: ['varkala'],
    mustVisitPlaceIds: [],
    startAreaId: 'kochi',
    endAreaId: 'kochi',
    days: 1,
  }
  const selectedDay = day('Varkala', [stop('varkala-cliff'), stop('varkala-beach')])
  assert.ok(validateKeralaItinerary({ ...itinerary, days: [selectedDay] }, input))
  assert.equal(validateKeralaItinerary({ ...itinerary, days: [{ ...selectedDay, overnightArea: 'Kochi' }] }, input), null)
  assert.equal(validateKeralaItinerary({ ...itinerary, days: [day('Varkala', [stop('varkala-cliff'), stop('fort-kochi-beach')])] }, input), null)
})

test('Kerala itinerary validator allows fewer unique stops on an explained long regional transfer', () => {
  const transferPlaces = ['soochipara-falls', 'edakkal-caves', 'munnar-tea-country', 'top-station']
    .map((id) => keralaTripDestination.places.find((place) => place.id === id))
  const transferInput = {
    places: transferPlaces,
    days: 2,
    minStopsPerDay: 2,
    requiredRegionIds: ['wayanad', 'munnar'],
    mustVisitPlaceIds: [],
    startAreaId: 'wayanad',
    endAreaId: 'munnar',
  }
  const transferDays = [
    day('Wayanad', [stop('soochipara-falls'), stop('edakkal-caves')]),
    {
      ...day('Munnar', [stop('munnar-tea-country')]),
      travelNote: 'Long road transfer from Wayanad to Munnar; keep one stop after arrival.',
    },
  ]
  const result = validateKeralaItinerary({ ...itinerary, days: transferDays }, transferInput)

  assert.ok(result)
  assert.equal(result.days[1].stops.length, 1)
  assert.equal(result.days[1].stops[0].placeId, 'munnar-tea-country')
  assert.equal(validateKeralaItinerary({
    ...itinerary,
    days: [transferDays[0], { ...transferDays[1], travelNote: '' }],
  }, transferInput), null)
  assert.equal(validateKeralaItinerary({
    ...itinerary,
    days: [transferDays[0], {
      ...transferDays[1],
      stops: [stop('soochipara-falls')],
      travelNote: 'Long road transfer from Wayanad to Munnar.',
    }],
  }, transferInput), null)
})

test('Kerala itinerary validator permits a no-stop transfer day only with a real regional move and explanation', () => {
  const transferPlaces = ['soochipara-falls', 'edakkal-caves', 'munnar-tea-country', 'top-station']
    .map((id) => keralaTripDestination.places.find((place) => place.id === id))
  const transferInput = {
    places: transferPlaces,
    days: 3,
    minStopsPerDay: 2,
    requiredRegionIds: ['wayanad', 'munnar'],
    mustVisitPlaceIds: [],
    startAreaId: 'wayanad',
    endAreaId: 'munnar',
  }
  const result = validateKeralaItinerary({
    ...itinerary,
    days: [
      day('Wayanad', [stop('soochipara-falls'), stop('edakkal-caves')]),
      {
        ...day('Munnar', []),
        travelNote: 'Transfer from Wayanad to Munnar by road; allow time for the journey.',
      },
      day('Munnar', [stop('munnar-tea-country'), stop('top-station')]),
    ],
  }, transferInput)

  assert.ok(result)
  assert.equal(result.days[1].stops.length, 0)
})

test('Kerala itinerary validator rejects empty days, duplicate or unknown stops, and missing areas', () => {
  const withDays = (days) => ({ ...itinerary, days })

  assert.equal(validateKeralaItinerary(withDays([
    day('Kochi', [stop('fort-kochi-beach'), stop('chinese-fishing-nets')]),
    day('Varkala', []),
  ]), validationInput), null)
  assert.equal(validateKeralaItinerary(withDays([
    day('Kochi', [stop('fort-kochi-beach'), stop('fort-kochi-beach')]),
    day('Varkala', [stop('varkala-cliff'), stop('varkala-beach')]),
  ]), validationInput), null)
  assert.equal(validateKeralaItinerary(withDays([
    day('Kochi', [stop('not-a-place'), stop('chinese-fishing-nets')]),
    day('Varkala', [stop('varkala-cliff'), stop('varkala-beach')]),
  ]), validationInput), null)
  assert.equal(validateKeralaItinerary(withDays([
    day('Kochi', [stop('fort-kochi-beach'), stop('chinese-fishing-nets')]),
    day('Kochi', [stop('fort-kochi-beach'), stop('chinese-fishing-nets')]),
  ]), validationInput), null)
  assert.ok(validateKeralaItinerary(withDays([
    day('Varkala', [stop('varkala-cliff'), stop('varkala-beach')]),
    day('Kochi', [stop('fort-kochi-beach'), stop('chinese-fishing-nets')]),
  ]), validationInput))
  assert.equal(validateKeralaItinerary(withDays([
    day('Kochi', [{ ...stop('fort-kochi-beach'), startTime: '99:99' }, stop('chinese-fishing-nets')]),
    day('Varkala', [stop('varkala-cliff'), stop('varkala-beach')]),
  ]), validationInput), null)
  assert.equal(validateKeralaItinerary(withDays([
    day('Kochi', [stop('chinese-fishing-nets'), stop('top-station')]),
    day('Varkala', [stop('varkala-cliff'), stop('varkala-beach')]),
  ]), validationInput), null)
})

test('Kerala itinerary editor accepts an explained airport transfer day without inventing a stop', () => {
  const transferItinerary = {
    ...itinerary,
    days: [
      itinerary.days[0],
      itinerary.days[1],
      day('', []),
    ].map((item, index) => index === 2 ? {
      ...item,
      theme: 'Departure',
      travelNote: 'Travel to Cochin International Airport for the flight home; confirm flight and transfer times.',
    } : item),
  }
  const result = validateKeralaItinerary(transferItinerary, {
    ...validationInput,
    days: 3,
    minStopsPerDay: 0,
    allowEmptyDays: true,
  })

  assert.ok(result)
  assert.equal(result.days[2].stops.length, 0)
  assert.equal(result.days[2].overnightArea, '')
  assert.equal(validateKeralaItinerary({
    ...transferItinerary,
    days: [...transferItinerary.days.slice(0, 2), day('', [])],
  }, {
    ...validationInput,
    days: 3,
    minStopsPerDay: 0,
    allowEmptyDays: true,
  }), null)
})

test('Kerala plan request limits places to selected areas and retains transit preferences', () => {
  const request = {
    days: 2,
    travelers: 2,
    startDate: '2032-02-29',
    interests: ['beaches'],
    requiredRegionIds: ['varkala'],
    mustVisitPlaceIds: ['varkala-cliff'],
    startArea: 'kochi',
    endArea: 'trivandrum',
    pace: 'balanced',
    transport: 'DRIVE',
    dietPreference: 'ANY',
    startTime: '09:00',
  }
  const parsed = parseKeralaPlanRequest(request)

  assert.equal(parsed.days, 2)
  assert.ok(parsed.places.every((place) => place.regionId === 'varkala'))
  assert.equal(parsed.startAreaId, 'kochi')
  assert.equal(parsed.endAreaId, 'trivandrum')
  assert.deepEqual(parsed.mustVisitPlaceIds, ['varkala-cliff'])
  assert.ok(parsed.places.some((place) => place.id === 'varkala-cliff'))
  assert.throws(() => parseKeralaPlanRequest({ ...request, startDate: '2031-02-29' }), (error) => error.status === 400)
  assert.throws(() => parseKeralaPlanRequest({ ...request, startArea: 'unknown' }), (error) => error.status === 400)
  assert.throws(() => parseKeralaPlanRequest({ ...request, mustVisitPlaceIds: ['not-a-place'] }), (error) => error.status === 400)
  assert.throws(() => parseKeralaPlanRequest({
    ...request,
    days: 1,
    requiredRegionIds: ['kochi', 'varkala'],
  }), (error) => error.status === 422 && /not viable/.test(error.message))
  assert.throws(() => parseKeralaPlanRequest({
    ...request,
    requiredRegionIds: [],
  }), (error) => error.status === 400)
  assert.throws(() => parseKeralaPlanRequest({
    ...request,
    days: 1,
    requiredRegionIds: ['kochi'],
    mustVisitPlaceIds: keralaTripDestination.places
      .filter((place) => place.regionId === 'kochi')
      .slice(0, 5)
      .map((place) => place.id),
  }), (error) => error.status === 422 && /not viable/.test(error.message))
})

test('Kerala itinerary edit request validates and keeps the existing itinerary context', () => {
  const currentItinerary = {
    version: 1,
    destinationId: 'kerala',
    startDate: '2032-02-29',
    startTime: '09:00',
    days: 3,
    travelers: 2,
    transport: 'DRIVE',
    dietPreference: 'ANY',
    tripPreferences: {
      interests: ['beaches'],
      requiredRegionIds: ['kochi', 'varkala'],
      mustVisitPlaceIds: ['varkala-cliff'],
      pace: 'balanced',
      startArea: 'kochi',
      endArea: 'trivandrum',
    },
    schedule: [
      { label: 'Day 1', theme: 'Kochi', travelNote: '', overnightArea: 'Kochi', stops: [stop('fort-kochi-beach'), stop('chinese-fishing-nets')] },
      { label: 'Day 2', theme: 'Varkala', travelNote: '', overnightArea: 'Varkala', stops: [stop('varkala-cliff'), stop('varkala-beach')] },
      { label: 'Day 3', theme: 'Departure', travelNote: 'Travel to Cochin International Airport for the flight home.', overnightArea: '', stops: [] },
    ],
  }
  const parsed = parseKeralaItineraryEditRequest({
    request: 'Make day 3 an airport departure day.',
    itinerary: currentItinerary,
  })

  assert.equal(parsed.itinerary.days, 3)
  assert.equal(parsed.itinerary.schedule[2].stops.length, 0)
  const prompt = buildKeralaEditPrompt(parsed)
  assert.match(prompt, /airport arrival or departure/)
  assert.match(prompt, /Make day 3 an airport departure day/)
  assert.match(prompt, /Each day can have at most 4 attraction stops/)
  assert.match(prompt, /Arrival and departure areas are transit preferences, not mandatory sightseeing areas/)
  assert.match(prompt, /an airport is not an attraction stop and does not satisfy an attraction-area requirement/)
  const airportPrompt = buildKeralaEditPrompt({
    request: 'Travel from Cochin International Airport on day 1 and return to it on day 5.',
    itinerary: {
      ...parsed.itinerary,
      days: 5,
      tripPreferences: { ...parsed.itinerary.tripPreferences, endArea: 'munnar' },
    },
  })
  assert.match(airportPrompt, /Arrival and departure areas are transit preferences, not mandatory sightseeing areas/)
  assert.match(airportPrompt, /airport outside the selected departure area/)
  assert.throws(() => parseKeralaItineraryEditRequest({
    request: 'Make day 3 an airport departure day.',
    itinerary: {
      ...currentItinerary,
      schedule: [...currentItinerary.schedule.slice(0, 2), { ...currentItinerary.schedule[2], travelNote: '' }],
    },
  }), (error) => error.status === 400)
  assert.throws(() => parseKeralaItineraryEditRequest({
    request: 'x'.repeat(1001),
    itinerary: currentItinerary,
  }), (error) => error.status === 400)
})

test('Kerala catalogue has unique place IDs, valid areas, and interest tags', () => {
  const placeIds = keralaTripDestination.places.map((place) => place.id)
  const areaIds = new Set(keralaPlanningAreas.map((area) => area.id))
  const interestIds = new Set(keralaInterests.map((interest) => interest.id))

  assert.equal(new Set(placeIds).size, placeIds.length)
  for (const place of keralaTripDestination.places) {
    assert.ok(areaIds.has(place.regionId), `${place.id} has an unknown area`)
    assert.ok(place.interests.length > 0)
    assert.ok(place.interests.every((interest) => interestIds.has(interest)))
    if (place.locationPending) {
      assert.equal(place.lat, undefined)
      assert.equal(place.lng, undefined)
    } else {
      assert.ok(Number.isFinite(place.lat) && Number.isFinite(place.lng))
    }
  }
})
