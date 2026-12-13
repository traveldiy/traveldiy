import { createContext, useContext, useEffect, useState } from 'react'
import { onAuthStateChanged } from 'firebase/auth'
import { auth, firebaseError } from './firebase'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [signedIn, setSignedIn] = useState(null)
  const [, setVersion] = useState(0)
  const [loading, setLoading] = useState(Boolean(auth))
  const [error, setError] = useState(firebaseError)

  useEffect(() => {
    if (!auth) return undefined
    return onAuthStateChanged(auth, (nextUser) => {
      setSignedIn(nextUser)
      setLoading(false)
      setError('')
    }, (authError) => {
      setUser(null)
      setLoading(false)
      setError(`Unable to check sign-in status: ${authError.message}`)
    })
  }, [])

  // Only verified emails count as logged in; the rest see the "verify your email" step.
  const verified = Boolean(signedIn?.emailVerified)
  const user = verified ? signedIn : null
  const pendingUser = signedIn && !verified ? signedIn : null

  // Re-reads the account and forces a fresh token so the server sees email_verified.
  async function refreshVerification() {
    if (!signedIn) return false
    await signedIn.reload()
    if (signedIn.emailVerified) await signedIn.getIdToken(true)
    setVersion((current) => current + 1)
    return signedIn.emailVerified
  }

  return <AuthContext.Provider value={{ user, pendingUser, refreshVerification, loading, error }}>{children}</AuthContext.Provider>
}

export function useAuth() {
  return useContext(AuthContext)
}
