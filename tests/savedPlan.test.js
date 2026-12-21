import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assignNightStay, nightStaysFor, restorePlan, sanitizeStayState, serializePlan } from '../src/savedPlan.js'

const places = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]
const draft = [{ label: 'x', theme: 'Day one', overnightArea: 'Fort Kochi', places: [places[1], places[0]], stopInfo: { a: { startTime: '10:00', tip: 'Go early' }, b: { startTime: '09:00' } } }]
const aiExtra = { summary: 'Nice trip', tips: ['Hydrate'] }

test('an AI plan survives a save and restore round trip', () => {
  const plan = serializePlan(draft, aiExtra)
  assert.equal(JSON.stringify(plan), JSON.stringify(JSON.parse(JSON.stringify(plan))))
  const restored = restorePlan(plan, places, (index) => `Day ${index}`)
  assert.deepEqual(restored.draft[0].places.map((place) => place.id), ['b', 'a'])
  assert.equal(restored.draft[0].overnightArea, 'Fort Kochi')
  assert.equal(restored.draft[0].stopInfo.a.tip, 'Go early')
  assert.equal(restored.draft[0].label, 'Day 0')
  assert.equal(restored.aiExtra.summary, 'Nice trip')
})

test('non-AI drafts are not serialized and bad stored plans are ignored', () => {
  assert.equal(serializePlan(draft, null), null)
  assert.equal(restorePlan(undefined, places, String), null)
  const plan = serializePlan(draft, aiExtra)
  plan.days[0].stops[0].placeId = 'gone'
  assert.equal(restorePlan(plan, places, String), null)
})

test('stay data is sanitized and mapped to nights', async () => {
  const { nightStaysFor, sanitizeStayState, sanitizeStayChoice } = await import('../src/savedPlan.js')
  const state = sanitizeStayState({
    stays: [{ key: 'a', name: 'Stay A', lat: 9.9, lng: 76.2, hotelId: 'a' }, { key: 'bad', name: 'No coords' }, { key: 'b', name: 'Stay B', lat: 9.8, lng: 76.3 }],
    assignments: [1, 'x'],
  })
  assert.deepEqual(state.stays.map((stay) => stay.name), ['Stay A', 'Stay B'])
  assert.equal(state.stays[1].custom.lat, 9.8)
  assert.deepEqual(nightStaysFor(state, 3).map((stay) => stay.name), ['Stay B', 'Stay A'])
  assert.deepEqual(nightStaysFor({ stays: [], assignments: [] }, 3), [])
  assert.equal(sanitizeStayChoice({ mode: 'oops' }), null)
  assert.equal(sanitizeStayChoice({ mode: 'need', tier: 'bad' }).tier, '4-star')
})

test('nightly stays remain independently assigned through replacement, removal and storage', () => {
  const first = { key: 'a', name: 'Stay A', lat: 10, lng: 76 }
  const second = { key: 'b', name: 'Stay B', lat: 11, lng: 76 }
  let state = { perNight: true, stays: [], assignments: [] }
  state = assignNightStay(state, 4, 1, second)
  assert.deepEqual(nightStaysFor(state, 4), [null, second, null])
  state = assignNightStay(state, 4, 0, first)
  state = assignNightStay(state, 4, 2, second)
  state = assignNightStay(state, 4, 1, null)
  const restored = sanitizeStayState(JSON.parse(JSON.stringify(state)))
  assert.deepEqual(nightStaysFor(restored, 4).map((stay) => stay?.name || null), ['Stay A', null, 'Stay B'])
  assert.deepEqual(nightStaysFor(restored, 1), [])
  assert.throws(() => assignNightStay(state, 4, 3, first), RangeError)
})

test('invalid saved nightly stays do not shift assignments to another property', () => {
  const restored = sanitizeStayState({
    perNight: true,
    stays: [{ key: 'bad', name: 'Invalid' }, { key: 'valid', name: 'Valid', lat: 10, lng: 76 }],
    assignments: [0, 1, -1],
  })
  assert.deepEqual(nightStaysFor(restored, 4).map((stay) => stay?.name || null), [null, 'Valid', null])
})
