import { initializeApp } from 'firebase/app'
import { getToken, initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check'
import { getAuth } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'
import { getStorage } from 'firebase/storage'

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}

const missingConfig = Object.entries(config).filter(([, value]) => !value).map(([key]) => key)

export const firebaseError = missingConfig.length
  ? `Firebase is not configured. Missing: ${missingConfig.join(', ')}.`
  : ''

let appCheck = null
const app = firebaseError ? null : initializeApp(config)
export const auth = app ? getAuth(app) : null
export const db = app ? getFirestore(app) : null
export const storage = app ? getStorage(app) : null

// reCAPTCHA Enterprise (invisible) via App Check; off until a site key is configured.
const recaptchaKey = import.meta.env.VITE_RECAPTCHA_SITE_KEY
if (app && recaptchaKey) {
  if (import.meta.env.DEV) self.FIREBASE_APPCHECK_DEBUG_TOKEN = true
  appCheck = initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(recaptchaKey), isTokenAutoRefreshEnabled: true })
}

export async function appCheckHeaders() {
  if (!appCheck) return {}
  try {
    return { 'X-Firebase-AppCheck': (await getToken(appCheck)).token }
  } catch (error) {
    console.error('App Check token failed:', error)
    return {}
  }
}
