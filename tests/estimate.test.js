import assert from 'node:assert/strict'
import test from 'node:test'
import { clusterPlaces, estimateTrip, parseVisitMinutes, roomsFor } from '../server/estimate.js'

const place = (id, duration = '1 hour') => ({ id, key: id, name: id, duration })
const stay = (key, extra = {}) => ({ key, name: key, tier: '4-star', nightly: { low: 100, high: 200 }, ...extra })
const distances = { 'h>a': 10, 'a>b': 20, 'b>h': 10, 'h>far': 90 }
const route = (from, to) => {
  const km = distances[`${from.key}>${to.key}`] ?? distances[`${to.key}>${from.key}`] ?? 5
  return { km, minutes: km * 2 }
}

test('parses visit durations', () => {
  assert.deepEqual(parseVisitMinutes('30–60 min'), { low: 30, high: 60 })
  assert.deepEqual(parseVisitMinutes('1–2 hours'), { low: 60, high: 120 })
  assert.deepEqual(parseVisitMinutes('1 hour'), { low: 60, high: 60 })
})

test('sums a round trip from the stay and prices fuel and rooms', () => {
  const placesById = new Map([place('a'), place('b')].map((item) => [item.id, item]))
  const result = estimateTrip({
    days: [['a', 'b']], nightStays: [stay('h')], placesById, startTime: '09:00', travelers: 3,
    fuel: { mode: 'DRIVE', pricePerLitre: 100, currency: 'INR' }, route,
  })
  assert.equal(result.totals.km, 40)
  assert.equal(result.totals.fuel.low, Math.round((40 / 15) * 100))
  assert.equal(result.totals.fuel.high, 400)
  assert.equal(result.totals.stayCost.low, 100 * 2 * 1)
  assert.equal(result.days[0].timeline[1].arrive, '09:24')
})

test('uses different start and end stays when nights change stay', () => {
  const placesById = new Map([place('a')].map((item) => [item.id, item]))
  const result = estimateTrip({
    days: [['a'], ['a']], nightStays: [stay('h')], placesById, startTime: '09:00', travelers: 1, fuel: null, route,
  })
  assert.equal(result.days[1].startStay, 'h')
  const split = estimateTrip({
    days: [['a'], ['a'], ['a']], nightStays: [stay('h'), stay('far')], placesById, startTime: '09:00', travelers: 1, fuel: null, route,
  })
  assert.equal(split.days[2].startStay, 'far')
  assert.equal(split.days[1].endStay, 'far')
})

test('hostels are priced per bed and distant places form separate clusters', () => {
  assert.equal(roomsFor({ tier: 'hostel' }, 3), 3)
  assert.equal(roomsFor({ tier: '3-star' }, 3), 2)
  const groups = clusterPlaces([place('a'), place('b'), place('h')], (x, y) => ({ km: [x.key, y.key].includes('h') && x.key !== y.key ? 90 : 5 }))
  assert.equal(groups.length, 2)
})
