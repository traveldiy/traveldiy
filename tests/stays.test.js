import assert from 'node:assert/strict'
import test from 'node:test'
import { ApiError, localityStays, rankNightStays, recommendNightStays, recommendStays, stayCandidatesFor } from '../server/stays.js'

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

test('nightly lodging lookup uses mapped lodging and available star tags near the recommended area', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url) => new Response(JSON.stringify(String(url).includes('nominatim') ? [
    { lat: '10.09', lon: '77.06', display_name: 'Munnar, Kerala, India' },
  ] : { elements: [
    { lat: 10.09, lon: 77.05, tags: { name: 'Munnar Hotel', tourism: 'hotel', stars: '4' } },
    { center: { lat: 10.091, lon: 77.055 }, tags: { name: 'Hostel', tourism: 'hostel' } },
    { lat: 10.09, lon: 77.051, tags: { name: 'No Rating Hotel', tourism: 'hotel' } },
    { lat: 10, lon: 76.3, tags: { name: 'Far Hotel', tourism: 'hotel', stars: '5' } },
  ] }), { status: 200 })
  try {
    const result = await recommendNightStays({ destinationId: 'kerala', overnightArea: 'Munnar', placeIds: ['munnar-tea-country'] })
    assert.deepEqual(new Set(result.stays.map((stay) => stay.name)), new Set(['Munnar Hotel', 'Hostel', 'No Rating Hotel']))
    assert.equal(result.stays.find((stay) => stay.name === 'Munnar Hotel').tier, '4-star')
    assert.equal(result.stays.find((stay) => stay.name === 'Hostel').tier, 'hostel')
    assert.equal(result.stays.find((stay) => stay.name === 'No Rating Hotel').tier, 'other')
    assert.equal(result.stays.find((stay) => stay.name === 'No Rating Hotel').stars, null)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('locality lodging search validates coordinates and returns stays in distance order', async () => {
  await assert.rejects(localityStays({ destinationId: 'kerala', location: { lat: 100, lng: 77 } }), ApiError)
  await assert.rejects(localityStays({ destinationId: 'bali', location: { lat: 10, lng: 77 } }), ApiError)
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => new Response(JSON.stringify({ elements: [
    { lat: 10.003, lon: 77, tags: { name: 'Further', tourism: 'hotel', stars: '5' } },
    { lat: 10.001, lon: 77, tags: { name: 'Closer', tourism: 'hotel', stars: '3' } },
    { lat: 10.1, lon: 77, tags: { name: 'Outside', tourism: 'hotel' } },
  ] }), { status: 200 })
  try {
    const result = await localityStays({ destinationId: 'kerala', location: { lat: 10, lng: 77 } })
    assert.deepEqual(result.stays.map((stay) => [stay.name, stay.tier]), [['Closer', '3-star'], ['Further', '5-star']])
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('locality lodging search reports incomplete map-service results', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => new Response(JSON.stringify({ elements: [], remark: 'query timed out' }), { status: 200 })
  try {
    await assert.rejects(localityStays({ destinationId: 'kerala', location: { lat: 10.2, lng: 77 } }), /unavailable/)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('locality results retain rated stays beyond the first 50 nearest properties', async () => {
  const originalFetch = globalThis.fetch
  const elements = Array.from({ length: 55 }, (_, index) => ({
    lat: 10.3 + index * 0.0001, lon: 77, tags: { name: `Unrated ${index}`, tourism: 'hotel' },
  }))
  elements.push({ lat: 10.31, lon: 77, tags: { name: 'Rated hotel', tourism: 'hotel', stars: '4' } })
  globalThis.fetch = async () => new Response(JSON.stringify({ elements }), { status: 200 })
  try {
    const result = await localityStays({ destinationId: 'kerala', location: { lat: 10.3, lng: 77 } })
    assert.equal(result.stays.length, 56)
    assert.equal(result.stays.at(-1).tier, '4-star')
  } finally {
    globalThis.fetch = originalFetch
  }
})
