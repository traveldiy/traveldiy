import { conditionFromGoogleType } from '../src/weather.js'

export const GOOGLE_WEATHER_CACHE_TTL_MS = 24 * 60 * 60 * 1000

const forecastCache = new Map()
const inFlight = new Map()
const MAX_CACHE_ENTRIES = 250

function pruneExpiredCache(now = Date.now()) {
  for (const [key, entry] of forecastCache) {
    if (entry.expiresAt <= now) forecastCache.delete(key)
  }
}

const cacheCleanup = setInterval(pruneExpiredCache, 60_000)
cacheCleanup.unref?.()

function dateFromDisplayDate(displayDate) {
  const { year, month, day } = displayDate || {}
  if (![year, month, day].every(Number.isInteger)) return null
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null
  return date.toISOString().slice(0, 10)
}

export function normalizeGoogleForecast(payload) {
  if (!Array.isArray(payload?.forecastDays)) return []
  return payload.forecastDays.flatMap((forecastDay) => {
    const date = dateFromDisplayDate(forecastDay.displayDate)
    const condition = conditionFromGoogleType(forecastDay.daytimeForecast?.weatherCondition?.type)
    const high = forecastDay.maxTemperature?.degrees
    const low = forecastDay.minTemperature?.degrees
    if (!date || !condition || !Number.isFinite(high) || !Number.isFinite(low)) return []
    const description = forecastDay.daytimeForecast?.weatherCondition?.description?.text
    return [{
      date,
      condition,
      label: typeof description === 'string' && description.trim() ? description.trim() : condition,
      high: Math.round(high),
      low: Math.round(low),
    }]
  })
}

export async function fetchGoogleForecast({ lat, lng, apiKey = process.env.GOOGLE_WEATHER_API_KEY, fetchImpl = fetch }) {
  if (!apiKey) throw new Error('Google Weather API key is not configured')
  const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)}`
  const now = Date.now()
  pruneExpiredCache(now)
  const cached = forecastCache.get(cacheKey)
  if (cached) return { daily: cached.daily, expiresAt: cached.expiresAt }
  if (inFlight.has(cacheKey)) return inFlight.get(cacheKey)

  const request = (async () => {
    const url = new URL('https://weather.googleapis.com/v1/forecast/days:lookup')
    url.search = new URLSearchParams({
      key: apiKey,
      'location.latitude': String(lat),
      'location.longitude': String(lng),
      days: '10',
      pageSize: '10',
    })
    const response = await fetchImpl(url, { signal: AbortSignal.timeout(10_000) })
    if (!response.ok) throw new Error(`Google Weather API returned ${response.status}`)
    const daily = normalizeGoogleForecast(await response.json())
    if (!daily.length) throw new Error('Google Weather API returned no usable forecast days')

    pruneExpiredCache()
    while (forecastCache.size >= MAX_CACHE_ENTRIES) {
      forecastCache.delete(forecastCache.keys().next().value)
    }
    const expiresAt = Date.now() + GOOGLE_WEATHER_CACHE_TTL_MS
    forecastCache.set(cacheKey, { daily, expiresAt })
    return { daily, expiresAt }
  })()

  inFlight.set(cacheKey, request)
  try {
    return await request
  } finally {
    inFlight.delete(cacheKey)
  }
}
