import assert from 'node:assert/strict'
import test from 'node:test'
import { ApiError } from '../server/stays.js'
import { getOpenAIError } from '../server/openaiErrors.js'

const quotaCodes = [
  'insufficient_quota',
  'credit_balance_exhausted',
  'organization_spend_limit_exceeded',
  'project_spend_limit_exceeded',
  'api_key_spend_limit_exceeded',
  'organization_usage_limit_exceeded',
  'billing_hard_limit_reached',
]

test('identifies OpenAI credit and usage-limit 429 responses as quota errors', () => {
  for (const code of quotaCodes) {
    const error = getOpenAIError(429, { code })
    assert.ok(error instanceof ApiError)
    assert.equal(error.status, 503)
    assert.match(error.message, /usage or billing limit/)
  }

  assert.match(getOpenAIError(429, { type: 'insufficient_quota' }).message, /usage or billing limit/)
})

test('keeps temporary 429 rate limits distinct and includes Retry-After when provided', () => {
  const rateLimitError = getOpenAIError(429, { code: 'rate_limit_exceeded' }, '61')

  assert.equal(rateLimitError.status, 503)
  assert.match(rateLimitError.message, /rate-limiting/)
  assert.match(rateLimitError.message, /61 seconds/)
  assert.match(getOpenAIError(429, { code: 'rate_limit_exceeded' }).message, /busy right now/)
})

test('explains extended Retry-After windows and directs persistent cases to account limits', () => {
  const error = getOpenAIError(429, { code: 'rate_limit_exceeded' }, '8347')

  assert.match(error.message, /extended rate limit/)
  assert.match(error.message, /2 hours 19 minutes/)
  assert.match(error.message, /administrator should check/)
})

test('preserves useful errors for unavailable, authentication, and other upstream responses', () => {
  assert.match(getOpenAIError(503, { code: 'server_is_overloaded' }).message, /temporarily unavailable/)
  assert.match(getOpenAIError(401, {}).message, /API key is invalid/)
  assert.equal(getOpenAIError(400, {}).status, 502)
})
