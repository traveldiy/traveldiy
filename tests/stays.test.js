import assert from 'node:assert/strict'
import test from 'node:test'
import { ApiError, rankNightStays, recommendNightStays, recommendStays, stayCandidatesFor } from '../server/stays.js'

test('stay recommendations reject overnight areas outside the destination', async () => {
  await assert.rejects(
    recommendStays({
      destinationId: 'kochi',
      placeIds: ['chinese-fishing-nets'],
      tier: '4-star',
      overnightArea: 'Ubud',
    }),
    (error) => error instanceof ApiError && error.status === 400,
  )
})

test('stay suggestions prefer the AI-selected area and fall back when its tier is unavailable there', () => {
  const local = stayCandidatesFor('kochi', '4-star', 'Fort Kochi')
  assert.equal(local.areaMatched, true)
  assert.ok(local.candidates.every((hotel) => hotel.area === 'Fort Kochi'))

  const fallback = stayCandidatesFor('bali', '4-star', 'Uluwatu')
  assert.equal(fallback.areaMatched, false)
  assert.ok(fallback.candidates.length > 0)
  assert.ok(fallback.candidates.every((hotel) => hotel.area !== 'Uluwatu'))
})

test('nightly lodging suggestions prioritize the last stop and next day without duplicating a property', () => {
  const stays = [
    { name: 'Far', lat: 10.3, lng: 76 },
    { name: 'Near', lat: 10.01, lng: 76 },
    { name: 'Near', lat: 10.01001, lng: 76 },
  ]
  const ranked = rankNightStays(stays, { lat: 10, lng: 76 }, { lat: 10.1, lng: 76 })
  assert.deepEqual(ranked.map((stay) => stay.name), ['Near', 'Far'])
})

test('nightly lodging lookup rejects an unknown area or attraction', async () => {
  await assert.rejects(recommendNightStays({ destinationId: 'kerala', overnightArea: 'Bali', placeIds: [] }), ApiError)
  await assert.rejects(recommendNightStays({ destinationId: 'kerala', overnightArea: 'Munnar', placeIds: ['unknown'] }), ApiError)
})

test('nightly lodging lookup uses mapped lodging within the recommended area', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => new Response(JSON.stringify({ features: [
    { properties: { name: 'Munnar Hotel', city: 'Munnar', osm_key: 'tourism', osm_value: 'hotel' }, geometry: { coordinates: [77.05, 10.09] } },
    { properties: { name: 'Munnar Restaurant', city: 'Munnar', osm_key: 'amenity', osm_value: 'restaurant' }, geometry: { coordinates: [77.05, 10.09] } },
    { properties: { name: 'Kochi Hotel', city: 'Kochi', osm_key: 'tourism', osm_value: 'hotel' }, geometry: { coordinates: [76.3, 10] } },
  ] }), { status: 200 })
  try {
    const result = await recommendNightStays({ destinationId: 'kerala', overnightArea: 'Munnar', placeIds: ['munnar-tea-country'] })
    assert.deepEqual(result.stays.map((stay) => stay.name), ['Munnar Hotel'])
  } finally {
    globalThis.fetch = originalFetch
  }
})
