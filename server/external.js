// Free public data sources: OSRM (road routing), Nominatim (geocoding), Overpass (lodging),
// open.er-api.com (exchange rates) and public fuel-price pages. Results are cached
// to stay within each service's fair-use policy.
const USER_AGENT = 'traveldiy-prototype/1.0 (trip planning demo)'
const HOUR = 3_600_000

const cache = new Map()

async function cached(key, ttl, load) {
  const hit = cache.get(key)
  if (hit && Date.now() - hit.time < ttl) return hit.value
  const value = await load()
  cache.set(key, { time: Date.now(), value })
  if (cache.size > 500) cache.delete(cache.keys().next().value)
  return value
}

async function getJson(url, options = {}) {
  const response = await fetch(url, { ...options, headers: { 'User-Agent': USER_AGENT, ...options.headers }, signal: AbortSignal.timeout(20_000) })
  if (!response.ok) throw new Error(`${new URL(url).hostname} responded ${response.status}`)
  return response.json()
}

// Driving distance (km) and free-flow duration (min) between every pair of points.
export function roadMatrix(points) {
  const coordinates = points.map((point) => `${point.lng},${point.lat}`).join(';')
  return cached(`osrm:${coordinates}`, 24 * HOUR, async () => {
    const data = await getJson(`https://router.project-osrm.org/table/v1/driving/${coordinates}?annotations=distance,duration`)
    if (data.code !== 'Ok' || data.distances.some((row) => row.some((value) => value == null))) throw new Error('No road route between these points')
    return {
      km: data.distances.map((row) => row.map((value) => value / 1000)),
      minutes: data.durations.map((row) => row.map((value) => value / 60)),
    }
  })
}

let lastGeocode = 0
export function geocode(query, countryCode) {
  return cached(`geo:${countryCode}:${query.toLowerCase()}`, 24 * HOUR, async () => {
    // Nominatim allows at most one request per second.
    const wait = lastGeocode + 1100 - Date.now()
    lastGeocode = Date.now() + Math.max(wait, 0)
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait))
    const params = new URLSearchParams({ format: 'json', limit: '1', countrycodes: countryCode, q: query })
    const [match] = await getJson(`https://nominatim.openstreetmap.org/search?${params}`)
    return match ? { lat: Number(match.lat), lng: Number(match.lon), displayName: match.display_name } : null
  })
}

export function searchPlaces(query, countryCode, box) {
  return cached(`search:${countryCode}:${box.join(',')}:${query.toLowerCase()}`, 24 * HOUR, async () => {
    const wait = lastGeocode + 1100 - Date.now()
    lastGeocode = Date.now() + Math.max(wait, 0)
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait))
    const [west, south, east, north] = box
    const params = new URLSearchParams({
      format: 'json', limit: '6', countrycodes: countryCode, q: query,
      viewbox: `${west},${north},${east},${south}`, bounded: '1',
    })
    const found = await getJson(`https://nominatim.openstreetmap.org/search?${params}`)
    return found.map((item) => ({ lat: Number(item.lat), lng: Number(item.lon), displayName: item.display_name }))
  })
}

export function fuzzyPlaces(query, box) {
  return cached(`photon:${box.join(',')}:${query.toLowerCase()}`, 24 * HOUR, async () => {
    const params = new URLSearchParams({ q: query, limit: '8', bbox: box.join(',') })
    const data = await getJson(`https://photon.komoot.io/api/?${params}`)
    return (data.features || []).map(({ properties: p, geometry }) => ({
      lat: geometry.coordinates[1],
      lng: geometry.coordinates[0],
      displayName: [p.name, p.street, p.district, p.city || p.county, p.state].filter(Boolean).join(', '),
    })).filter((item) => item.displayName)
  })
}

export function searchLodgingsNear({ lat, lng }) {
  return cached(`lodgings-near:${lat}:${lng}`, 24 * HOUR, async () => {
    const query = `[out:json][timeout:15];(nwr(around:5000,${lat},${lng})["tourism"~"^(hotel|hostel|guest_house|motel|apartment|resort)$"]["name"];nwr(around:5000,${lat},${lng})["leisure"="resort"]["name"];);out center 500;`
    const params = new URLSearchParams({ data: query })
    const data = await getJson(`https://overpass.openstreetmap.fr/api/interpreter?${params}`)
    if (!Array.isArray(data.elements) || data.remark) throw new Error('OpenStreetMap lodging data is unavailable')
    return data.elements.flatMap((element) => {
      const tags = element.tags || {}
      const lat = element.lat ?? element.center?.lat
      const lng = element.lon ?? element.center?.lon
      if (typeof tags.name !== 'string' || !tags.name.trim() || !Number.isFinite(lat) || !Number.isFinite(lng)) return []
      const stars = /^[1-5]$/.test(tags.stars) ? Number(tags.stars) : null
      const tier = tags.tourism === 'hostel' ? 'hostel' : stars >= 3 ? `${stars}-star` : 'other'
      const parts = [tags.name, tags['addr:street'], tags['addr:suburb'], tags['addr:city']].filter((part) => typeof part === 'string' && part.trim())
      return [{ name: tags.name.trim().slice(0, 120), lat, lng, displayName: parts.join(', ').slice(0, 300), tier, stars }]
    })
  })
}

export function exchangeRates() {
  return cached('rates', 12 * HOUR, async () => {
    const data = await getJson('https://open.er-api.com/v6/latest/USD')
    if (data.result !== 'success') throw new Error('Rates unavailable')
    return { rates: data.rates, asOf: data.time_last_update_utc }
  })
}

// Fallbacks are used only if the live page cannot be read; they are labelled as such.
const fuelSources = {
  kochi: {
    label: 'Petrol, Kerala',
    currency: 'INR',
    url: 'https://www.thehindubusinessline.com/fuel-prices/petrol-price-today/kerala/',
    pattern: /petrol price in Kerala is Rs\.\s*([\d.]+)\s*per litre/i,
    fallback: 105,
  },
  bali: {
    label: 'Pertamax (RON 92), Bali',
    currency: 'IDR',
    url: 'https://petabbm.id/en/fuel-prices/bali',
    pattern: /Pertamax[^<]{0,80}?(?:Rp|IDR)\s*([\d.,]+)/i,
    fallback: 15950,
  },
}

export function fuelPrice(destinationId) {
  const source = fuelSources[destinationId]
  if (!source) return Promise.resolve(null)
  return cached(`fuel:${destinationId}`, 6 * HOUR, async () => {
    try {
      const response = await fetch(source.url, { headers: { 'User-Agent': 'Mozilla/5.0 traveldiy-prototype' }, signal: AbortSignal.timeout(15_000) })
      const html = await response.text()
      const match = html.match(source.pattern)
      const price = match && Number(match[1].replace(/,/g, ''))
      if (price > 0) return { pricePerLitre: price, currency: source.currency, label: source.label, live: true, source: source.url, asOf: new Date().toISOString() }
    } catch (error) {
      console.error('Fuel price lookup failed', error.message)
    }
    return { pricePerLitre: source.fallback, currency: source.currency, label: source.label, live: false, source: source.url, asOf: null }
  })
}
