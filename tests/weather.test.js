import assert from 'node:assert/strict'
import test from 'node:test'
import { conditionFromCode, summarizeWeather } from '../src/weather.js'

test('maps weather codes to wallpaper conditions', () => {
  assert.equal(conditionFromCode(0), 'sunny')
  assert.equal(conditionFromCode(2), 'partly-cloudy')
  assert.equal(conditionFromCode(3), 'cloudy')
  assert.equal(conditionFromCode(51), 'drizzle')
  assert.equal(conditionFromCode(53), 'drizzle')
  assert.equal(conditionFromCode(55), 'drizzle')
  assert.equal(conditionFromCode(63), 'rain')
  assert.equal(conditionFromCode(95), 'storm')
})

test('picks the most common condition and breaks ties toward the worse one', () => {
  assert.equal(summarizeWeather([0, 1, 61], [30, 31, 29], [24, 25, 24]).condition, 'sunny')
  assert.equal(summarizeWeather([51, 53, 61]).condition, 'drizzle')
  assert.equal(summarizeWeather([0, 63]).condition, 'rain')
  assert.deepEqual(summarizeWeather([0, 0], [30, 32], [24, 26]), { condition: 'sunny', label: 'Sunny', high: 31, low: 25 })
  assert.equal(summarizeWeather([]), null)
})
