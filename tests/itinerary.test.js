import assert from 'node:assert/strict'
import test from 'node:test'
import { itinerarySchema, validateItinerary } from '../server/itinerary.js'

const input = { placeIds: ['a', 'b'], days: 2 }
const stop = (placeId) => ({ placeId, startTime: '09:00', tip: 'Go early.' })

test('itinerary schema is valid for strict OpenAI structured output', () => {
  assert.equal(itinerarySchema.type, 'object')
  assert.deepEqual(itinerarySchema.required, ['summary', 'days', 'tips'])
  assert.equal(itinerarySchema.additionalProperties, false)
  assert.deepEqual(itinerarySchema.properties.days.items.required, ['theme', 'stops'])
  assert.equal(itinerarySchema.properties.days.items.additionalProperties, false)
  assert.equal(itinerarySchema.properties.days.items.properties.stops.items.additionalProperties, false)
  assert.deepEqual(
    itinerarySchema.properties.days.items.properties.stops.items.required,
    ['placeId', 'startTime', 'tip'],
  )
})

test('accepts an itinerary that uses each place once', () => {
  const result = validateItinerary({ summary: 's', tips: ['t'], days: [{ theme: 'x', stops: [stop('a')] }, { theme: 'y', stops: [stop('b')] }] }, input)
  assert.equal(result.days.length, 2)
})

test('rejects invented, duplicated, or missing places and wrong day counts', () => {
  const make = (days) => ({ summary: 's', tips: [], days })
  assert.equal(validateItinerary(make([{ theme: '', stops: [stop('a'), stop('zzz')] }, { theme: '', stops: [] }]), input), null)
  assert.equal(validateItinerary(make([{ theme: '', stops: [stop('a')] }, { theme: '', stops: [stop('a')] }]), input), null)
  assert.equal(validateItinerary(make([{ theme: '', stops: [stop('a')] }, { theme: '', stops: [] }]), input), null)
  assert.equal(validateItinerary(make([{ theme: '', stops: [stop('a'), stop('b')] }]), input), null)
})
