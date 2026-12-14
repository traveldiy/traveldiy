import assert from 'node:assert/strict'
import test from 'node:test'
import { conditionFromCode, fetchWeather, summarizeWeather } from '../src/weather.js'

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

test('fetches trip forecasts directly from Open-Meteo', async (t) => {
  const originalFetch = globalThis.fetch
  const requestedUrls = []
  const today = new Date().toISOString().slice(0, 10)
  globalThis.fetch = async (url) => {
    requestedUrls.push(String(url))
    return {
      ok: true,
      json: async () => ({
        daily: {
          weather_code: [0, 61],
          temperature_2m_max: [30, 28],
          temperature_2m_min: [24, 23],
        },
      }),
    }
  }
  t.after(() => { globalThis.fetch = originalFetch })

  const weather = await fetchWeather({
    lat: 9.9,
    lng: 76.2,
    startDate: today,
    days: 2,
  })

  const requestUrl = new URL(requestedUrls[0])
  assert.equal(requestUrl.origin, 'https://api.open-meteo.com')
  assert.equal(requestUrl.pathname, '/v1/forecast')
  assert.equal(requestedUrls.length, 1)
  assert.equal(weather.source, 'forecast')
  assert.equal(weather.daily[0].date, today)
  assert.equal(weather.daily[0].label, 'Sunny')
  assert.equal(weather.daily[1].condition, 'rain')
})
