export const weatherIcons = { sunny: '☀️', 'partly-cloudy': '🌤️', cloudy: '☁️', fog: '🌫️', drizzle: '🌦️', rain: '🌧️', storm: '⛈️', snow: '❄️' }

export const defaultWeather = { condition: 'sunny', label: 'Sunny', source: 'default' }

const labels = { sunny: 'Sunny', 'partly-cloudy': 'Partly sunny', cloudy: 'Cloudy', fog: 'Foggy', drizzle: 'Drizzly', rain: 'Rainy', storm: 'Thunderstorms', snow: 'Snowy' }
// When counts tie, the more disruptive weather wins.
const severity = ['sunny', 'partly-cloudy', 'cloudy', 'fog', 'drizzle', 'rain', 'snow', 'storm']

export function conditionFromSymbol(symbol, phrase = '') {
  const match = /^[dn]([0-6])([0-4])([0-2])$/i.exec(symbol || '')
  if (match) {
    const [, cloudinessCode, precipitationCode, precipitationTypeCode] = match
    const cloudiness = Number(cloudinessCode)
    const precipitation = Number(precipitationCode)
    const precipitationType = Number(precipitationTypeCode)
    if (precipitation === 4) return 'storm'
    if (precipitationType === 2) return 'snow'
    if (precipitationType === 1) return 'snow'
    if (precipitation > 0) return precipitation === 1 ? 'drizzle' : 'rain'
    if (cloudiness === 6) return 'fog'
    if (cloudiness <= 1 || cloudiness === 5) return 'sunny'
    if (cloudiness === 2) return 'partly-cloudy'
    return 'cloudy'
  }

  const description = phrase.toLowerCase()
  if (description.includes('thunder')) return 'storm'
  if (description.includes('snow') || description.includes('sleet')) return 'snow'
  if (description.includes('fog') || description.includes('mist')) return 'fog'
  if (description.includes('drizzle')) return 'drizzle'
  if (description.includes('rain') || description.includes('shower')) return 'rain'
  if (description.includes('partly')) return 'partly-cloudy'
  if (description.includes('cloud') || description.includes('overcast')) return 'cloudy'
  return 'sunny'
}

function summarizeForecast(days) {
  const counts = {}
  days.forEach((day) => {
    counts[day.condition] = (counts[day.condition] || 0) + 1
  })
  const entries = Object.entries(counts)
  if (!entries.length) return null
  entries.sort((a, b) => b[1] - a[1] || severity.indexOf(b[0]) - severity.indexOf(a[0]))
  const average = (key) => {
    const values = days.map((day) => day[key]).filter(Number.isFinite)
    return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null
  }
  const condition = entries[0][0]
  return { condition, label: labels[condition], high: average('high'), low: average('low') }
}

function addDays(date, count) {
  const result = new Date(`${date}T00:00:00Z`)
  result.setUTCDate(result.getUTCDate() + count)
  return result.toISOString().slice(0, 10)
}

// Forecast APIs omit days before today, so days already past reuse the earliest forecast to keep the backdrop.
function fillPastDays(daily, startDate) {
  const first = daily[0]
  const missing = []
  for (let date = startDate; date < first.date && missing.length < 14; date = addDays(date, 1)) {
    missing.push({ ...first, date })
  }
  return [...missing, ...daily]
}

export async function fetchWeather({ destinationId, regionId, startDate, days }, signal) {
  const params = new URLSearchParams({ destinationId, startDate, days: String(days) })
  if (regionId) params.set('regionId', regionId)
  const response = await fetch(`/api/weather?${params}`, { signal })
  let data
  try {
    data = await response.json()
  } catch {
    throw new Error('The weather service returned an invalid response.')
  }
  if (!response.ok) throw new Error(data?.error || 'Weather forecast unavailable.')

  const daily = (Array.isArray(data.forecast) ? data.forecast : [])
    .map((day) => {
      const condition = conditionFromSymbol(day.symbol, day.symbolPhrase)
      return {
        date: day.date,
        condition,
        label: labels[condition],
        high: day.high,
        low: day.low,
      }
    })
    .filter((day) => Number.isFinite(day.high) && Number.isFinite(day.low))
  if (!daily.length) return { ...defaultWeather, source: 'unavailable', daily }

  return { ...summarizeForecast(daily), source: 'forecast', daily: fillPastDays(daily, startDate) }
}

export async function fetchItineraryWeather({ destinationId, regionIds = [], startDate, days }, signal) {
  const uniqueRegionIds = [...new Set(regionIds.filter(Boolean))]
  if (destinationId === 'kerala' && !uniqueRegionIds.length) {
    return { ...defaultWeather, source: 'regional', daily: [] }
  }

  const locations = destinationId === 'kerala' ? uniqueRegionIds : [destinationId]
  const results = await Promise.all(locations.map(async (regionId) => ({
    regionId,
    result: await fetchWeather({
      destinationId,
      ...(destinationId === 'kerala' ? { regionId } : {}),
      startDate,
      days,
    }, signal),
  })))
  const daily = results.flatMap(({ regionId, result }) =>
    result.daily.map((day) => ({ ...day, regionId })))
  return {
    ...defaultWeather,
    source: daily.length ? 'forecast' : results[0]?.result.source || 'unavailable',
    daily,
  }
}
