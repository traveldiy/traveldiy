import { createHash } from 'node:crypto'
import { cert, getApps, initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { ApiError } from './stays.js'

const WINDOW_MS = 60_000
let firestore

function getRoutingStore() {
  if (firestore) return firestore
  const credentials = process.env.FIREBASE_SERVICE_ACCOUNT_JSON
  if (!credentials || !process.env.VITE_FIREBASE_PROJECT_ID) {
    throw new ApiError(503, 'AI provider routing is not configured. Please contact the site administrator.')
  }
  let serviceAccount
  try {
    serviceAccount = JSON.parse(credentials)
  } catch {
    throw new ApiError(503, 'AI provider routing credentials are invalid. Please contact the site administrator.')
  }
  if (!serviceAccount || typeof serviceAccount !== 'object' || serviceAccount.project_id !== process.env.VITE_FIREBASE_PROJECT_ID) {
    throw new ApiError(503, 'AI provider routing is configured for the wrong Firebase project. Please contact the site administrator.')
  }
  let app = getApps().find((item) => item.name === 'ai-routing')
  if (!app) {
    try {
      app = initializeApp({ credential: cert(serviceAccount), projectId: serviceAccount.project_id }, 'ai-routing')
    } catch {
      throw new ApiError(503, 'AI provider routing credentials are invalid. Please contact the site administrator.')
    }
  }
  firestore = getFirestore(app)
  return firestore
}

export async function reserveAiProvider(uid, { store = getRoutingStore(), now = Date.now } = {}) {
  const userIdHash = createHash('sha256').update(uid).digest('hex')
  const ref = store.collection('_aiRouting').doc(userIdHash)
  try {
    return await store.runTransaction(async (transaction) => {
      const currentTime = now()
      const snapshot = await transaction.get(ref)
      const timestamps = snapshot.exists ? snapshot.data().timestamps : []
      if (!Array.isArray(timestamps) || timestamps.some((time) => !Number.isFinite(time))) {
        throw new Error('Invalid AI routing state')
      }
      const recent = timestamps.filter((time) => time > currentTime - WINDOW_MS)
      if (recent.length >= 2) throw new ApiError(429, 'Please wait a minute before generating another plan.')
      transaction.set(ref, { timestamps: [...recent, currentTime] })
      return recent.length === 0 ? 'openai' : 'gemini'
    })
  } catch (error) {
    if (error instanceof ApiError) throw error
    console.error('AI provider routing transaction failed', error)
    throw new ApiError(503, 'AI provider routing is unavailable. Please try again later.')
  }
}
