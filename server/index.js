import { placePhotos } from './photos.js'
import { createServer } from 'node:http'
import { createRemoteJWKSet, jwtVerify } from 'jose'
import { destinations } from '../src/destinations.js'
import { ApiError as HttpError, estimateTripCosts, lookupStay, recommendStays, searchStays } from './stays.js'
import { buildPrompt, itinerarySchema, validateItinerary } from './itinerary.js'
import { fetchGoogleForecast } from './googleWeather.js'
import { fetchNearbyRestaurants } from './googlePlaces.js'

const PORT = Number(process.env.API_PORT || 8787)
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'
const PROJECT_ID = process.env.VITE_FIREBASE_PROJECT_ID
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173,https://traveldiy.vercel.app').split(',')
// Stay well inside Gemini free-tier limits (per-minute and per-day request caps).
const USER_LIMIT = { perMinute: 2, perDay: 20 }
const GLOBAL_LIMIT_PER_DAY = Number(process.env.GLOBAL_DAILY_LIMIT || 200)
const MAX_BODY_BYTES = 20_000
const LOOKUPS_PER_MINUTE = 30
const WEATHER_REQUESTS_PER_MINUTE = 30
const RESTAURANT_REQUESTS_PER_MINUTE = Number(process.env.GOOGLE_PLACES_PER_MINUTE_LIMIT || 3)
const RESTAURANT_DAILY_LIMIT = Number(process.env.GOOGLE_PLACES_DAILY_LIMIT || 20)
const lookups = new Map()
const weatherRequests = new Map()
const restaurantRequests = new Map()

const jwks = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'))
const appCheckJwks = createRemoteJWKSet(new URL('https://firebaseappcheck.googleapis.com/v1/jwks'))
const APP_CHECK_PROJECT_NUMBER = process.env.VITE_FIREBASE_MESSAGING_SENDER_ID
const usage = new Map()
let globalDay = { date: '', count: 0 }
let restaurantDay = { date: '', count: 0 }

function today() {
  return new Date().toISOString().slice(0, 10)
}

function checkRateLimit(uid) {
  const now = Date.now()
  if (globalDay.date !== today()) globalDay = { date: today(), count: 0 }
  if (globalDay.count >= GLOBAL_LIMIT_PER_DAY) throw new HttpError(429, 'The AI planner has reached its daily free limit. Please try again tomorrow.')

  const entry = usage.get(uid) || { date: today(), day: 0, recent: [] }
  if (entry.date !== today()) Object.assign(entry, { date: today(), day: 0 })
  entry.recent = entry.recent.filter((time) => now - time < 60_000)
  if (entry.recent.length >= USER_LIMIT.perMinute) throw new HttpError(429, 'Please wait a minute before generating another plan.')
  if (entry.day >= USER_LIMIT.perDay) throw new HttpError(429, 'You have reached today’s limit of AI plans. Please try again tomorrow.')

  entry.recent.push(now)
  entry.day += 1
  globalDay.count += 1
  usage.set(uid, entry)
}

function checkLookupLimit(uid) {
  const now = Date.now()
  const recent = (lookups.get(uid) || []).filter((time) => now - time < 60_000)
  if (recent.length >= LOOKUPS_PER_MINUTE) throw new HttpError(429, 'Too many requests. Please wait a moment.')
  recent.push(now)
  lookups.set(uid, recent)
}

function checkWeatherLimit(request) {
  const forwardedFor = request.headers['x-forwarded-for']
  const clientIp = (Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor)?.split(',')[0].trim()
    || request.socket?.remoteAddress
    || 'unknown'
  const now = Date.now()
  const recent = (weatherRequests.get(clientIp) || []).filter((time) => now - time < 60_000)
  if (recent.length >= WEATHER_REQUESTS_PER_MINUTE) throw new HttpError(429, 'Too many weather requests. Please wait a moment.')
  recent.push(now)
  weatherRequests.set(clientIp, recent)
}

