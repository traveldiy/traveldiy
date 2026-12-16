import assert from 'node:assert/strict'
import test from 'node:test'
import { savedTripHref } from '../src/savedTrips.js'

test('saved Kerala itineraries open by their account document ID', () => {
  assert.equal(savedTripHref({
    id: 'trip 123',
    destinationId: 'kerala',
    workingItinerary: { version: 1 },
  }), '#/itinerary/kerala?tripId=trip%20123')
})

test('saved destination plans reopen in their matching planner', () => {
  assert.equal(savedTripHref({ id: 'bali-trip', destinationId: 'bali' }), '#/plan/bali?tripId=bali-trip')
})

test('unsupported saved trips do not produce a broken route', () => {
  assert.equal(savedTripHref({ id: 'broken-trip', destinationId: 'unknown' }), null)
  assert.equal(savedTripHref({ id: 'old-kerala-trip', destinationId: 'kerala' }), null)
})
