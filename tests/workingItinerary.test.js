import assert from 'node:assert/strict'
import test from 'node:test'
import { destinations, keralaTripDestination } from '../src/destinations.js'
import { mapsDirectionsUrl, mapsRestaurantSearchUrl, normalizeWorkingItinerary, restoreSavedItinerary, scheduleFromDraft } from '../src/itineraryStorage.js'
import { nightStaysFor } from '../src/savedPlan.js'

const destination = destinations.find((item) => item.id === 'kochi')

function trip(overrides = {}) {
  return {
    version: 1,
    destinationId: destination.id,
    tripKey: 'saved:test-trip',
    savedTripId: 'test-trip',
    startDate: '2026-12-14',
    startTime: '09:00',
    days: 1,
    travelers: 2,
    budget: 100,
    currency: 'INR',
    transport: 'DRIVE',
    dietPreference: 'ANY',
    placeIds: ['chinese-fishing-nets'],
    schedule: [{
      label: 'Mon, Dec 14',
      theme: '',
      stops: [{ placeId: 'chinese-fishing-nets', startTime: '09:00', tip: 'Arrive early.' }],
    }],
    stayChoice: { mode: 'need', tier: '4-star', own: null },
    stayState: { stays: [], assignments: [] },
    aiExtra: null,
    completedPlaceIds: [],
    ...overrides,
  }
}

test('serializes a draft in its displayed stop order with times and tips', () => {
  const schedule = scheduleFromDraft([{
    label: 'Day one',
    theme: 'Waterfront',
    places: [destination.places[0]],
    stopInfo: { [destination.places[0].id]: { startTime: '09:30', tip: 'Go early.' } },
  }])
  assert.deepEqual(schedule[0].stops, [{ placeId: destination.places[0].id, startTime: '09:30', tip: 'Go early.' }])
})

test('validates working itinerary places and retains only valid completion progress', () => {
  const normalized = normalizeWorkingItinerary(trip({
    completedPlaceIds: ['chinese-fishing-nets', 'not-a-place'],
  }), destination)
  assert.deepEqual(normalized.completedPlaceIds, ['chinese-fishing-nets'])
  assert.equal(normalized.schedule[0].stops[0].placeId, 'chinese-fishing-nets')
  assert.equal('budget' in normalized, false)
  assert.equal('currency' in normalized, false)
})

test('a one-day working itinerary does not require an overnight stay', () => {
  const saved = normalizeWorkingItinerary(trip({
    destinationId: 'kerala',
    stayState: { perNight: true, stays: [], assignments: [] },
  }), keralaTripDestination)
  const restored = restoreSavedItinerary({ destinationId: 'kerala', workingItinerary: saved }, 'trip-id', keralaTripDestination)
  assert.equal(restored.days, 1)
  assert.deepEqual(nightStaysFor(restored.stayState, restored.days), [])
  assert.equal(restored.schedule[0].stops[0].placeId, 'chinese-fishing-nets')
})

test('restores a saved account itinerary using its Firestore ID', () => {
  const savedItinerary = trip({ destinationId: 'kerala' })
  const restored = restoreSavedItinerary({
    destinationId: 'kerala',
    workingItinerary: savedItinerary,
  }, 'firestore-trip-id', keralaTripDestination)

  assert.equal(restored.savedTripId, 'firestore-trip-id')
  assert.equal(restored.schedule[0].stops[0].placeId, 'chinese-fishing-nets')
  assert.equal(restoreSavedItinerary({
    destinationId: 'kochi',
    workingItinerary: savedItinerary,
  }, 'firestore-trip-id', keralaTripDestination), null)
})

test('preserves selected and unselected nights in a saved Kerala itinerary', () => {
  const saved = normalizeWorkingItinerary(trip({
    destinationId: 'kerala',
    days: 3,
    schedule: [
      { label: 'Day one', stops: [{ placeId: 'chinese-fishing-nets' }] },
      { label: 'Day two', stops: [] },
      { label: 'Day three', stops: [] },
    ],
    stayState: {
      perNight: true,
      stays: [{ key: 'hotel', name: 'Selected stay', lat: 10, lng: 76 }],
      assignments: [-1, 0],
    },
  }), keralaTripDestination)
  const restored = restoreSavedItinerary({ destinationId: 'kerala', workingItinerary: saved }, 'trip-id', keralaTripDestination)
  assert.deepEqual(nightStaysFor(restored.stayState, 3).map((stay) => stay?.name || null), [null, 'Selected stay'])
})

test('rejects duplicate or unknown itinerary stops', () => {
  assert.equal(normalizeWorkingItinerary(trip({
    schedule: [{
      label: 'Day one',
      stops: [
        { placeId: 'chinese-fishing-nets' },
        { placeId: 'chinese-fishing-nets' },
      ],
    }],
  }), destination), null)
  assert.equal(normalizeWorkingItinerary(trip({
    placeIds: ['unknown-place'],
    schedule: [{ label: 'Day one', stops: [{ placeId: 'unknown-place' }] }],
  }), destination), null)
})