function checkRestaurantLimit(request) {
  const forwardedFor = request.headers['x-forwarded-for']
  const clientIp = (Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor)?.split(',')[0].trim()
    || request.socket?.remoteAddress
    || 'unknown'
  const now = Date.now()
  if (restaurantDay.date !== today()) restaurantDay = { date: today(), count: 0 }
  if (restaurantDay.count >= RESTAURANT_DAILY_LIMIT) {
    throw new HttpError(429, 'Restaurant search has reached its daily limit. Please try again tomorrow.')
  }

  const recent = (restaurantRequests.get(clientIp) || []).filter((time) => now - time < 60_000)
  if (recent.length >= RESTAURANT_REQUESTS_PER_MINUTE) {
    throw new HttpError(429, 'Too many restaurant searches. Please wait a moment.')
  }
  recent.push(now)
  restaurantRequests.set(clientIp, recent)
  restaurantDay.count += 1
}

async function verifyAppCheck(request) {
  if (process.env.APPCHECK_ENFORCE !== 'true') return
  const token = request.headers['x-firebase-appcheck']
  if (!token) throw new HttpError(401, 'Security check failed. Please reload the page and try again.')
  try {
    await jwtVerify(token, appCheckJwks, {
      issuer: `https://firebaseappcheck.googleapis.com/${APP_CHECK_PROJECT_NUMBER}`,
      audience: `projects/${APP_CHECK_PROJECT_NUMBER}`,
    })
  } catch {
    throw new HttpError(401, 'Security check failed. Please reload the page and try again.')
  }
}

async function authenticate(request) {
  await verifyAppCheck(request)
  const token = request.headers.authorization?.match(/^Bearer (.+)$/)?.[1]
  if (!token) throw new HttpError(401, 'Log in to use the AI planner.')
  let verifiedUid
  let verified
  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer: `https://securetoken.google.com/${PROJECT_ID}`,
      audience: PROJECT_ID,
    })
    if (!payload.sub) throw new Error('missing subject')
    verifiedUid = payload.sub
    verified = payload.email_verified === true
  } catch {
    throw new HttpError(401, 'Your session has expired. Please log in again.')
  }
  if (!verified) throw new HttpError(403, 'Verify your email address to use the planner.')
  return verifiedUid
}

async function readJson(request) {
  // Vercel pre-parses the body, so the stream is already consumed there.
  if (request.body !== undefined) {
    if (request.body && typeof request.body === 'object' && JSON.stringify(request.body).length <= MAX_BODY_BYTES) return request.body
    throw new HttpError(400, 'Request body must be valid JSON.')
  }
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) throw new HttpError(413, 'Request is too large.')
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new HttpError(400, 'Request body must be valid JSON.')
  }
}

function parseRequest(body) {
  const destination = destinations.find((item) => item.id === body.destinationId)
  if (!destination) throw new HttpError(400, 'Unknown destination.')
  const placeIds = Array.isArray(body.placeIds) ? [...new Set(body.placeIds)] : []
  if (!placeIds.length || placeIds.some((id) => !destination.places.some((place) => place.id === id))) {
    throw new HttpError(400, 'Choose at least one valid place.')
  }
  const days = Number(body.days)
  const travelers = Number(body.travelers)
  const budget = Number(body.budget)
  if (!Number.isInteger(days) || days < 1 || days > 14) throw new HttpError(400, 'Days must be between 1 and 14.')
  if (!Number.isInteger(travelers) || travelers < 1 || travelers > 20) throw new HttpError(400, 'Travelers must be between 1 and 20.')
  if (!Number.isFinite(budget) || budget < 0 || budget > 1e9) throw new HttpError(400, 'Budget is not valid.')
  if (!['DRIVE', 'TRANSIT'].includes(body.transport)) throw new HttpError(400, 'Transport is not valid.')
  if (!['ANY', 'VEGETARIAN', 'PURE_VEGETARIAN', 'VEGAN'].includes(body.dietPreference)) throw new HttpError(400, 'Diet preference is not valid.')
  if (!/^[A-Z]{3}$/.test(body.currency)) throw new HttpError(400, 'Currency is not valid.')
  if (!/^\d{2}:\d{2}$/.test(body.startTime)) throw new HttpError(400, 'Start time is not valid.')
  const stay = body.stay && typeof body.stay === 'object'
    ? { name: String(body.stay.name || '').replace(/[\r\n]+/g, ' ').slice(0, 100), lat: Number(body.stay.lat), lng: Number(body.stay.lng) }
    : null
  if (stay && (!stay.name || !Number.isFinite(stay.lat) || !Number.isFinite(stay.lng) || Math.abs(stay.lat) > 90 || Math.abs(stay.lng) > 180)) {
    throw new HttpError(400, 'Stay is not valid.')
  }
  return { destination, stay, placeIds, days, travelers, budget, transport: body.transport, dietPreference: body.dietPreference, currency: body.currency, startTime: body.startTime }
}

