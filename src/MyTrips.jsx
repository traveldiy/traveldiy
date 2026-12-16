import { useEffect, useState } from 'react'
import { collection, deleteDoc, doc, onSnapshot } from 'firebase/firestore'
import { Arrow, Star } from './Icons'
import { useAuth } from './AuthContext'
import { db } from './firebase'
import { destinations } from './destinations'
import { MAX_SAVED_TRIPS, savedTripHref } from './savedTrips'
import SiteFooter from './SiteFooter'
import SiteHeader from './SiteHeader'
import './MyTrips.css'

function formatStartDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'Date not set'
  const date = new Date(`${value}T00:00:00.000Z`)
  if (Number.isNaN(date.getTime())) return 'Date not set'
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date)
}

function tripTimestamp(value) {
  if (typeof value?.toMillis === 'function') return value.toMillis()
  return 0
}

export default function MyTrips() {
  const { user, loading: authLoading, error: authError } = useAuth()
  const [tripsState, setTripsState] = useState({ uid: null, items: [] })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [deletingTripId, setDeletingTripId] = useState(null)
  const trips = tripsState.uid === user?.uid ? tripsState.items : []

  useEffect(() => {
    if (!user || !db) {
      setTripsState({ uid: null, items: [] })
      setLoading(false)
      setError(user && !db ? 'Saved trips are unavailable because the account database is not configured.' : '')
      return undefined
    }

    setLoading(true)
    setError('')
    return onSnapshot(collection(db, 'users', user.uid, 'trips'), (snapshot) => {
      const items = snapshot.docs
        .map((trip) => ({ id: trip.id, ...trip.data() }))
        .sort((a, b) => tripTimestamp(b.updatedAt || b.createdAt) - tripTimestamp(a.updatedAt || a.createdAt))
      setTripsState({ uid: user.uid, items })
      setLoading(false)
      setError('')
    }, (snapshotError) => {
      console.error('Could not load account trips', snapshotError)
      setTripsState({ uid: user.uid, items: [] })
      setLoading(false)
      setError(`Could not load your trips (${snapshotError.code || 'unknown error'}). Check your account connection and try again.`)
    })
  }, [user])

  function openTrip(trip) {
    const href = savedTripHref(trip)
    if (!href) {
      setError('This saved trip is no longer available to open.')
      return
    }
    window.location.hash = href
  }

  async function deleteTrip(trip) {
    if (!user || !db || deletingTripId) return
    const destination = destinations.find((item) => item.id === trip.destinationId)?.name || 'this'
    if (!window.confirm(`Delete your saved ${destination} trip? This cannot be undone.`)) return

    setDeletingTripId(trip.id)
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'trips', trip.id))
    } catch (deleteError) {
      console.error('Could not delete account trip', deleteError)
      setError('Could not delete this saved trip. Check your connection and try again.')
    } finally {
      setDeletingTripId(null)
    }
  }

  return (
    <>
      <SiteHeader isMyTrips />
      <main className="my-trips-page" id="top">
        <div className="my-trips-shell">
          <header className="my-trips-heading">
            <p className="my-trips-eyebrow"><Star /> YOUR ACCOUNT</p>
            <h1>My <em>trips.</em></h1>
            <p>Your saved plans, together in one place. Open a trip to pick up where you left off.</p>
          </header>

          {user && !loading && !error && (
            <p className="my-trips-count" role="status">
              {trips.length} of {MAX_SAVED_TRIPS} saved trips used across your account.
            </p>
          )}
          {authError && <p className="my-trips-message is-error" role="alert">{authError}</p>}
          {authLoading ? (
            <p className="my-trips-message" role="status">Checking your account…</p>
          ) : !user ? (
            <section className="my-trips-empty">
              <h2>Sign in to see your trips</h2>
              <p>Use the account button in the header to access trips saved to your account.</p>
            </section>
          ) : loading ? (
            <p className="my-trips-message" role="status">Loading your saved trips…</p>
          ) : error ? (
            <p className="my-trips-message is-error" role="alert">{error}</p>
          ) : trips.length ? (
            <section className="my-trips-grid" aria-label="Saved trips">
              {trips.map((trip) => {
                const destination = destinations.find((item) => item.id === trip.destinationId)
                const days = Number.isInteger(trip.days) && trip.days > 0 ? trip.days : null
                const travelers = Number.isInteger(trip.travelers) && trip.travelers > 0 ? trip.travelers : null
                const stopCount = trip.workingItinerary?.placeIds?.length || trip.placeIds?.length || 0
                const summaryValue = trip.workingItinerary?.aiExtra?.summary || trip.plan?.summary
                const summary = typeof summaryValue === 'string' ? summaryValue : ''
                const isKeralaItinerary = trip.destinationId === 'kerala'
                const openable = Boolean(savedTripHref(trip))

                return (
                  <article className="my-trip-card" key={trip.id}>
                    <div className="my-trip-image">
                      {destination?.image && <img src={destination.image} alt="" loading="lazy" />}
                      <span>{destination?.name || 'Saved trip'}</span>
                    </div>
                    <div className="my-trip-content">
                      <p className="my-trip-kind">{isKeralaItinerary ? 'KERALA ITINERARY' : 'SAVED DESTINATION PLAN'}</p>
                      <h2>{destination?.name || 'Saved trip'}</h2>
                      <p className="my-trip-meta">
                        <time dateTime={trip.startDate || undefined}>{formatStartDate(trip.startDate)}</time>
                        {days && ` · ${days} ${days === 1 ? 'day' : 'days'}`}
                        {travelers && ` · ${travelers} ${travelers === 1 ? 'traveler' : 'travelers'}`}
                      </p>
                      {summary && <p className="my-trip-summary">{summary}</p>}
                      {stopCount > 0 && <p className="my-trip-stops">{stopCount} saved places</p>}
                      <div className="my-trip-actions">
                        <button type="button" onClick={() => openTrip(trip)} disabled={!openable}>
                          Open trip <Arrow />
                        </button>
                        <button
                          className="my-trip-delete"
                          type="button"
                          onClick={() => deleteTrip(trip)}
                          disabled={deletingTripId !== null}
                          aria-label={`Delete ${destination?.name || 'saved'} trip`}
                        >
                          {deletingTripId === trip.id ? 'Deleting…' : 'Delete'}
                        </button>
                      </div>
                    </div>
                  </article>
                )
              })}
            </section>
          ) : (
            <section className="my-trips-empty">
              <h2>Your next trip starts here</h2>
              <p>Save a destination plan or a Kerala itinerary and it will appear here.</p>
              <a href="/#destinations">Explore destinations <Arrow /></a>
            </section>
          )}
        </div>
      </main>
      <SiteFooter />
    </>
  )
}
