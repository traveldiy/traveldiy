import assert from 'node:assert/strict'
import test from 'node:test'
import { ApiError, recommendStays, stayCandidatesFor } from '../server/stays.js'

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
