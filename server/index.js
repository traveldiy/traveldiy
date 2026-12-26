import { placePhotos } from './photos.js'
import { createServer } from 'node:http'
import { createRemoteJWKSet, jwtVerify } from 'jose'
import { destinations, keralaTripDestination } from '../src/destinations.js'
import { ApiError as HttpError, estimateTripCosts, localityStays, lookupStay, recommendNightStays, recommendStays, searchStays } from './stays.js'
import { buildKeralaEditPrompt, buildKeralaPrompt, buildPrompt, itinerarySchema, keralaItinerarySchema, keralaPlanResponseSchema, validateItinerary, validateKeralaItinerary } from './itinerary.js'
import { fetchForecaWeather, ForecaWeatherError } from './weather.js'
import { parseKeralaItineraryEditRequest, parseKeralaPlanRequest } from './keralaPlan.js'
import { getOpenAIError } from './openaiErrors.js'
import { reserveAiProvider } from './aiRouting.js'
import { callGemini } from './gemini.js'
import { applyKeralaEdit, planDestinationItinerary, planKeralaItinerary } from './planner.js'
import { describeKeralaEdit, interpretKeralaEdit } from './editLanguage.js'

const PORT = Number(process.env.API_PORT || 8787)
const MODEL = process.env.OPENAI_MODEL || 'gpt-6-luna'
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-4-hydrogen'
const PROJECT_ID = process.env.VITE_FIREBASE_PROJECT_ID
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173,https://traveldiy.vercel.app').split(',')
const USER_LIMIT = { perMinute: 2, perDay: 20 }
const GLOBAL_LIMIT_PER_DAY = Number(process.env.GLOBAL_DAILY_LIMIT || 200)
const MAX_BODY_BYTES = 20_000
const LOOKUPS_PER_MINUTE = 30
const lookups = new Map()

const jwks = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'))
const appCheckJwks = createRemoteJWKSet(new URL('https://firebaseappcheck.googleapis.com/v1/jwks'))
const APP_CHECK_PROJECT_NUMBER = process.env.VITE_FIREBASE_MESSAGING_SENDER_ID
const usage = new Map()
let globalDay = { date: '', count: 0 }

function today() {
  return new Date().toISOString().slice(0, 10)
}

function checkRateLimit(uid) {
  const now = Date.now()
  if (globalDay.date !== today()) globalDay = { date: today(), count: 0 }
  if (globalDay.count >= GLOBAL_LIMIT_PER_DAY) throw new HttpError(429, 'The AI planner has reached its daily limit. Please try again tomorrow.')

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
  if (placeIds.some((id) => destination.places.find((place) => place.id === id).locationPending)) {
    throw new HttpError(422, 'A selected place needs a verified map location before it can be added to an itinerary.')
  }
  const days = Number(body.days)
  const travelers = Number(body.travelers)
  if (!Number.isInteger(days) || days < 1 || days > 14) throw new HttpError(400, 'Days must be between 1 and 14.')
  if (!Number.isInteger(travelers) || travelers < 1 || travelers > 20) throw new HttpError(400, 'Travelers must be between 1 and 20.')
  if (!['DRIVE', 'TRANSIT'].includes(body.transport)) throw new HttpError(400, 'Transport is not valid.')
  if (!['ANY', 'VEGETARIAN', 'PURE_VEGETARIAN', 'VEGAN'].includes(body.dietPreference)) throw new HttpError(400, 'Diet preference is not valid.')
  if (!/^\d{2}:\d{2}$/.test(body.startTime)) throw new HttpError(400, 'Start time is not valid.')
  const stay = body.stay && typeof body.stay === 'object'
    ? { name: String(body.stay.name || '').replace(/[\r\n]+/g, ' ').slice(0, 100), lat: Number(body.stay.lat), lng: Number(body.stay.lng) }
    : null
  if (stay && (!stay.name || !Number.isFinite(stay.lat) || !Number.isFinite(stay.lng) || Math.abs(stay.lat) > 90 || Math.abs(stay.lng) > 180)) {
    throw new HttpError(400, 'Stay is not valid.')
  }
  return { destination, stay, placeIds, days, travelers, transport: body.transport, dietPreference: body.dietPreference, startTime: body.startTime }
}

