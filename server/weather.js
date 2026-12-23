import { destinations } from '../src/destinations.js'

const FORECA_API = 'https://weatherapi.foreca.net/api/v1/forecast/daily'
const CACHE_TTL = 30 * 60 * 1000
const MAX_FORECAST_DAYS = 14
const forecastCache = new Map()

export class ForecaWeatherError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function addDays(date, count) {
  const result = new Date(`${date}T00:00:00Z`)
  result.setUTCDate(result.getUTCDate() + count)
  return result.toISOString().slice(0, 10)
}

function isIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false
  return new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
}

function dateAtLocation(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return `${values.year}-${values.month}-${values.day}`
}

async function loadForecast(destination, apiKey, fetchImpl, regionId) {
  const cacheKey = regionId ? `${destination.id}:${regionId}` : destination.id
  const cached = forecastCache.get(cacheKey)
  if (cached && cached.expiresAt > Date.now()) return cached.promise

  const points = destination.places.filter((place) => !place.locationPending && (!regionId || place.regionId === regionId))
  if (!points.length) throw new ForecaWeatherError(500, 'Weather location is not configured correctly.')
  const lat = points.reduce((sum, place) => sum + place.lat, 0) / points.length
  const lng = points.reduce((sum, place) => sum + place.lng, 0) / points.length
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new ForecaWeatherError(500, 'Weather location is not configured correctly.')
  }

  const location = `${lng},${lat}`
  const url = `${FORECA_API}/${location}?periods=15&tempunit=C&lang=en`
  const promise = (async () => {
    let response
    try {
      response = await fetchImpl(url, {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(10_000),
      })
    } catch {
      throw new ForecaWeatherError(502, 'Foreca weather service could not be reached.')
    }

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        throw new ForecaWeatherError(503, 'Foreca is not configured for daily weather forecasts.')
      }
      if (response.status === 429) {
        throw new ForecaWeatherError(503, 'Foreca’s request limit was reached. Please try again later.')
      }
      throw new ForecaWeatherError(502, 'Foreca could not provide a weather forecast.')
    }

    let data
    try {
      data = await response.json()
    } catch {
      throw new ForecaWeatherError(502, 'Foreca returned an invalid weather forecast.')
    }
    if (!Array.isArray(data?.forecast)) {
      throw new ForecaWeatherError(502, 'Foreca returned an invalid weather forecast.')
    }

    return data.forecast
  })()

  const entry = { expiresAt: Date.now() + CACHE_TTL, promise }
  forecastCache.set(cacheKey, entry)
  try {
    return await promise
  } catch (error) {
    if (forecastCache.get(cacheKey) === entry) forecastCache.delete(cacheKey)
    throw error
  }
}

export async function fetchForecaWeather(
  { destinationId, regionId, startDate, days },
  { apiKey = process.env.FORECA_API_KEY, fetchImpl = fetch, now = new Date() } = {},
) {
  const destination = destinations.find((item) => item.id === destinationId)
  if (!destination) throw new ForecaWeatherError(400, 'Unknown weather destination.')
  if (regionId != null && (destinationId !== 'kerala' || typeof regionId !== 'string' || !regionId)) {
    throw new ForecaWeatherError(400, 'Unknown weather region.')
  }
  if (regionId && !destination.places.some((place) => place.regionId === regionId)) {
    throw new ForecaWeatherError(400, 'Unknown weather region.')
  }
  if (!isIsoDate(startDate)) throw new ForecaWeatherError(400, 'Choose a valid trip start date.')
  if (!Number.isInteger(days) || days < 1 || days > MAX_FORECAST_DAYS) {
    throw new ForecaWeatherError(400, 'Trip length must be between 1 and 14 days.')
  }

  const today = dateAtLocation(now, destination.timezone)
  const lastForecastDate = addDays(today, MAX_FORECAST_DAYS)
  const tripEnd = addDays(startDate, days - 1)
  if (tripEnd < today || startDate > lastForecastDate) {
    return { forecast: [], forecastThrough: lastForecastDate }
  }
  if (!apiKey) throw new ForecaWeatherError(503, 'Add FORECA_API_KEY to the server environment to enable weather forecasts.')

  const daily = await loadForecast(destination, apiKey, fetchImpl, regionId)
  const forecast = daily
    .filter((day) => isIsoDate(day?.date) && day.date >= startDate && day.date <= tripEnd && day.date >= today)
    .map((day) => ({
      date: day.date,
      symbol: typeof day.symbol === 'string' ? day.symbol : '',
      symbolPhrase: typeof day.symbolPhrase === 'string' ? day.symbolPhrase : '',
      high: Number.isFinite(day.maxTemp) ? day.maxTemp : null,
      low: Number.isFinite(day.minTemp) ? day.minTemp : null,
    }))

  return { forecast, forecastThrough: lastForecastDate }
}
