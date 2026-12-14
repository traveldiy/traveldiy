export const weatherIcons = { sunny: '☀️', 'partly-cloudy': '🌤️', cloudy: '☁️', fog: '🌫️', drizzle: '🌦️', rain: '🌧️', storm: '⛈️', snow: '❄️' }

export const defaultWeather = { condition: 'sunny', label: 'Sunny', source: 'default' }

const labels = { sunny: 'Sunny', 'partly-cloudy': 'Partly sunny', cloudy: 'Cloudy', fog: 'Foggy', drizzle: 'Drizzly', rain: 'Rainy', storm: 'Thunderstorms', snow: 'Snowy' }
// When counts tie, the more disruptive weather wins.
const severity = ['sunny', 'partly-cloudy', 'cloudy', 'fog', 'drizzle', 'rain', 'snow', 'storm']

export function conditionFromCode(code) {
  if (code <= 1) return 'sunny'
  if (code === 2) return 'partly-cloudy'
  if (code === 3) return 'cloudy'
  if (code === 45 || code === 48) return 'fog'
  if ([51, 53, 55, 56, 57].includes(code)) return 'drizzle'
  if (code >= 95) return 'storm'
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow'
  return 'rain'
}

export function conditionFromGoogleType(type) {
  const condition = String(type || '').toUpperCase()
  if (!condition || condition === 'TYPE_UNSPECIFIED') return null
  if (condition.includes('THUNDER') || condition.includes('HAIL')) return 'storm'
  if (condition.includes('SNOW') || condition.includes('SLEET') || condition.includes('ICE')) return 'snow'
  if (condition.includes('FOG') || condition.includes('HAZE') || condition.includes('MIST')) return 'fog'
  if (condition.includes('RAIN') || condition.includes('SHOWERS')) {
    return condition.includes('LIGHT') || condition.includes('CHANCE') ? 'drizzle' : 'rain'
  }
  if (condition.includes('CLOUD')) return condition.includes('PARTLY') ? 'partly-cloudy' : 'cloudy'
  if (condition.includes('WIND')) return 'partly-cloudy'
  if (condition === 'CLEAR') return 'sunny'
  if (condition === 'MOSTLY_CLEAR') return 'partly-cloudy'
  return null
}

function summarizeConditions(conditions, highs = [], lows = []) {
  const counts = {}
  conditions.filter((condition) => severity.includes(condition)).forEach((condition) => {
    counts[condition] = (counts[condition] || 0) + 1
  })
  const entries = Object.entries(counts)
  if (!entries.length) return null
  entries.sort((a, b) => b[1] - a[1] || severity.indexOf(b[0]) - severity.indexOf(a[0]))
  const average = (values) => {
    const valid = values.filter(Number.isFinite)
    return valid.length ? Math.round(valid.reduce((sum, value) => sum + value, 0) / valid.length) : null
  }
  const condition = entries[0][0]
  return { condition, label: labels[condition], high: average(highs), low: average(lows) }
}

export function summarizeWeather(codes, highs = [], lows = []) {
  return summarizeConditions(codes.filter(Number.isFinite).map(conditionFromCode), highs, lows)
}

function isoDate(date) {
  return date.toISOString().slice(0, 10)
}

function addDays(iso, count) {
  const date = new Date(`${iso}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + count)
  return isoDate(date)
}

// Open-Meteo is free and needs no key. Forecasts reach ~16 days ahead; later dates use the same dates last year as a typical-weather guide.
async function fetchOpenMeteoWeather({ lat, lng, startDate, days }, signal) {
  const end = addDays(startDate, Math.max(Number(days) || 1, 1) - 1)
  const today = isoDate(new Date())
  const horizon = addDays(today, 15)
  const upcoming = end <= horizon && end >= today
  const range = upcoming || end < today
    ? { start: startDate, end }
    : { start: addDays(startDate, -365), end: addDays(end, -365) }
  const archive = !upcoming
  const params = new URLSearchParams({
    latitude: lat, longitude: lng, start_date: range.start, end_date: range.end,
    daily: 'weather_code,temperature_2m_max,temperature_2m_min', timezone: 'auto',
  })
  const base = archive ? 'https://archive-api.open-meteo.com/v1/archive' : 'https://api.open-meteo.com/v1/forecast'
  const response = await fetch(`${base}?${params}`, { signal })
  if (!response.ok) throw new Error('Weather unavailable')
  const { daily } = await response.json()
  const summary = summarizeWeather(daily?.weather_code || [], daily?.temperature_2m_max, daily?.temperature_2m_min)
  if (!summary) throw new Error('Weather unavailable')
  const perDay = (daily.weather_code || []).map((code, index) => ({
    date: addDays(startDate, index),
    condition: conditionFromCode(code),
    label: labels[conditionFromCode(code)],
    high: Math.round(daily.temperature_2m_max?.[index]),
    low: Math.round(daily.temperature_2m_min?.[index]),
  })).filter((day) => Number.isFinite(day.high) && Number.isFinite(day.low))
  return { ...summary, source: archive ? 'typical' : 'forecast', daily: perDay }
}

function datesInRange(startDate, days) {
  return Array.from({ length: days }, (_, index) => addDays(startDate, index))
}

function summarizeDaily(daily, source) {
  const summary = summarizeConditions(
    daily.map((day) => day.condition),
    daily.map((day) => day.high),
    daily.map((day) => day.low),
  )
  if (!summary) throw new Error('Weather unavailable')
  return { ...summary, source, daily }
}

export async function fetchWeather({ lat, lng, destinationId, startDate, days }, signal) {
  const tripDays = Math.max(Number(days) || 1, 1)
  const dateRange = datesInRange(startDate, tripDays)
  let googleDaily = []

  if (destinationId) {
    const params = new URLSearchParams({ destinationId, startDate, days: String(tripDays) })
    try {
      const response = await fetch(`/api/weather?${params}`, { signal })
      if (!response.ok) throw new Error('Google Weather API unavailable')
      const data = await response.json()
      googleDaily = Array.isArray(data.daily) ? data.daily : []
    } catch (error) {
      if (signal?.aborted) throw error
    }
  }

  const googleByDate = new Map(googleDaily.map((day) => [day.date, day]))
  if (dateRange.every((date) => googleByDate.has(date))) {
    return summarizeDaily(dateRange.map((date) => googleByDate.get(date)), 'google')
  }

  let openMeteo
  try {
    openMeteo = await fetchOpenMeteoWeather({ lat, lng, startDate, days: tripDays }, signal)
  } catch (error) {
    if (signal?.aborted || !googleDaily.length) throw error
    return summarizeDaily(googleDaily, 'google-partial')
  }
  const openMeteoByDate = new Map(openMeteo.daily.map((day) => [day.date, day]))
  const providers = new Set()
  const daily = dateRange.flatMap((date) => {
    const googleDay = googleByDate.get(date)
    if (googleDay) {
      providers.add('google')
      return [googleDay]
    }
    const openMeteoDay = openMeteoByDate.get(date)
    if (!openMeteoDay) return []
    providers.add(openMeteo.source)
    return [openMeteoDay]
  })
  const source = providers.has('google') && providers.size > 1
    ? 'mixed'
    : providers.has('google') ? 'google' : openMeteo.source
  return summarizeDaily(daily, source)
}
