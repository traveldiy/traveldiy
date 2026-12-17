import { ApiError } from './stays.js'

export async function callGemini(prompt, schema, {
  apiKey = process.env.GEMINI_API_KEY,
  model = process.env.GEMINI_MODEL || 'gemini-4-hydrogen',
  timeoutMs = 45_000,
  fetchImpl = fetch,
} = {}) {
  if (!apiKey) throw new ApiError(503, 'The Gemini planner is not configured. Please contact the site administrator.')

  let response
  try {
    response = await fetchImpl('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey, 'Api-Revision': '2026-05-20' },
      body: JSON.stringify({
        model,
        input: prompt,
        store: false,
        generation_config: { thinking_level: 'low', max_output_tokens: 5000 },
        response_format: { type: 'text', mime_type: 'application/json', schema },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (error) {
    console.error('Gemini request failed', error?.name)
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      throw new ApiError(504, 'The AI planner took too long to respond. Please try again.')
    }
    throw new ApiError(503, 'Could not connect to the Gemini service. Please try again later.')
  }

  let data
  try {
    data = await response.json()
  } catch {
    if (response.ok) throw new ApiError(502, 'The Gemini service returned an unreadable response. Please try again.')
    data = null
  }
  if (!response.ok) {
    console.error('Gemini error', { status: response.status, code: data?.error?.code ?? data?.error?.status, model })
    if (response.status === 429) throw new ApiError(503, 'The Gemini service has reached a request or usage limit. Please try again later.')
    if (response.status === 503) throw new ApiError(503, 'The Gemini service is temporarily unavailable. Please try again later.')
    if (response.status === 401 || response.status === 403) {
      throw new ApiError(503, 'The Gemini API key is invalid or does not have access. Please contact the site administrator.')
    }
    throw new ApiError(502, 'The Gemini service could not create a plan. Please try again later.')
  }
  if (data?.status !== 'completed') {
    console.error('Gemini interaction did not complete', { status: data?.status })
    throw new ApiError(502, 'The Gemini service could not complete the plan. Please try again.')
  }
  const steps = Array.isArray(data.steps) ? data.steps : []
  const output = steps.filter((step) => step?.type === 'model_output').at(-1)
  const content = Array.isArray(output?.content) ? output.content : []
  const text = content.filter((item) => item?.type === 'text').map((item) => item.text).join('')
  try {
    return JSON.parse(text)
  } catch {
    throw new ApiError(502, 'The Gemini service returned an unreadable plan. Please try again.')
  }
}
