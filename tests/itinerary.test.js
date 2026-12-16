import assert from 'node:assert/strict'
import test from 'node:test'
import { destinations } from '../src/destinations.js'
import { buildPrompt, itinerarySchema, validateItinerary } from '../server/itinerary.js'

const input = { destination: destinations.find((item) => item.id === 'kochi'), placeIds: ['a', 'b'], days: 2 }
const stop = (placeId) => ({ placeId, startTime: '09:00', tip: 'Go early.' })
const day = (stops, overnightArea = 'Fort Kochi') => ({ theme: 'x', overnightArea, stops })

test('itinerary schema is valid for strict OpenAI structured output', () => {
  assert.equal(itinerarySchema.type, 'object')
  assert.deepEqual(itinerarySchema.required, ['summary', 'days', 'tips'])
  assert.equal(itinerarySchema.additionalProperties, false)
  assert.deepEqual(itinerarySchema.properties.days.items.required, ['theme', 'overnightArea', 'stops'])
  assert.equal(itinerarySchema.properties.days.items.additionalProperties, false)
  assert.equal(itinerarySchema.properties.days.items.properties.stops.items.additionalProperties, false)
  assert.deepEqual(
    itinerarySchema.properties.days.items.properties.stops.items.required,
    ['placeId', 'startTime', 'tip'],
  )
})

test('planner prompt includes venue context and schedules explicit scenic and performance timing', () => {
  const destination = destinations.find((item) => item.id === 'kochi')
  const placeIds = ['kathakali-performance', 'fort-kochi-beach']
  const prompt = buildPrompt({
    destination,
    placeIds,
    days: 1,
    travelers: 1,
    transport: 'DRIVE',
    dietPreference: 'ANY',
    startTime: '09:00',
    stay: null,
  })

  assert.match(prompt, /visit context: The performance starts at 17:00/)
  assert.match(prompt, /visit context: Stroll the seafront/)
  assert.match(prompt, /schedule those visits at the stated time/)
  assert.match(prompt, /beaches and scenic viewpoints can suit early morning or late afternoon\/evening/)
  assert.match(prompt, /overnightArea to exactly one of these area names/)
  assert.match(prompt, /Fort Kochi \(approx hotel-area coordinates/)
  assert.match(prompt, /Ernakulam \(approx hotel-area coordinates/)
  assert.doesNotMatch(prompt, /budget/i)
  assert.doesNotMatch(prompt, /id: chinese-fishing-nets/)
})

test('accepts an itinerary that uses each place once', () => {
  const result = validateItinerary({ summary: 's', tips: ['t'], days: [day([stop('a')]), day([stop('b')])] }, input)
  assert.equal(result.days.length, 2)
  assert.equal(result.days[0].overnightArea, 'Fort Kochi')
})

test('rejects invented, duplicated, or missing places and wrong day counts', () => {
  const make = (days) => ({ summary: 's', tips: [], days })
  assert.equal(validateItinerary(make([day([stop('a'), stop('zzz')]), day([])]), input), null)
  assert.equal(validateItinerary(make([day([stop('a')]), day([stop('a')])]), input), null)
  assert.equal(validateItinerary(make([day([stop('a')]), day([])]), input), null)
  assert.equal(validateItinerary(make([day([stop('a'), stop('b')])]), input), null)
  assert.equal(validateItinerary(make([day([stop('a')], 'Ubud'), day([stop('b')])]), input), null)
})
