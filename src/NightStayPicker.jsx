import { useState } from 'react'
import { apiPost } from './api'
import { ownStay } from './savedPlan'
import './StayPlanner.css'

export default function NightStayPicker({ destination, day, nextDay, nightIndex, selected, user, onChange }) {
  const [mode, setMode] = useState('recommend')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function search(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setResults(null)
    try {
      if (mode === 'recommend') {
        const response = await apiPost('/api/stays/nightly', {
          destinationId: destination.id,
          overnightArea: day.overnightArea,
          placeIds: day.places.map((place) => place.id),
          nextPlaceId: nextDay.places[0]?.id || null,
        })
        setResults(response.stays)
      } else {
        const response = await apiPost('/api/stays/search', { destinationId: destination.id, query })
        setResults(response.results)
      }
    } catch (searchError) {
      setError(searchError.message)
    } finally {
      setBusy(false)
    }
  }

  function choose(item) {
    onChange(nightIndex, ownStay(item))
    setResults(null)
  }

  return (
    <section className="night-stay-picker" aria-label={`Stay for night ${nightIndex + 1}`}>
      <p className="night-stay-eyebrow">NIGHT {nightIndex + 1}</p>
      <h3>Where to stay after this day</h3>
      <p className="stay-note">
        {day.overnightArea
          ? <>Recommended base: <strong>{day.overnightArea}</strong>, based on your itinerary.</>
          : 'No overnight area was suggested for this day. Search for a stay to add one.'}
      </p>
      {selected && (
        <p className="night-stay-selected">
          <span>Selected: <strong>{selected.name}</strong></span>
          <button type="button" onClick={() => onChange(nightIndex, null)}>Remove</button>
        </p>
      )}
      {!user ? <p className="stay-note">Log in to find or search for a stay.</p> : (
        <>
          <div className="stay-tabs" role="group" aria-label={`Stay options for night ${nightIndex + 1}`}>
            <button type="button" disabled={busy} aria-pressed={mode === 'recommend'} className={mode === 'recommend' ? 'is-active' : ''} onClick={() => { setMode('recommend'); setResults(null); setError('') }}>Recommend stays</button>
            <button type="button" disabled={busy} aria-pressed={mode === 'own'} className={mode === 'own' ? 'is-active' : ''} onClick={() => { setMode('own'); setResults(null); setError('') }}>I have a stay</button>
          </div>
          <form className="stay-panel" onSubmit={search}>
            {mode === 'own' && (
              <label className="stay-own">
                Hotel name or address in {destination.name}
                <input value={query} onChange={(event) => setQuery(event.target.value)} minLength={3} maxLength={120} required placeholder="Hotel name and area" />
              </label>
            )}
            <button className="stay-action" type="submit" disabled={busy || (mode === 'recommend' && !day.overnightArea)}>
              {busy ? 'Searching…' : mode === 'recommend' ? `Find stays${day.overnightArea ? ` near ${day.overnightArea}` : ''}` : 'Find on map'}
            </button>
          </form>
          {error && <p className="stay-error" role="alert">{error}</p>}
          {results && (results.length ? (
            <ul className="stay-list night-stay-results">
              {results.map((item) => (
                <li className="stay-card" key={`${item.lat}:${item.lng}:${item.name}`}>
                  <div>
                    <strong>{item.name}</strong>
                    <p>{item.displayName}</p>
                    <p className="stay-card-links"><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${item.lat},${item.lng}`)}`} target="_blank" rel="noreferrer">View on map</a></p>
                  </div>
                  <button type="button" onClick={() => choose(item)}>Choose this stay</button>
                </li>
              ))}
            </ul>
          ) : <p className="stay-note" role="status">No mapped stays found in this area. Try searching for a specific stay instead.</p>)}
          <p className="stay-note">Map results are not bookings. Check location, availability and price with the property. Recommendations use approximate straight-line proximity to the day’s last stop and the next day’s first stop.</p>
        </>
      )}
    </section>
  )
}