async function callOpenAI(prompt, schema = itinerarySchema, schemaName = 'travel_itinerary', timeoutMs = 45_000) {
  let response
  try {
    response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({
        model: MODEL,
        input: prompt,
        store: false,
        reasoning: { effort: 'low' },
        max_output_tokens: 5000,
        text: {
          format: {
            type: 'json_schema',
            name: schemaName,
            strict: true,
            schema,
          },
        },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (error) {
    console.error('OpenAI request failed', error)
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      throw new HttpError(504, 'The AI planner took too long to respond. Please try again.')
    }
    throw new HttpError(503, 'Could not connect to the AI service. Please try again shortly.')
  }
  let data
  try {
    data = await response.json()
  } catch {
    data = null
  }
  if (!response.ok) {
    console.error('OpenAI error', {
      status: response.status,
      model: MODEL,
      code: data?.error?.code,
      type: data?.error?.type,
      retryAfter: response.headers.get('retry-after'),
      requestId: response.headers.get('x-request-id'),
      requestLimitReset: response.headers.get('x-ratelimit-reset-requests'),
      tokenLimitReset: response.headers.get('x-ratelimit-reset-tokens'),
    })
    throw getOpenAIError(response.status, data?.error, response.headers.get('retry-after'))
  }
  if (data?.status === 'incomplete') {
    throw new HttpError(502, 'The AI response was cut off. Try selecting fewer places and try again.')
  }
  const content = data?.output?.flatMap((item) => Array.isArray(item.content) ? item.content : []) || []
  if (content.some((item) => item.type === 'refusal')) {
    throw new HttpError(502, 'The AI service could not create a plan for these details. Please adjust your selections and try again.')
  }
  const text = content.find((item) => item.type === 'output_text')?.text
  try {
    return JSON.parse(text)
  } catch {
    throw new HttpError(502, 'The AI service returned an unreadable plan. Please try again.')
  }
}

async function selectAiProvider(uid) {
  const secondProvider = process.env.AI_SECOND_PROVIDER
  if (secondProvider && secondProvider !== 'gemini') {
    throw new HttpError(503, 'AI provider routing is not configured correctly. Please contact the site administrator.')
  }
  if (secondProvider === 'gemini' && !process.env.GEMINI_API_KEY) {
    throw new HttpError(503, 'The Gemini planner is not configured. Please contact the site administrator.')
  }
  checkRateLimit(uid)
  const provider = secondProvider === 'gemini' ? await reserveAiProvider(uid) : 'openai'
  console.info('AI provider selected', { provider, model: providerModel(provider) })
  return provider
}

function callAi(provider, prompt, schema = itinerarySchema, schemaName = 'travel_itinerary', timeoutMs = 45_000) {
  return provider === 'gemini'
    ? callGemini(prompt, schema, { model: GEMINI_MODEL, timeoutMs })
    : callOpenAI(prompt, schema, schemaName, timeoutMs)
}

function providerModel(provider) {
  return provider === 'gemini' ? GEMINI_MODEL : MODEL
}

const PLANNER_MODEL = 'algorithmic-planner'

// The built-in planner is the default; set PLANNER_ENGINE=ai to use the OpenAI/Gemini path instead.
function useAiPlanner() {
  return process.env.PLANNER_ENGINE === 'ai'
}

async function handlePlan(request, response) {
  if (!useAiPlanner()) {
    const uid = await authenticate(request)
    checkLookupLimit(uid)
    const input = parseRequest(await readJson(request))
    const itinerary = validateItinerary(planDestinationItinerary(input), input)
    if (!itinerary) {
      console.error('Algorithmic plan failed validation', { destination: input.destination.id, days: input.days })
      throw new HttpError(500, 'The planner could not build a valid itinerary for these details. Try different places or trip length.')
    }
    send(response, 200, { itinerary, model: PLANNER_MODEL }, request)
    return
  }
  if (!process.env.OPENAI_API_KEY) throw new HttpError(503, 'The AI planner is not configured yet.')
  const uid = await authenticate(request)
  const input = parseRequest(await readJson(request))
  const provider = await selectAiProvider(uid)
  const raw = await callAi(provider, buildPrompt(input))
  const itinerary = validateItinerary(raw, input)
  if (!itinerary) throw new HttpError(502, 'The AI plan did not match your selected places. Please try again.')
  send(response, 200, { itinerary, model: providerModel(provider) }, request)
}

function rejectNonViableKeralaPlan(raw, days) {
  if (raw?.viability !== 'not_viable') return
  const reason = typeof raw.viabilityReason === 'string' ? raw.viabilityReason.trim().slice(0, 400) : ''
  throw new HttpError(
    422,
    `This plan is not viable for ${days} day${days === 1 ? '' : 's'}${reason ? `: ${reason}` : ' because the selected must-visit areas cannot be covered realistically.'} Add days or choose fewer must-visit areas.`,
  )
}

async function handleKeralaPlan(request, response) {
  if (!useAiPlanner()) {
    const uid = await authenticate(request)
    checkLookupLimit(uid)
    const input = parseKeralaPlanRequest(await readJson(request))
    const itinerary = validateKeralaItinerary(planKeralaItinerary(input), input)
    if (!itinerary) {
      console.error('Algorithmic Kerala plan failed validation', { days: input.days, startArea: input.startAreaId, endArea: input.endAreaId })
      throw new HttpError(422, `The planner could not build a valid ${input.days}-day plan with these places and areas. Add days, choose fewer must-visit areas, or add more interests.`)
    }
    send(response, 200, { itinerary, model: PLANNER_MODEL }, request)
    return
  }
  if (!process.env.OPENAI_API_KEY) throw new HttpError(503, 'The AI planner is not configured yet.')
  const uid = await authenticate(request)
  const input = parseKeralaPlanRequest(await readJson(request))
  const provider = await selectAiProvider(uid)
  const startedAt = Date.now()
  let raw = await callAi(provider, buildKeralaPrompt(input), keralaPlanResponseSchema, 'kerala_trip_itinerary')
  rejectNonViableKeralaPlan(raw, input.days)
  let itinerary = validateKeralaItinerary(raw, input)
  if (!itinerary) {
    console.warn('Kerala itinerary failed validation; retrying with explicit constraint reminders.')
    const remainingMs = 52_000 - (Date.now() - startedAt)
    if (remainingMs >= 5_000) {
      raw = await callAi(
        provider,
        buildKeralaPrompt(input, { retry: true }),
        keralaPlanResponseSchema,
        'kerala_trip_itinerary',
        remainingMs,
      )
      rejectNonViableKeralaPlan(raw, input.days)
      itinerary = validateKeralaItinerary(raw, input)
    }
  }
  if (!itinerary) {
    throw new HttpError(502, `The AI could not produce a valid ${input.days}-day plan using your selected places and area requirements. Please try again or adjust your preferences.`)
  }
  send(response, 200, { itinerary, model: providerModel(provider) }, request)
}

function keralaEditValidationInput(input) {
  return {
    places: keralaTripDestination.places.filter((place) => !place.locationPending),
    days: input.itinerary.days,
    requiredRegionIds: input.itinerary.tripPreferences.requiredRegionIds,
    mustVisitPlaceIds: input.itinerary.tripPreferences.mustVisitPlaceIds,
    minStopsPerDay: 0,
    startAreaId: input.itinerary.tripPreferences.startArea,
    endAreaId: input.itinerary.tripPreferences.endArea,
    allowEmptyDays: true,
  }
}

async function handleKeralaItineraryEdit(request, response) {
  if (!useAiPlanner()) {
    const uid = await authenticate(request)
    checkLookupLimit(uid)
    const body = await readJson(request)
    const input = parseKeralaItineraryEditRequest(body)
    let action = input.action || interpretKeralaEdit(input.request, input.itinerary)
    if (['arrival', 'endpoint'].includes(action.type) && action.query) {
      if (!body.location) {
        let matches
        try {
          matches = await searchStays({ destinationId: 'kerala', query: action.query })
        } catch (error) {
          if (error instanceof HttpError && error.status === 404) throw new HttpError(422, `No map locations found for “${action.query}”. Try a more specific name.`)
          throw error
        }
        send(response, 200, { needsLocation: { query: action.query, purpose: action.type, results: matches.results } }, request)
        return
      }
      action = {
        type: action.type,
        day: action.day,
        time: action.time,
        location: { ...body.location, kind: action.kind },
      }
    }
    const { itinerary: edited, notes } = applyKeralaEdit(input.itinerary, action)
    const itinerary = validateKeralaItinerary(edited, keralaEditValidationInput(input))
    if (!itinerary) {
      console.error('Algorithmic itinerary edit failed validation', { type: action.type })
      throw new HttpError(422, 'That change would break your itinerary. Try a different change.')
    }
    send(response, 200, { itinerary, notes: [describeKeralaEdit(action), ...notes], model: PLANNER_MODEL }, request)
    return
  }
  if (!process.env.OPENAI_API_KEY) throw new HttpError(503, 'The AI planner is not configured yet.')
  const uid = await authenticate(request)
  const input = parseKeralaItineraryEditRequest(await readJson(request))
  const provider = await selectAiProvider(uid)
  const raw = await callAi(provider, buildKeralaEditPrompt(input), keralaItinerarySchema, 'kerala_trip_itinerary_edit')
  const itinerary = validateKeralaItinerary(raw, {
    places: keralaTripDestination.places.filter((place) => !place.locationPending),
    days: input.itinerary.days,
    requiredRegionIds: input.itinerary.tripPreferences.requiredRegionIds,
    mustVisitPlaceIds: input.itinerary.tripPreferences.mustVisitPlaceIds,
    minStopsPerDay: 0,
    startAreaId: input.itinerary.tripPreferences.startArea,
    endAreaId: input.itinerary.tripPreferences.endArea,
    allowEmptyDays: true,
  })
  if (!itinerary) {
    throw new HttpError(502, 'The AI could not apply that change while keeping your itinerary valid. It may conflict with your selected areas, must-visit places, or daily stop limit. Try a more specific request or rebuild with different trip preferences.')
  }
  send(response, 200, { itinerary, model: providerModel(provider) }, request)
}

const lookupRoutes = {
  '/api/stays/recommend': recommendStays,
  '/api/stays/nightly': recommendNightStays,
  '/api/stays/locality': localityStays,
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

async function handleWeather(request, response) {
  const { searchParams } = new URL(request.url, 'http://localhost')
  try {
    const result = await fetchForecaWeather({
      destinationId: searchParams.get('destinationId'),
      regionId: searchParams.get('regionId') || undefined,
      startDate: searchParams.get('startDate'),
      days: Number(searchParams.get('days')),
    })
    send(response, 200, result, request, 'public, max-age=900')
  } catch (error) {
    if (error instanceof ForecaWeatherError) throw new HttpError(error.status, error.message)
    throw error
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
    } else if (request.method === 'POST' && pathname === '/api/plan') {
      await handlePlan(request, response)
    } else if (request.method === 'POST' && pathname === '/api/kerala-plan') {
      await handleKeralaPlan(request, response)
    } else if (request.method === 'POST' && pathname === '/api/kerala-itinerary-edit') {
      await handleKeralaItineraryEdit(request, response)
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
  createServer(handler).listen(PORT, () => console.log(`API listening on http://localhost:${PORT} (OpenAI model ${MODEL})`))
}