test('preserves selected Kerala must-visit places that belong to selected areas', () => {
  const saved = normalizeWorkingItinerary({
    ...trip(),
    destinationId: 'kerala',
    placeIds: ['varkala-cliff'],
    schedule: [{
      label: 'Day one',
      stops: [{ placeId: 'varkala-cliff', startTime: '09:00', tip: 'Check local conditions.' }],
    }],
    tripPreferences: {
      requiredRegionIds: ['varkala'],
      mustVisitPlaceIds: ['varkala-cliff', 'fort-kochi-beach', 'not-a-place'],
    },
  }, keralaTripDestination)

  assert.deepEqual(saved.tripPreferences.mustVisitPlaceIds, ['varkala-cliff'])
})

test('creates a Google Maps directions link in the trip travel mode', () => {
  const url = new URL(mapsDirectionsUrl(destination.places[0], 'TRANSIT'))
  assert.equal(url.origin, 'https://www.google.com')
  assert.equal(url.searchParams.get('destination'), `${destination.places[0].lat},${destination.places[0].lng}`)
  assert.equal(url.searchParams.get('travelmode'), 'transit')
})

test('preserves a selected arrival point through draft and saved itinerary and uses it as directions origin', () => {
  const arrivalPoint = { name: 'Aluva Railway Station', lat: 10.107, lng: 76.351, kind: 'station', time: '10:00' }
  const schedule = scheduleFromDraft([{
    label: 'Day one',
    arrivalPoint,
    places: [destination.places.find((place) => place.id === 'chinese-fishing-nets')],
  }])
  const saved = normalizeWorkingItinerary(trip({ destinationId: 'kerala', schedule }), keralaTripDestination)
  assert.deepEqual(saved.schedule[0].arrivalPoint, arrivalPoint)
  const restored = restoreSavedItinerary({ destinationId: 'kerala', workingItinerary: saved }, 'trip-id', keralaTripDestination)
  assert.deepEqual(restored.schedule[0].arrivalPoint, arrivalPoint)
  const url = new URL(mapsDirectionsUrl(destination.places[0], 'DRIVE', restored.schedule[0].arrivalPoint))
  assert.equal(url.searchParams.get('origin'), '10.107,76.351')
  assert.equal(normalizeWorkingItinerary(trip({ destinationId: 'kerala', schedule: [{ ...schedule[0], arrivalPoint: { ...arrivalPoint, lat: 90 } }] }), keralaTripDestination), null)
})

test('preserves a final destination through draft and saved itinerary', () => {
  const endPoint = { name: 'Cochin International Airport', lat: 10.152, lng: 76.4019, kind: 'airport', time: '' }
  const schedule = scheduleFromDraft([{
    label: 'Day one',
    endPoint,
    places: [destination.places.find((place) => place.id === 'chinese-fishing-nets')],
  }])
  const saved = normalizeWorkingItinerary(trip({ destinationId: 'kerala', schedule }), keralaTripDestination)
  const restored = restoreSavedItinerary({ destinationId: 'kerala', workingItinerary: saved }, 'trip-id', keralaTripDestination)
  assert.deepEqual(restored.schedule[0].endPoint, endPoint)
  const url = new URL(mapsDirectionsUrl(endPoint, 'DRIVE', destination.places[0]))
  assert.equal(url.searchParams.get('destination'), `${endPoint.lat},${endPoint.lng}`)
  assert.equal(url.searchParams.get('origin'), `${destination.places[0].lat},${destination.places[0].lng}`)
  assert.equal(normalizeWorkingItinerary(trip({ destinationId: 'kerala', schedule: [{ ...schedule[0], endPoint: { ...endPoint, lat: 90 } }] }), keralaTripDestination), null)
})

test('creates Google Maps restaurant searches from the saved food preference', () => {
  const searches = [
    ['ANY', 'restaurants near me'],
    ['VEGETARIAN', 'vegetarian restaurants near me'],
    ['PURE_VEGETARIAN', 'pure vegetarian restaurants near me'],
    ['VEGAN', 'vegan restaurants near me'],
  ]

  for (const [dietPreference, expectedQuery] of searches) {
    const savedItinerary = normalizeWorkingItinerary(trip({ dietPreference }), destination)
    const url = new URL(mapsRestaurantSearchUrl(savedItinerary.dietPreference))
    assert.equal(url.origin, 'https://www.google.com')
    assert.equal(url.pathname, '/maps/search/')
    assert.equal(url.searchParams.get('api'), '1')
    assert.equal(url.searchParams.get('query'), expectedQuery)
  }
})
