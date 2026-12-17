import assert from 'node:assert/strict'
import test from 'node:test'
import { reserveAiProvider } from '../server/aiRouting.js'

function fakeStore() {
  const documents = new Map()
  let pending = Promise.resolve()
  return {
    collection: () => ({ doc: (id) => id }),
    runTransaction(callback) {
      const task = pending.then(() => callback({
        get: async (ref) => ({ exists: documents.has(ref), data: () => documents.get(ref) }),
        set: (ref, data) => documents.set(ref, data),
      }))
      pending = task.catch(() => {})
      return task
    },
  }
}

test('reserves OpenAI first and Gemini second per user in a rolling minute', async () => {
  const store = fakeStore()
  let time = 100_000
  const options = { store, now: () => time }
  assert.equal(await reserveAiProvider('first-user', options), 'openai')
  time += 1_000
  assert.equal(await reserveAiProvider('first-user', options), 'gemini')
  assert.equal(await reserveAiProvider('other-user', options), 'openai')
  await assert.rejects(reserveAiProvider('first-user', options), (error) => error.status === 429)
  time = 160_000
  assert.equal(await reserveAiProvider('first-user', options), 'gemini')
  time = 221_000
  assert.equal(await reserveAiProvider('first-user', options), 'openai')
})

test('concurrent submissions reserve distinct providers', async () => {
  const store = fakeStore()
  const options = { store, now: () => 100_000 }
  const providers = await Promise.all([reserveAiProvider('user', options), reserveAiProvider('user', options)])
  assert.deepEqual(providers, ['openai', 'gemini'])
})

test('routing store failures do not silently select a provider', async () => {
  const store = {
    collection: () => ({ doc: () => 'user' }),
    runTransaction: async () => { throw new Error('unavailable') },
  }
  await assert.rejects(reserveAiProvider('user', { store }), (error) => error.status === 503)
})
