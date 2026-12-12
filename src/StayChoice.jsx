import { useEffect, useMemo, useRef, useState } from 'react'
import { Star } from './Icons'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { apiPost } from './api'
import { StayCard } from './StayPlanner'
import './StayChoice.css'

export const stayTiers = [
  { value: '5-star', label: '5-star' },
  { value: '4-star', label: '4-star' },
  { value: '3-star', label: '3-star' },
  { value: 'hostel', label: 'Hostel' },
]

function kmBetween(a, b) {
  const rad = Math.PI / 180
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad)
  const y = (b.lat - a.lat) * rad
  return Math.sqrt(x * x + y * y) * 6371
}

function nearbyPlaces(destination, point) {
  return destination.places
    .map((place) => ({ place, km: kmBetween(point, place) }))
    .filter((item) => item.km <= 4)
    .sort((a, b) => a.km - b.km)
    .slice(0, 4)
}

function splitName(item) {
  const [name, ...rest] = item.displayName.split(',')
  return { name: name.trim(), area: rest.slice(0, 3).join(',').trim() }
}

function ResultsMap({ results, selected, onSelect, nearby }) {
  const node = useRef(null)
  const mapRef = useRef(null)
  const markers = useRef([])

  useEffect(() => {
    const map = L.map(node.current, { scrollWheelZoom: false })
    mapRef.current = map
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 16, attribution: 'Tiles &copy; Esri',
    }).addTo(map)
    return () => map.remove()
  }, [])

  useEffect(() => {
    const map = mapRef.current
    markers.current.forEach((marker) => marker.remove())
    const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
    const hotels = results.map((item, index) => {
      const marker = L.marker([item.lat, item.lng], {
        zIndexOffset: index === selected ? 1000 : 0,
        icon: L.divIcon({ className: 'stop-marker', html: `<span class="pick-pin${index === selected ? ' is-active' : ''}">🏨</span>`, iconSize: [30, 30], iconAnchor: [15, 15] }),
      }).addTo(map).on('click', () => onSelect(index))
      marker.bindTooltip(escape(splitName(item).name), { permanent: true, direction: 'top', offset: [0, -14], className: 'pick-label' })
      return marker
    })
    const around = nearby.map((item) => L.marker([item.place.lat, item.place.lng], {
      interactive: false,
      icon: L.divIcon({ className: 'stop-marker', html: '<span class="near-dot"></span>', iconSize: [10, 10], iconAnchor: [5, 5] }),
    }).addTo(map).bindTooltip(escape(item.place.name), { permanent: true, direction: 'bottom', offset: [0, 6], className: 'near-label' }))
    markers.current = [...hotels, ...around]
    const points = [...results.map((item) => [item.lat, item.lng]), ...nearby.map((item) => [item.place.lat, item.place.lng])]
    map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 15 })
  }, [results, selected, onSelect, nearby])

  return <div className="stay-choice-map" ref={node} />
}

