import { useEffect, useRef, useState } from 'react'
import { apiPost } from './api'
import { ownStay } from './savedPlan'
import './StayPlanner.css'

const tiers = [
  { value: 'all', label: 'All stays' },
  { value: '5-star', label: '5-star' },
  { value: '4-star', label: '4-star' },
  { value: '3-star', label: '3-star' },
  { value: 'hostel', label: 'Hostels' },
  { value: 'other', label: 'Other / unrated' },
]

function StayTiers({ tier, onChange }) {
  return (
    <div className="stay-tiers" role="group" aria-label="Filter by stay type">
      {tiers.map((option) => (
        <button key={option.value} type="button" aria-pressed={tier === option.value} className={tier === option.value ? 'is-active' : ''} onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  )
}

function MappedStays({ results, tier, onChoose }) {
  const [query, setQuery] = useState('')
  const category = tier === 'all' ? results : results.filter((item) => item.tier === tier)
  const search = query.trim().toLocaleLowerCase()
  const matches = category.filter((item) => (
    item.name.toLocaleLowerCase().includes(search) || item.displayName.toLocaleLowerCase().includes(search)
  )).slice(0, 50)

  return (
    <>
      {results.length > 0 && (
        <label className="stay-own stay-results-search">
          Search these stays
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Hotel name or address" />
        </label>
      )}
      <MappedStayResults key={`${tier}:${query}`} results={results} category={category} matches={matches} onChoose={onChoose} />
    </>
  )
}

function MappedStayResults({ results, category, matches, onChoose }) {
  const [limit, setLimit] = useState(5)
  if (!matches.length) {
    return <p className="stay-note" role="status">{!results.length ? 'No mapped stays were found within 5 km. Try a different locality.' : !category.length ? 'No stays in this category are mapped here. Try another category or All stays.' : 'No stays match your search. Try another name or address.'}</p>
  }
  const visible = matches.slice(0, limit)
  return (
    <>
      <ul className="stay-list night-stay-results">
        {visible.map((item) => (
          <li className="stay-card" key={`${item.lat}:${item.lng}:${item.name}`}>
            <div>
              <strong>{item.name}</strong>
              <p>{item.displayName}</p>
              <p>{item.tier === 'hostel' ? 'Hostel' : item.stars ? `${item.stars}-star (mapped)` : 'Star rating not listed'} · Price unavailable</p>
              <p className="stay-card-links"><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${item.lat},${item.lng}`)}`} target="_blank" rel="noreferrer">View on map</a></p>
            </div>
            <button type="button" onClick={() => onChoose(item)}>Choose this stay</button>
          </li>
        ))}
      </ul>
      <p className="stay-note" role="status">Showing {visible.length} of {matches.length} stays.</p>
      {visible.length < matches.length && <button className="stay-action" type="button" onClick={() => setLimit((current) => current + 5)}>Show more</button>}
    </>
  )
}

function LocalityStayModal({ destination, tier, onTierChange, onChoose, onClose }) {
  const dialog = useRef(null)
  const [query, setQuery] = useState('')
  const [locations, setLocations] = useState(null)
  const [location, setLocation] = useState(null)
  const [results, setResults] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  async function findLocations(event) {
    event.preventDefault()
    setBusy('locations')
    setError('')
    setLocations(null)
    setLocation(null)
    setResults(null)
    try {
      const response = await apiPost('/api/stays/search', { destinationId: destination.id, query })
      setLocations(response.results)
    } catch (searchError) {
      setError(searchError.message)
    } finally {
      setBusy('')
    }
  }

  async function selectLocation(item) {
    setBusy('stays')
    setError('')
    setQuery(item.name)
    setLocations(null)
    setLocation(item)
    setResults(null)
    try {
      const response = await apiPost('/api/stays/locality', { destinationId: destination.id, location: { lat: item.lat, lng: item.lng } })
      setResults(response.stays)
    } catch (searchError) {
      setError(searchError.message)
    } finally {
      setBusy('')
    }
  }

  return (
    <dialog ref={dialog} className="stay-locality-modal" aria-labelledby="stay-locality-title" onCancel={(event) => { event.preventDefault(); onClose() }} onClick={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <div className="stay-locality-inner">
        <button type="button" className="stay-locality-close" aria-label="Close locality chooser" onClick={onClose}>×</button>
        <h2 id="stay-locality-title">Choose your locality</h2>
        <p className="stay-note">Search for a town, neighbourhood or landmark in Kerala, then choose a result to see mapped stays within 5 km.</p>
        <form className="stay-panel" onSubmit={findLocations}>
          <label className="stay-own">
            Locality or place name
            <input value={query} onChange={(event) => { setQuery(event.target.value); setLocations(null); setLocation(null); setResults(null); setError('') }} minLength={3} maxLength={120} required disabled={Boolean(busy)} placeholder="e.g. Fort Kochi or Munnar" />
          </label>
          <button className="stay-action" type="submit" disabled={Boolean(busy)}>{busy === 'locations' ? 'Searching…' : 'Find localities'}</button>
        </form>
        {location && <p className="stay-note">Selected locality: {location.displayName}</p>}
        {locations && (
          <div className="stay-locality-options">
            <h3>Choose a location</h3>
            <ul>
              {locations.map((item) => (
                <li key={`${item.lat}:${item.lng}:${item.name}`}>
                  <button type="button" disabled={Boolean(busy)} onClick={() => selectLocation(item)}>
                    <strong>{item.name}</strong><span>{item.displayName}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {busy === 'stays' && <p className="stay-note" role="status">Finding mapped stays…</p>}
        {error && <p className="stay-error" role="alert">{error}</p>}
        {results && (
          <div className="stay-locality-results">
            <h3>Stays near {location.name}</h3>
            <StayTiers tier={tier} onChange={onTierChange} />
            <MappedStays results={results} tier={tier} onChoose={onChoose} />
          </div>
        )}
        <p className="stay-note">Stays are shown five at a time, up to 50 per category. Prices and availability are not provided. Star ratings and property types may be incomplete or outdated; confirm details before booking. <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a></p>
      </div>
    </dialog>
  )
}

export default function NightStayPicker({ destination, day, nextDay, nightIndex, selected, user, onChange }) {
  const [mode, setMode] = useState('recommend')
  const [tier, setTier] = useState('all')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [localityOpen, setLocalityOpen] = useState(false)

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
    setLocalityOpen(false)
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
          {mode === 'recommend' && <StayTiers tier={tier} onChange={setTier} />}
          <form className="stay-panel" onSubmit={search}>
            {mode === 'own' && (
              <label className="stay-own">
                Hotel name or address in {destination.name}
                <input value={query} onChange={(event) => setQuery(event.target.value)} minLength={3} maxLength={120} required placeholder="Hotel name and area" />
              </label>
            )}
            <div className="night-stay-actions">
              <button className="stay-action" type="submit" disabled={busy || (mode === 'recommend' && !day.overnightArea)}>
                {busy ? 'Searching…' : mode === 'recommend' ? `Find stays${day.overnightArea ? ` near ${day.overnightArea}` : ''}` : 'Find on map'}
              </button>
              {mode === 'recommend' && <button className="stay-action" type="button" disabled={busy} onClick={() => setLocalityOpen(true)}>Choose your locality</button>}
            </div>
          </form>
          {error && <p className="stay-error" role="alert">{error}</p>}
          {mode === 'recommend' ? results && <MappedStays results={results} tier={tier} onChoose={choose} /> : results && (results.length ? (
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
          ) : <p className="stay-note" role="status">No mapped stays found. Try another search.</p>)}
          <p className="stay-note">Mapped stays within 5 km are shown five at a time, up to 50 per category. Prices and availability are not provided. Star ratings are map data, not verified classifications; many stays have no rating. Confirm details before booking. Recommendations use approximate straight-line proximity to your route. <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a></p>
          {localityOpen && <LocalityStayModal destination={destination} tier={tier} onTierChange={setTier} onChoose={choose} onClose={() => setLocalityOpen(false)} />}
        </>
      )}
    </section>
  )
}