async function callGemini(prompt) {
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: itinerarySchema, temperature: 0.6 },
    }),
    signal: AbortSignal.timeout(45_000),
  })
  if (response.status === 429) throw new HttpError(503, 'The AI service is busy right now. Please try again shortly.')
  if (!response.ok) {
    console.error('Gemini error', response.status, (await response.text()).slice(0, 300))
    throw new HttpError(502, 'The AI service could not create a plan. Please try again.')
  }
  const data = await response.json()
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text
  try {
    return JSON.parse(text)
  } catch {
    throw new HttpError(502, 'The AI service returned an unreadable plan. Please try again.')
  }
}

async function handlePlan(request, response) {
  if (!process.env.GEMINI_API_KEY) throw new HttpError(503, 'The AI planner is not configured yet.')
  const uid = await authenticate(request)
  const input = parseRequest(await readJson(request))
  checkRateLimit(uid)
  const raw = await callGemini(buildPrompt(input))
  const itinerary = validateItinerary(raw, input)
  if (!itinerary) throw new HttpError(502, 'The AI plan did not match your selected places. Please try again.')
  send(response, 200, { itinerary, model: MODEL }, request)
}

const lookupRoutes = {
  '/api/stays/recommend': recommendStays,
  '/api/stays/lookup': lookupStay,
  '/api/stays/search': searchStays,
  '/api/trip/estimate': estimateTripCosts,
}

async function handleLookup(request, response, handler) {
  const uid = await authenticate(request)
  checkLookupLimit(uid)
  const body = await readJson(request)
  try {
    send(response, 200, await handler(body), request)
  } catch (error) {
    if (error instanceof HttpError) throw error
    console.error(error)
    throw new HttpError(502, 'A travel data service is unavailable right now. Please try again shortly.')
  }
}

function isIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function addDays(date, count) {
  const result = new Date(`${date}T00:00:00.000Z`)
  result.setUTCDate(result.getUTCDate() + count)
  return result.toISOString().slice(0, 10)
}

async function handleWeather(request, response) {
  const { searchParams } = new URL(request.url, 'http://localhost')
  const destination = destinations.find((item) => item.id === searchParams.get('destinationId'))
  if (!destination) throw new HttpError(400, 'Unknown destination.')
  const startDate = searchParams.get('startDate')
  const days = Number(searchParams.get('days'))
  if (!isIsoDate(startDate) || !Number.isInteger(days) || days < 1 || days > 14) {
    throw new HttpError(400, 'Weather dates are not valid.')
  }

  const endDate = addDays(startDate, days - 1)
  const todayDate = today()
  if (endDate < addDays(todayDate, -1) || startDate > addDays(todayDate, 10)) {
    send(response, 200, { daily: [] }, request)
    return
  }
  if (!process.env.GOOGLE_WEATHER_API_KEY) throw new HttpError(503, 'Google Weather API is not configured.')
  checkWeatherLimit(request)

  const lat = destination.places.reduce((sum, place) => sum + place.lat, 0) / destination.places.length
  const lng = destination.places.reduce((sum, place) => sum + place.lng, 0) / destination.places.length
  try {
    const { daily: forecast, expiresAt } = await fetchGoogleForecast({ lat, lng })
    const daily = forecast.filter((day) => day.date >= startDate && day.date <= endDate)
    const cacheSeconds = Math.floor((expiresAt - Date.now()) / 1000)
    const cacheControl = cacheSeconds > 0 ? `public, max-age=0, s-maxage=${cacheSeconds}` : 'no-store'
    send(response, 200, { daily }, request, cacheControl)
  } catch (error) {
    console.error('Google Weather API request failed', error.message)
    throw new HttpError(502, 'Google Weather API is unavailable.')
  }
}