export default function StayChoice({ destination, user, value, onChange, placeIds = [] }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [selected, setSelected] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const nearby = useMemo(() => (results[selected] ? nearbyPlaces(destination, results[selected]) : []), [destination, results, selected])

  const [suggestions, setSuggestions] = useState(null)
  const [suggesting, setSuggesting] = useState(false)
  const [suggestError, setSuggestError] = useState('')
  const tierLabel = value.tier === 'hostel' ? 'hostels' : `${value.tier} stays`

  async function suggest() {
    setSuggesting(true)
    setSuggestError('')
    try {
      setSuggestions(await apiPost('/api/stays/recommend', { destinationId: destination.id, placeIds, tier: value.tier }))
    } catch (suggestFailure) {
      setSuggestError(suggestFailure.message)
    } finally {
      setSuggesting(false)
    }
  }

  function chooseSuggestion(hotel) {
    onChange({ ...value, mode: 'have', own: { name: hotel.name, lat: hotel.lat, lng: hotel.lng } })
    setSuggestions(null)
  }

  async function lookup(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setResults([])
    setSelected(0)
    try {
      setResults((await apiPost('/api/stays/search', { destinationId: destination.id, query })).results)
    } catch (lookupError) {
      setError(lookupError.message)
    } finally {
      setBusy(false)
    }
  }

  function useMatch() {
    const pick = results[selected]
    onChange({ ...value, own: { name: pick.name, lat: pick.lat, lng: pick.lng } })
    setResults([])
    setQuery('')
  }

  return (
    <section className="stay-choice" id="stay-choice" aria-labelledby="stay-choice-heading">
      <div className="stay-choice-copy">
        <p className="eyebrow"><span><Star /></span> STEP 1 · YOUR STAY</p>
        <h2 id="stay-choice-heading">Do you already have <em>a stay?</em></h2>
        <p>Tell us first so every day starts and ends where you sleep. No stay yet? Pick a type and we’ll suggest places once your itinerary is ready.</p>
      </div>

      <div className="stay-choice-body">
        <div className="stay-choice-toggle" role="radiogroup" aria-label="Do you have a stay?">
          <button type="button" role="radio" aria-checked={value.mode === 'have'} className={value.mode === 'have' ? 'is-active' : ''} onClick={() => onChange({ ...value, mode: 'have' })}>Yes, I have one</button>
          <button type="button" role="radio" aria-checked={value.mode === 'need'} className={value.mode === 'need' ? 'is-active' : ''} onClick={() => onChange({ ...value, mode: 'need' })}>Not yet — suggest some</button>
        </div>

        {value.mode === 'have' ? (
          value.own ? (
            <p className="stay-choice-picked">
              <span aria-hidden="true">✓</span> Staying at <strong>{value.own.name}</strong>
              <button type="button" onClick={() => onChange({ ...value, own: null })}>Change</button>
            </p>
          ) : user ? (
            <form onSubmit={lookup} className="stay-choice-form">
              <label>
                Hotel name or address in {destination.name}
                <input value={query} onChange={(event) => setQuery(event.target.value)} minLength={3} maxLength={120} required placeholder="e.g. Hotel Seagull, Fort Kochi" />
              </label>
              <button type="submit" disabled={busy}>{busy ? 'Searching…' : 'Find on map'}</button>
              {results.length > 0 && (
                <div className="stay-choice-match">
                  <ResultsMap results={results} selected={selected} onSelect={setSelected} nearby={nearby} />
                  <ul className="stay-choice-results">
                    {results.map((item, index) => (
                      <li key={`${item.lat},${item.lng}`}>
                        <button type="button" className={index === selected ? 'is-active' : ''} onClick={() => setSelected(index)}>
                          <strong>{splitName(item).name}</strong>
                          <small>{splitName(item).area}</small>
                        </button>
                      </li>
                    ))}
                  </ul>
                  {nearby.length > 0 && (
                    <p className="stay-choice-nearby">Nearby: {nearby.map((item) => `${item.place.name} (${item.km.toFixed(1)} km)`).join(' · ')}</p>
                  )}
                  <button type="button" onClick={useMatch}>Use “{results[selected].name}”</button>
                </div>
              )}
              {error && <p className="stay-choice-error" role="alert">{error}</p>}
            </form>
          ) : <p className="stay-choice-hint">Log in to look up your stay’s location.</p>
        ) : (
          <fieldset className="stay-choice-tiers">
            <legend>What kind of stay do you prefer?</legend>
            {stayTiers.map((option) => (
              <label key={option.value} className={value.tier === option.value ? 'is-active' : ''}>
                <input type="radio" name="stay-pref" value={option.value} checked={value.tier === option.value} onChange={() => { onChange({ ...value, tier: option.value }); setSuggestions(null) }} />
                {option.label}
              </label>
            ))}
          </fieldset>
        )}
        {value.mode === 'need' && (
          user ? (
            <div className="stay-choice-suggest">
              <button type="button" disabled={suggesting || !placeIds.length} onClick={suggest}>
                {suggesting ? 'Finding stays…' : `Show ${tierLabel}`}
              </button>
              {!placeIds.length && <p className="stay-choice-hint">Add a few places to your shortlist below first. We rank stays by how close they are to them.</p>}
              {suggestError && <p className="stay-choice-error" role="alert">{suggestError}</p>}
              {suggestions && (suggestions.hotels.length ? (
                <ul className="stay-list">
                  {suggestions.hotels.map((hotel) => (
                    <StayCard key={hotel.id} hotel={hotel} currency={suggestions.currency} chosen={false} onChoose={chooseSuggestion} />
                  ))}
                </ul>
              ) : <p className="stay-choice-hint">We don’t have {value.tier} stays listed for {destination.name} yet.</p>)}
            </div>
          ) : <p className="stay-choice-hint">Log in to see stay suggestions.</p>
        )}
      </div>
    </section>
  )
}
