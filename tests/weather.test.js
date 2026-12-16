import assert from 'node:assert/strict'
import test from 'node:test'
import { conditionFromSymbol, fetchItineraryWeather, fetchWeather } from '../src/weather.js'

test('maps Foreca symbols to planner weather conditions', () => {
  assert.equal(conditionFromSymbol('d000'), 'sunny')
  assert.equal(conditionFromSymbol('n200'), 'partly-cloudy')
  assert.equal(conditionFromSymbol('d400'), 'cloudy')
  assert.equal(conditionFromSymbol('d600'), 'fog')
  assert.equal(conditionFromSymbol('d110'), 'drizzle')
  assert.equal(conditionFromSymbol('d230'), 'rain')
  assert.equal(conditionFromSymbol('d322'), 'snow')
  assert.equal(conditionFromSymbol('d440'), 'storm')
  assert.equal(conditionFromSymbol('', 'Light rain showers'), 'rain')
})

test('loads and summarizes a trip forecast through the server proxy', async (t) => {
  const originalFetch = globalThis.fetch
  const requestedUrls = []
  globalThis.fetch = async (url) => {
    requestedUrls.push(String(url))
    return {
      ok: true,
      json: async () => ({
        forecast: [
          { date: '2026-12-16', symbol: 'd000', symbolPhrase: 'clear', high: 30, low: 24 },
          { date: '2026-12-17', symbol: 'd230', symbolPhrase: 'rain showers', high: 28, low: 23 },
        ],
      }),
    }
  }
  t.after(() => { globalThis.fetch = originalFetch })

  const weather = await fetchWeather({
    destinationId: 'kochi',
    startDate: '2026-12-16',
    days: 2,
  })

  const requestUrl = new URL(requestedUrls[0], 'http://localhost')
  assert.equal(requestUrl.pathname, '/api/weather')
  assert.equal(requestUrl.searchParams.get('destinationId'), 'kochi')
  assert.equal(requestUrl.searchParams.get('days'), '2')
  assert.equal(weather.source, 'forecast')
  assert.equal(weather.condition, 'rain')
  assert.equal(weather.high, 29)
  assert.equal(weather.low, 24)
  assert.equal(weather.daily[1].condition, 'rain')
})

test('includes a Kerala region in a regional forecast request', async (t) => {
  const originalFetch = globalThis.fetch
  let requestUrl
  globalThis.fetch = async (url) => {
    requestUrl = new URL(url, 'http://localhost')
    return { ok: true, json: async () => ({ forecast: [] }) }
  }
  t.after(() => { globalThis.fetch = originalFetch })

  await fetchWeather({
    destinationId: 'kerala',
    regionId: 'munnar',
    startDate: '2026-12-16',
    days: 1,
  })

  assert.equal(requestUrl.pathname, '/api/weather')
  assert.equal(requestUrl.searchParams.get('destinationId'), 'kerala')
  assert.equal(requestUrl.searchParams.get('regionId'), 'munnar')
})

test('fetches distinct Kerala region forecasts and tags their daily results', async (t) => {
  const originalFetch = globalThis.fetch
  const requestedRegions = []
  globalThis.fetch = async (url) => {
    const requestUrl = new URL(url, 'http://localhost')
    const regionId = requestUrl.searchParams.get('regionId')
    requestedRegions.push(regionId)
    return {
      ok: true,
      json: async () => ({
        forecast: [{ date: '2026-12-16', symbol: regionId === 'munnar' ? 'd600' : 'd000', high: 28, low: 21 }],
      }),
    }
  }
  t.after(() => { globalThis.fetch = originalFetch })

  const weather = await fetchItineraryWeather({
    destinationId: 'kerala',
    regionIds: ['kochi', 'munnar', 'kochi'],
    startDate: '2026-12-16',
    days: 1,
  })

  assert.deepEqual(requestedRegions.sort(), ['kochi', 'munnar'])
  assert.deepEqual(weather.daily.map((day) => day.regionId).sort(), ['kochi', 'munnar'])
})

test('reports when Foreca has no dates in its forecast window', async (t) => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ forecast: [] }),
  })
  t.after(() => { globalThis.fetch = originalFetch })

  const weather = await fetchWeather({
    destinationId: 'kochi',
    startDate: '2027-01-15',
    days: 2,
  })

  assert.equal(weather.source, 'unavailable')
  assert.deepEqual(weather.daily, [])
})

test('surfaces forecast API errors instead of silently substituting data', async (t) => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => ({
    ok: false,
    json: async () => ({ error: 'Foreca API key is not configured.' }),
  })
  t.after(() => { globalThis.fetch = originalFetch })

  await assert.rejects(
    fetchWeather({ destinationId: 'kochi', startDate: '2026-12-16', days: 2 }),
    /Foreca API key is not configured/,
  )
})
