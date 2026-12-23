import assert from 'node:assert/strict'
import test from 'node:test'
import { fetchForecaWeather, ForecaWeatherError } from '../server/weather.js'
import { destinations } from '../src/destinations.js'

const now = new Date('2026-12-15T12:00:00Z')

test('requests and filters Foreca daily forecast data for a known destination', async () => {
  let request
  const forecast = Array.from({ length: 15 }, (_, index) => {
    const date = new Date(now)
    date.setUTCDate(date.getUTCDate() + index)
    return {
      date: date.toISOString().slice(0, 10),
      symbol: index === 1 ? 'd000' : 'd230',
      symbolPhrase: index === 1 ? 'clear' : 'rain showers',
      maxTemp: 30 - index,
      minTemp: 24 - index,
    }
  })

  const result = await fetchForecaWeather(
    { destinationId: 'kochi', startDate: '2026-12-16', days: 2 },
    {
      apiKey: 'test-key',
      now,
      fetchImpl: async (url, options) => {
        request = { url: new URL(url), options }
        return { ok: true, json: async () => ({ forecast }) }
      },
    },
  )

  assert.equal(request.url.hostname, 'weatherapi.foreca.net')
  const kochi = destinations.find((destination) => destination.id === 'kochi')
  const lat = kochi.places.reduce((sum, place) => sum + place.lat, 0) / kochi.places.length
  const lng = kochi.places.reduce((sum, place) => sum + place.lng, 0) / kochi.places.length
  assert.equal(request.url.pathname, `/api/v1/forecast/daily/${lng},${lat}`)
  assert.equal(request.url.searchParams.get('periods'), '15')
  assert.equal(request.options.headers.Authorization, 'Bearer test-key')
  assert.deepEqual(result.forecast.map((day) => day.date), ['2026-12-16', '2026-12-17'])
  assert.equal(result.forecast[0].high, 29)
  assert.equal(result.forecast[0].low, 23)
})

test('requests Kerala weather from the selected region coordinates', async () => {
  let requestUrl
  const destination = destinations.find((item) => item.id === 'kerala')
  const munnarPlaces = destination.places.filter((place) => place.regionId === 'munnar' && !place.locationPending)
  const lat = munnarPlaces.reduce((sum, place) => sum + place.lat, 0) / munnarPlaces.length
  const lng = munnarPlaces.reduce((sum, place) => sum + place.lng, 0) / munnarPlaces.length

  await fetchForecaWeather(
    { destinationId: 'kerala', regionId: 'munnar', startDate: '2026-12-16', days: 1 },
    {
      apiKey: 'test-key',
      now,
      fetchImpl: async (url) => {
        requestUrl = new URL(url)
        return {
          ok: true,
          json: async () => ({
            forecast: [{ date: '2026-12-16', symbol: 'd230', maxTemp: 20, minTemp: 12 }],
          }),
        }
      },
    },
  )

  assert.equal(requestUrl.pathname, `/api/v1/forecast/daily/${lng},${lat}`)
})

test('rejects invalid requests and does not call Foreca outside its forecast window', async () => {
  await assert.rejects(
    fetchForecaWeather({ destinationId: 'unknown', startDate: '2026-12-16', days: 2 }, { now }),
    (error) => error instanceof ForecaWeatherError && error.status === 400,
  )
  await assert.rejects(
    fetchForecaWeather(
      { destinationId: 'kerala', regionId: 'unknown', startDate: '2026-12-16', days: 1 },
      { now },
    ),
    (error) => error instanceof ForecaWeatherError && error.status === 400,
  )
  await assert.rejects(
    fetchForecaWeather({ destinationId: 'kochi', startDate: '2026-02-30', days: 2 }, { now }),
    (error) => error instanceof ForecaWeatherError && error.status === 400,
  )

  let called = false
  const result = await fetchForecaWeather(
    { destinationId: 'kochi', startDate: '2027-01-15', days: 2 },
    { apiKey: '', now, fetchImpl: async () => { called = true } },
  )
  assert.deepEqual(result.forecast, [])
  assert.equal(called, false)

  const afterKochiMidnight = await fetchForecaWeather(
    { destinationId: 'kochi', startDate: '2026-12-15', days: 1 },
    { apiKey: '', now: new Date('2026-12-15T20:00:00Z') },
  )
  assert.deepEqual(afterKochiMidnight.forecast, [])
})

test('requires a server-side Foreca key for dates within the forecast window', async () => {
  await assert.rejects(
    fetchForecaWeather({ destinationId: 'bali', startDate: '2026-12-16', days: 2 }, { apiKey: '', now }),
    (error) => error instanceof ForecaWeatherError && error.status === 503,
  )
})
