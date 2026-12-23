import assert from 'node:assert/strict'
import test from 'node:test'
import { placePhotos } from '../server/photos.js'
import { munnarPhotos } from '../src/munnarPhotos.js'

test('Munnar photos use the curated image and attribution without an unrelated search', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = () => { throw new Error('Unexpected image search') }
  try {
    const photo = munnarPhotos['munnar-tea-museum']
    assert.deepEqual(await placePhotos('kerala', 'munnar-tea-museum'), [{
      url: photo.image,
      alt: photo.imageAlt,
      ...photo.imageCredit,
    }])
    assert.deepEqual(await placePhotos('kerala', 'periyakanal-falls'), [])
    const nearby = munnarPhotos['vattavada-beauty-viewpoint']
    assert.deepEqual(await placePhotos('kerala', 'vattavada-beauty-viewpoint'), [{
      url: nearby.image,
      alt: nearby.imageAlt,
      ...nearby.imageCredit,
    }])
  } finally {
    globalThis.fetch = originalFetch
  }
})
