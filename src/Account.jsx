import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Star } from './Icons'
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth'
import { useAuth } from './AuthContext'
import { auth } from './firebase'
import { failedPasswordRules, passwordRules } from './passwordRules'
import './Account.css'

function authErrorMessage(error) {
  switch (error.code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Could not sign in with those details. Please check your email and password.'
    case 'auth/email-already-in-use':
      return 'An account already uses this email. Try signing in instead.'
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using another sign-in method.'
    case 'auth/operation-not-allowed':
      return 'This sign-in method is not enabled in Firebase Authentication.'
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized for sign-in in Firebase Authentication.'
    case 'auth/popup-closed-by-user':
      return 'The Google sign-in window was closed before sign-in completed.'
    case 'auth/popup-blocked':
      return 'Your browser blocked the sign-in window. Allow pop-ups and try again.'
    case 'auth/weak-password':
      return 'This password does not meet the project’s password requirements.'
    case 'auth/invalid-email':
      return 'Enter a valid email address.'
    case 'app/not-verified':
      return 'Your email is not verified yet. Open the link in the email we sent, then try again.'
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait and try again.'
    case 'auth/network-request-failed':
      return 'Could not reach Firebase. Check your connection and try again.'
    default:
      return `Authentication failed${error.code ? ` (${error.code})` : ''}. Please try again.`
  }
}

export default function Account() {
  const { user, pendingUser, refreshVerification, loading, error: stateError } = useAuth()
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const dialogRef = useRef(null)
  const triggerRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    dialogRef.current?.querySelector('button')?.focus()
    return () => triggerRef.current?.focus()
  }, [open])

  function handleDialogKeyDown(event) {
    if (event.key === 'Escape' && !busy) {
      close()
      return
    }
    if (event.key !== 'Tab') return
    const controls = dialogRef.current.querySelectorAll('button:not(:disabled), input:not(:disabled)')
    const first = controls[0]
    const last = controls[controls.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  function close() {
    setOpen(false)
    setPassword('')
    setError('')
    setMessage('')
  }

  async function run(action, successMessage) {
    setError('')
    setMessage('')
    setBusy(true)
    try {
      await action()
      setPassword('')
      if (successMessage) setMessage(successMessage)
      else close()
    } catch (actionError) {
      setError(authErrorMessage(actionError))
    } finally {
      setBusy(false)
    }
  }

  function submit(event) {
    event.preventDefault()
    if (mode === 'signup') {
      if (failedPasswordRules(password, email).length) {
        setError('Please choose a password that meets every rule below.')
        return
      }
      run(async () => {
        const credential = await createUserWithEmailAndPassword(auth, email, password)
        await sendEmailVerification(credential.user)
      }, 'Account created. We sent a verification link to your email.')
      return
    }
    run(() => signInWithEmailAndPassword(auth, email, password))
  }

  return (
    <>
      <div className="account">
        <button ref={triggerRef} className="account-trigger" type="button" onClick={() => setOpen(true)} disabled={loading}>
          {loading ? 'Checking account…' : user ? 'My account' : pendingUser ? 'Verify email' : 'Log in'}
        </button>
      </div>
      {open && createPortal(
        <div className="account-backdrop" onClick={(event) => { if (event.target === event.currentTarget && !busy) close() }}>
          <div ref={dialogRef} className="account-dialog" role="dialog" aria-modal="true" aria-labelledby="account-title" onKeyDown={handleDialogKeyDown}>
            <button type="button" className="account-close" onClick={close} disabled={busy} aria-label="Close account dialog">×</button>
            <p className="eyebrow"><span><Star /></span> YOUR TRAVEL DIY ACCOUNT</p>
            {user ? (
              <>
                <h2 id="account-title">Welcome <em>back.</em></h2>
                <p className="account-description">Signed in as {user.email || user.displayName || 'a traveler'}.</p>
                <button className="account-submit" type="button" disabled={busy} onClick={() => run(() => signOut(auth))}>Log out</button>
              </>
            ) : pendingUser ? (
              <>
                <h2 id="account-title">Verify your <em>email.</em></h2>
                <p className="account-description">We sent a verification link to {pendingUser.email}. Open it, then come back and confirm below. Check your spam folder too.</p>
                <button className="account-submit" type="button" disabled={busy} onClick={() => run(async () => {
                  if (!(await refreshVerification())) throw Object.assign(new Error('not verified'), { code: 'app/not-verified' })
                })}>I’ve verified my email</button>
                <div className="account-actions">
                  <button type="button" disabled={busy} onClick={() => run(() => sendEmailVerification(pendingUser), 'Verification email sent again.')}>Resend email</button>
                  <button type="button" disabled={busy} onClick={() => run(() => signOut(auth))}>Use a different account</button>
                </div>
              </>
            ) : (
              <>
                <h2 id="account-title">{mode === 'signup' ? 'Join the' : 'Welcome'} <em>{mode === 'signup' ? 'journey.' : 'back.'}</em></h2>
                <p className="account-description">Log in to save your trips and return to them later.</p>
                <button className="account-google" type="button" disabled={busy || !auth} onClick={() => run(() => signInWithPopup(auth, new GoogleAuthProvider()))}>Continue with Google</button>
                <div className="account-divider"><span>or with email</span></div>
                <form className="account-form" onSubmit={submit}>
                  <label>Email address<input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>
                  <label>Password<input type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} required minLength={mode === 'signup' ? 8 : undefined} value={password} onChange={(event) => setPassword(event.target.value)} /></label>
                  {mode === 'signup' && (
                    <ul className="password-rules" aria-label="Password requirements">
                      {passwordRules.map((rule) => <li key={rule.id} className={rule.test(password) ? 'is-met' : undefined}>{rule.label}</li>)}
                      <li className={failedPasswordRules(password, email).includes('email') ? 'is-unmet' : 'is-met'}>Does not contain your email name</li>
                    </ul>
                  )}
                  <button className="account-submit" type="submit" disabled={busy || !auth}>{busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : 'Log in'}</button>
                </form>
                <div className="account-actions">
                  <button type="button" disabled={busy} onClick={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setError(''); setMessage(''); setPassword('') }}>
                    {mode === 'signin' ? 'Create an account' : 'Already have an account? Log in'}
                  </button>
                  {mode === 'signin' && <button type="button" disabled={busy || !auth} onClick={() => {
                    if (!email.trim()) { setError('Enter your email address above to reset your password.'); return }
                    run(() => sendPasswordResetEmail(auth, email.trim()), 'If an account exists for this address, a reset email will be sent.')
                  }}>Forgot password?</button>}
                </div>
              </>
            )}
            {(error || stateError) && <p className="account-error" role="alert">{error || stateError}</p>}
            {message && <p className="account-message" role="status">{message}</p>}
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}