async function handleNearbyRestaurants(request, response) {
  await verifyAppCheck(request)
  if (!process.env.GOOGLE_PLACES_API_KEY) {
    throw new HttpError(503, 'Google Places is not configured. Add a server-side GOOGLE_PLACES_API_KEY to enable restaurant search.')
  }

  const body = await readJson(request)
  const validLatitude = Number.isFinite(body?.latitude) && Math.abs(body.latitude) <= 90
  const validLongitude = Number.isFinite(body?.longitude) && Math.abs(body.longitude) <= 180
  const validDietPreferences = new Set(['ANY', 'VEGETARIAN', 'PURE_VEGETARIAN', 'VEGAN'])
  if (!validLatitude || !validLongitude || !validDietPreferences.has(body?.dietPreference)) {
    throw new HttpError(400, 'Location or food preference is not valid.')
  }
  checkRestaurantLimit(request)

  try {
    const restaurants = await fetchNearbyRestaurants({
      latitude: body.latitude,
      longitude: body.longitude,
      dietPreference: body.dietPreference,
    })
    send(response, 200, { restaurants }, request)
  } catch (error) {
    console.error('Google Places API request failed', error.message)
    throw new HttpError(502, 'Google Maps restaurant search failed. Please try again.')
  }
}

function send(response, status, body, request, cacheControl = 'no-store') {
  const origin = request.headers.origin
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': cacheControl }
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin
    headers.Vary = 'Origin'
  }
  response.writeHead(status, headers)
  response.end(JSON.stringify(body))
}

export async function handler(request, response) {
  try {
    const { pathname } = new URL(request.url, 'http://localhost')
    if (request.method === 'OPTIONS') {
      const headers = {
        'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Firebase-AppCheck',
        'Access-Control-Allow-Methods': 'GET, POST',
      }
      if (ALLOWED_ORIGINS.includes(request.headers.origin)) headers['Access-Control-Allow-Origin'] = request.headers.origin
      response.writeHead(204, headers)
      response.end()
    } else if (request.method === 'GET' && pathname === '/api/health') {
      send(response, 200, { ok: true }, request)
    } else if (request.method === 'GET' && pathname === '/api/place-photos') {
      const { searchParams } = new URL(request.url, 'http://localhost')
      const photos = await placePhotos(searchParams.get('destinationId'), searchParams.get('placeId'))
      if (!photos) throw new HttpError(404, 'Place not found.')
      send(response, 200, { photos }, request)
    } else if (request.method === 'GET' && pathname === '/api/weather') {
      await handleWeather(request, response)
    } else if (request.method === 'POST' && pathname === '/api/restaurants/nearby') {
      await handleNearbyRestaurants(request, response)
    } else if (request.method === 'POST' && pathname === '/api/plan') {
      await handlePlan(request, response)
    } else if (request.method === 'POST' && lookupRoutes[pathname]) {
      await handleLookup(request, response, lookupRoutes[pathname])
    } else {
      throw new HttpError(404, 'Not found.')
    }
  } catch (error) {
    if (!(error instanceof HttpError)) console.error(error)
    send(response, error.status || 500, { error: error.status ? error.message : 'Something went wrong.' }, request)
  }
}

if (!process.env.VERCEL) {
  createServer(handler).listen(PORT, () => console.log(`API listening on http://localhost:${PORT} (model ${MODEL})`))
}
