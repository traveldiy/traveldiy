import assert from 'node:assert/strict'
import test from 'node:test'
import { failedPasswordRules } from '../src/passwordRules.js'

test('accepts a strong password', () => {
  assert.deepEqual(failedPasswordRules('Tr@vel-Kochi9', 'a@b.com'), [])
})

test('reports each missing rule and email reuse', () => {
  assert.deepEqual(failedPasswordRules('abc', ''), ['length', 'upper', 'number', 'symbol'])
  assert.ok(failedPasswordRules('Arjun#2026x', 'arjun@x.com').includes('email'))
})
