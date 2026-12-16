import { ApiError } from './stays.js'

const QUOTA_ERROR_CODES = new Set([
  'insufficient_quota',
  'credit_balance_exhausted',
  'organization_spend_limit_exceeded',
  'project_spend_limit_exceeded',
  'api_key_spend_limit_exceeded',
  'organization_usage_limit_exceeded',
  'billing_hard_limit_reached',
])

function retryAfterSeconds(header) {
  if (!header) return null
  const seconds = Number(header)
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds)

  const retryAt = Date.parse(header)
  return Number.isNaN(retryAt) ? null : Math.max(0, Math.ceil((retryAt - Date.now()) / 1000))
}

function formatWait(seconds) {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  if (hours) return `${hours} hour${hours === 1 ? '' : 's'}${minutes ? ` ${minutes} minute${minutes === 1 ? '' : 's'}` : ''}`
  if (minutes) return `${minutes} minute${minutes === 1 ? '' : 's'}`
  return `${seconds} second${seconds === 1 ? '' : 's'}`
}

export function getOpenAIError(status, error, retryAfterHeader) {
  const code = error?.code
  if (status === 429 && (QUOTA_ERROR_CODES.has(code) || error?.type === 'insufficient_quota')) {
    return new ApiError(
      503,
      'The AI planner has reached its OpenAI usage or billing limit. Check the API credit balance and organization, project, or API-key limits.',
    )
  }

  if (status === 429) {
    const waitSeconds = retryAfterSeconds(retryAfterHeader)
    const message = waitSeconds > 300
      ? `The AI provider has applied an extended rate limit. Please retry in about ${formatWait(waitSeconds)}. If this continues, the site administrator should check the provider account's limits and usage.`
      : waitSeconds
        ? `The AI service is rate-limiting requests. Please retry in ${waitSeconds} second${waitSeconds === 1 ? '' : 's'}.`
        : 'The AI service is busy right now. Please try again shortly.'
    return new ApiError(503, message)
  }

  if (status === 503) {
    return new ApiError(503, 'The AI service is temporarily unavailable. Please try again shortly.')
  }

  if (status === 401 || status === 403) {
    return new ApiError(503, 'The AI planner API key is invalid or does not have access. Please contact the site administrator.')
  }

  return new ApiError(502, 'The AI service could not create a plan. Please try again.')
}
