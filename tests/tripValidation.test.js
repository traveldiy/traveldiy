import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isValidSavedTrip } from '../src/tripValidation.js'

const destination = { places: [{ id: 'one' }, { id: 'two' }] }
const diets = [{ value: 'ANY' }, { value: 'VEGAN' }]
const trip = {
  placeIds: ['one', 'two'],
  startDate: '2028-02-29',
  startTime: '09:00',
  days: 3,
  travelers: 2,
  transport: 'TRANSIT',
  dietPreference: 'VEGAN',
}
const valid = (value) => isValidSavedTrip(value, destination, diets)

test('accepts a complete saved trip', () => {
  assert.equal(valid(trip), true)
})

test('accepts legacy saved trips with removed budget and currency fields', () => {
  assert.equal(valid({ ...trip, budget: 1000, currency: 'INR' }), true)
})

test('rejects saved trips with missing, duplicate, or unavailable places', () => {
  assert.equal(valid({ ...trip, placeIds: [] }), false)
  assert.equal(valid({ ...trip, placeIds: ['one', 'one'] }), false)
  assert.equal(valid({ ...trip, placeIds: ['unknown'] }), false)
})

test('rejects invalid date, time, and trip preferences', () => {
  assert.equal(valid({ ...trip, startDate: '2027-02-29' }), false)
  assert.equal(valid({ ...trip, startTime: '25:00' }), false)
  assert.equal(valid({ ...trip, days: 0 }), false)
  assert.equal(valid({ ...trip, dietPreference: 'unknown' }), false)
})
