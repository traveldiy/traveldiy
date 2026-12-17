import assert from 'node:assert/strict'
import test from 'node:test'
import { callGemini } from '../server/gemini.js'
import { keralaPlanResponseSchema } from '../server/itinerary.js'

test('requests stateless structured output and parses Gemini interaction text', async () => {
  let request
  const expected = { viability: 'not_viable', viabilityReason: 'Too many areas', summary: '', days: [], tips: [] }
  const result = await callGemini('test prompt', keralaPlanResponseSchema, {
    apiKey: 'test-key',
    fetchImpl: async (url, options) => {
      request = { url, options, body: JSON.parse(options.body) }
      return {
        ok: true,
        json: async () => ({ status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify(expected) }] }] }),
      }
    },
  })
  assert.deepEqual(result, expected)
  assert.equal(request.options.headers['x-goog-api-key'], 'test-key')
  assert.equal(request.body.store, false)
  assert.deepEqual(request.body.response_format.schema, keralaPlanResponseSchema)
})

test('surfaces Gemini rate limits and incomplete responses', async () => {
  await assert.rejects(callGemini('prompt', {}, {
    apiKey: 'test-key',
    fetchImpl: async () => ({ ok: false, status: 429, json: async () => ({ error: { status: 'RESOURCE_EXHAUSTED' } }) }),
  }), (error) => error.status === 503 && /usage limit/.test(error.message))
  await assert.rejects(callGemini('prompt', {}, {
    apiKey: 'test-key',
    fetchImpl: async () => ({ ok: true, json: async () => ({ status: 'incomplete' }) }),
  }), (error) => error.status === 502 && /could not complete/.test(error.message))
})

test('reports Gemini 503 unavailability and logs the Interactions API error code', async (t) => {
  const log = t.mock.method(console, 'error', () => {})
  await assert.rejects(callGemini('prompt', {}, {
    apiKey: 'test-key',
    fetchImpl: async () => ({ ok: false, status: 503, json: async () => ({ error: { code: 'service_unavailable' } }) }),
  }), (error) => error.status === 503 && /temporarily unavailable/.test(error.message))
  assert.equal(log.mock.calls[0].arguments[1].code, 'service_unavailable')

  await assert.rejects(callGemini('prompt', {}, {
    apiKey: 'test-key',
    fetchImpl: async () => ({ ok: false, status: 503, json: async () => { throw new SyntaxError('not JSON') } }),
  }), (error) => error.status === 503 && /temporarily unavailable/.test(error.message))
})
