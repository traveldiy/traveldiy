import test from 'node:test'
import assert from 'node:assert/strict'
import { destinationSketch, mappedDestinationPlaces } from '../src/destinationMapUtils.js'
import { munnarPlaces } from '../src/munnarPlaces.js'
import { readFileSync } from 'node:fs'

test('only plots places with valid, confirmed coordinates', () => {
  const valid = { id: 'valid', lat: 9.96, lng: 76.24 }
  const boundary = { id: 'boundary', lat: -90, lng: 180 }
  const places = [
    valid,
    { id: 'pending', lat: 10, lng: 77, locationPending: true },
    { id: 'missing', lat: 10 },
    { id: 'string', lat: '10', lng: 77 },
    { id: 'infinite', lat: Infinity, lng: 77 },
    { id: 'latitude', lat: 90.01, lng: 77 },
    { id: 'longitude', lat: 10, lng: -180.01 },
    boundary,
  ]

  assert.deepEqual(mappedDestinationPlaces(places), [valid, boundary])
})

test('spreads overlapping places while leaving isolated places at their locations', () => {
  const outline = { type: 'Polygon', coordinates: [[[76, 9], [77, 9], [77, 10], [76, 9]]] }
  const places = [
    ...Array.from({ length: 18 }, (_, index) => ({ id: `close-${index}`, lat: 9.5, lng: 76.5 })),
    { id: 'isolated', lat: 9.95, lng: 76.95 },
  ]
  const sketch = destinationSketch(outline, places)
  assert.equal(sketch.paths.length, 1)
  assert.deepEqual(sketch.pins[0].point, sketch.pins[1].point)
  assert.deepEqual(sketch.pins[0].pin, sketch.pins[0].point)
  assert.equal(sketch.pins.length, places.length)
  assert.ok(sketch.pins.every(({ pin }) => pin))
  for (const [index, { pin }] of sketch.pins.entries()) {
    for (const { pin: other } of sketch.pins.slice(index + 1)) {
      assert.ok(Math.hypot(pin.x - other.x, pin.y - other.y) >= 125)
    }
  }
  const isolated = destinationSketch(outline, [places.at(-1)]).pins[0]
  assert.deepEqual(isolated.pin, isolated.point)
})

test('keeps crowded places in the result when there is no space for another pin', () => {
  const outline = { type: 'Polygon', coordinates: [[[76, 9], [77, 9], [77, 10], [76, 9]]] }
  const places = Array.from({ length: 60 }, (_, index) => ({ id: `place-${index}`, lat: 9.5, lng: 76.5 }))
  const { pins } = destinationSketch(outline, places)
  assert.equal(pins.length, places.length)
  assert.ok(pins.some(({ pin }) => pin === null))
  assert.deepEqual(pins.map(({ place }) => place.id), places.map(({ id }) => id))
})

test('newly located Munnar attractions appear as separate map pins', () => {
  const outlines = JSON.parse(readFileSync(new URL('../src/destinationOutlines.json', import.meta.url), 'utf8'))
  const { pins } = destinationSketch(outlines.munnar, mappedDestinationPlaces(munnarPlaces))
  for (const id of [
    'carmelagiri-elephant-park', 'lockhart-gap-viewpoint', 'chinnakanal-waterfalls',
    'vattavada-strawberry-farm', 'vattavada-beauty-viewpoint', 'kolukkumalai-jeep-point',
    'muniyara-dolmens', 'bhramaram-viewpoint',
  ]) {
    assert.ok(pins.some(({ place, pin }) => place.id === id && pin), id)
  }
  assert.ok(!pins.some(({ place }) => place.id === 'periyakanal-falls'))
})
