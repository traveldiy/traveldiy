import { appCheckHeaders, auth } from './firebase'

export async function apiPost(path, body) {
  const token = await auth.currentUser.getIdToken()
  let response
  try {
    response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(await appCheckHeaders()) },
      body: JSON.stringify(body),
    })
  } catch {
    throw new Error('Could not reach the planner API. Make sure the API server is running.')
  }
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || 'Something went wrong. Please try again.')
  return data
}

export async function apiPublicPost(path, body) {
  let response
  try {
    response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await appCheckHeaders()) },
      body: JSON.stringify(body),
    })
  } catch {
    throw new Error('Could not reach the restaurant search API. Make sure the API server is running.')
  }
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || 'Restaurant search failed. Please try again.')
  return data
}
