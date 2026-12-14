import assert from 'node:assert/strict'
import test from 'node:test'
import { conditionFromCode, conditionFromGoogleType, fetchWeather, summarizeWeather } from '../src/weather.js'
import { fetchGoogleForecast, normalizeGoogleForecast } from '../server/googleWeather.js'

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

test('maps Google condition types to planner categories', () => {
  assert.equal(conditionFromGoogleType('CLEAR'), 'sunny')
  assert.equal(conditionFromGoogleType('PARTLY_CLOUDY'), 'partly-cloudy')
  assert.equal(conditionFromGoogleType('LIGHT_RAIN'), 'drizzle')
  assert.equal(conditionFromGoogleType('SCATTERED_SHOWERS'), 'rain')
  assert.equal(conditionFromGoogleType('THUNDERSTORM'), 'storm')
  assert.equal(conditionFromGoogleType('TYPE_UNSPECIFIED'), null)
})

test('normalizes Google daily forecasts using the location date and daytime condition', () => {
  assert.deepEqual(normalizeGoogleForecast({
    forecastDays: [{
      displayDate: { year: 2026, month: 12, day: 14 },
      daytimeForecast: {
        weatherCondition: { type: 'PARTLY_CLOUDY', description: { text: 'Partly sunny' } },
      },
      maxTemperature: { degrees: 30.6 },
      minTemperature: { degrees: 24.2 },
    }],
  }), [{
    date: '2026-12-14',
    condition: 'partly-cloudy',
    label: 'Partly sunny',
    high: 31,
    low: 24,
  }])
})

test('caches a normalized Google forecast for repeated destination requests', async () => {
  let calls = 0
  const fetchImpl = async () => {
    calls += 1
    return {
      ok: true,
      json: async () => ({
        forecastDays: [{
          displayDate: { year: 2026, month: 12, day: 14 },
          daytimeForecast: { weatherCondition: { type: 'CLEAR' } },
          maxTemperature: { degrees: 30 },
          minTemperature: { degrees: 24 },
        }],
      }),
    }
  }
  const request = { lat: 1.234567, lng: 2.345678, apiKey: 'test-key', fetchImpl }
  const first = await fetchGoogleForecast(request)
  const second = await fetchGoogleForecast(request)
  assert.deepEqual(first.daily, second.daily)
  assert.equal(first.expiresAt, second.expiresAt)
  assert.equal(calls, 1)
})

test('uses Google forecast days and fills uncovered trip dates with Open-Meteo', async (t) => {
  const originalFetch = globalThis.fetch
  const today = new Date().toISOString().slice(0, 10)
  const nextDay = new Date(`${today}T00:00:00.000Z`)
  nextDay.setUTCDate(nextDay.getUTCDate() + 1)
  const secondDate = nextDay.toISOString().slice(0, 10)
  globalThis.fetch = async (url) => {
    if (String(url).startsWith('/api/weather?')) {
      return {
        ok: true,
        json: async () => ({
          daily: [{ date: today, condition: 'sunny', label: 'Clear', high: 30, low: 24 }],
        }),
      }
    }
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
    destinationId: 'test-destination',
    startDate: today,
    days: 2,
  })

  assert.equal(weather.source, 'mixed')
  assert.equal(weather.daily[0].label, 'Clear')
  assert.equal(weather.daily[1].date, secondDate)
  assert.equal(weather.daily[1].condition, 'rain')
})
