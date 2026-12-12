import { useEffect, useMemo, useState } from 'react'
import { Star, Arrow } from './Icons'
import { apiPost } from './api'
import { ownStay } from './savedPlan'
import './StayPlanner.css'

const tiers = [
  { value: '5-star', label: '5-star' },
  { value: '4-star', label: '4-star' },
  { value: '3-star', label: '3-star' },
  { value: 'hostel', label: 'Hostels' },
]

function money(amount, currency) {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount)
}

function range(low, high, currency) {
  return low === high ? money(low, currency) : `${money(low, currency)} – ${money(high, currency)}`
}

export function StayCard({ hotel, currency, chosen, onChoose }) {
  return (
    <li className="stay-card">
      <div>
        <strong>{hotel.name}</strong>
        <small>{hotel.area} · {hotel.tier === 'hostel' ? 'Hostel' : hotel.tier}</small>
        <p>{hotel.oneLine}</p>
        <p className="stay-card-meta">
          About {hotel.averageMinutes} min average drive to your places (farthest {hotel.farthestKm} km)
        </p>
        <p className="stay-card-meta">
          {hotel.nightly ? <>≈ {range(hotel.nightly.low, hotel.nightly.high, currency)} per {hotel.tier === 'hostel' ? 'bed' : 'room'} / night</> : 'Price unavailable'}
          {hotel.priceBasis === 'typical' && ' (typical rate for this stay type, not a quote)'}
          {hotel.priceSource && <> · <a href={hotel.priceSource} target="_blank" rel="noreferrer">price source</a></>}
        </p>
        <p className="stay-card-links">
          {hotel.website && <a href={hotel.website} target="_blank" rel="noreferrer">Official website <Arrow diagonal /></a>}
          <a href={hotel.mapsUrl} target="_blank" rel="noreferrer">View on map <Arrow diagonal /></a>
        </p>
      </div>
      <button type="button" onClick={() => onChoose(hotel)} disabled={chosen}>{chosen ? '✓ Selected' : 'Choose this stay'}</button>
    </li>
  )
}

export default function StayPlanner({ destination, days, startTime, travelers, budget, currency, transport, user, initialTier, initialStays, initialAssignments, onStaysChange }) {
  const nights = Math.max(days.length - 1, 1)
  const allPlaceIds = useMemo(() => [...new Set(days.flat())], [days])
  const signature = JSON.stringify([days, startTime, travelers, transport])

  const [mode, setMode] = useState('recommend')
  const [tier, setTier] = useState(initialTier || '4-star')
  const [focus, setFocus] = useState(null)
  const [recommendations, setRecommendations] = useState(null)
  const [ownQuery, setOwnQuery] = useState('')
  const [ownMatch, setOwnMatch] = useState(null)
  const [stays, setStays] = useState(initialStays || [])
  const [assignments, setAssignments] = useState(initialAssignments || [])
  const [estimate, setEstimate] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  useEffect(() => { setEstimate(null) }, [signature, stays, assignments])
  useEffect(() => { setRecommendations(null); setFocus(null) }, [destination.id])

  const nightStays = Array.from({ length: nights }, (_, index) => (assignments[index] < stays.length ? assignments[index] : 0))

  useEffect(() => { onStaysChange?.({ stays, assignments }) }, [stays, assignments, onStaysChange])

  async function run(label, action) {
    setBusy(label)
    setError('')
    try {
      await action()
    } catch (actionError) {
      setError(actionError.message)
    } finally {
      setBusy('')
    }
  }

  function findStays(placeIds = focus?.placeIds || allPlaceIds, focusLabel = focus?.label) {
    setMode('recommend')
    setFocus(focusLabel ? { placeIds, label: focusLabel } : null)
    return run('recommend', async () => {
      setRecommendations(await apiPost('/api/stays/recommend', { destinationId: destination.id, placeIds, tier }))
    })
  }

  function addStay(stay) {
    setStays((current) => (current.some((item) => item.key === stay.key) ? current : [...current, stay]))
  }

  const chooseHotel = (hotel) => addStay({ key: hotel.id, name: hotel.name, hotelId: hotel.id, tier: hotel.tier, area: hotel.area, lat: hotel.lat, lng: hotel.lng })

  function lookupOwn(event) {
    event.preventDefault()
    setOwnMatch(null)
    return run('lookup', async () => {
      setOwnMatch(await apiPost('/api/stays/lookup', { destinationId: destination.id, query: ownQuery }))
    })
  }

  function useOwn() {
    addStay(ownStay(ownMatch))
    setOwnMatch(null)
    setOwnQuery('')
  }

  function removeStay(key) {
    setStays((current) => current.filter((stay) => stay.key !== key))
    setAssignments([])
  }

  function runEstimate() {
    return run('estimate', async () => {
      setEstimate(await apiPost('/api/trip/estimate', {
        destinationId: destination.id,
        days,
        nightStays: nightStays.map((index) => (stays[index].hotelId ? { hotelId: stays[index].hotelId } : { custom: stays[index].custom })),
        startTime,
        travelers: Number(travelers),
        transport,
        currency,
      }))
    })
  }

  if (!user) {
    return (
      <section className="stay-planner" id="stay-planner">
        <p className="eyebrow"><span><Star /></span> STAY & COSTS</p>
        <p className="stay-note">Log in to get stay recommendations and a cost, distance and time estimate for this plan.</p>
      </section>
    )
  }

  const total = estimate && {
    low: (estimate.totals.fuel?.low || 0) + (estimate.totals.stayCost?.low || 0),
    high: (estimate.totals.fuel?.high || 0) + (estimate.totals.stayCost?.high || 0),
  }
  const converted = estimate?.conversion && estimate.conversion.currency !== estimate.currency ? estimate.conversion : null
  const budgetValue = Number(budget)
  const totalInUserCurrency = total && converted ? { low: total.low * converted.rate, high: total.high * converted.rate } : null
  const budgetCompare = total && budgetValue > 0 && (converted ? totalInUserCurrency : currency === estimate.currency ? total : null)

  return (
    <section className="stay-planner" id="stay-planner" aria-labelledby="stay-heading">
      <p className="eyebrow"><span><Star /></span> STAY & COSTS</p>
      <h3 id="stay-heading">Where will you stay?</h3>
      <p className="stay-note">Each day starts and ends at your stay. We’ll estimate distance, driving time, fuel and stay costs from real road routes.</p>

      <div className="stay-tabs" role="radiogroup" aria-label="Stay option">
        <button type="button" role="radio" aria-checked={mode === 'recommend'} className={mode === 'recommend' ? 'is-active' : ''} onClick={() => setMode('recommend')}>Recommend stays</button>
        <button type="button" role="radio" aria-checked={mode === 'own'} className={mode === 'own' ? 'is-active' : ''} onClick={() => setMode('own')}>I have a stay</button>
      </div>

      {mode === 'recommend' ? (
        <div className="stay-panel">
          <fieldset className="stay-tiers">
            <legend>Preferred stay type</legend>
            {tiers.map((option) => (
              <label key={option.value} className={tier === option.value ? 'is-active' : ''}>
                <input type="radio" name="stay-tier" value={option.value} checked={tier === option.value} onChange={() => { setTier(option.value); setRecommendations(null) }} />
                {option.label}
              </label>
            ))}
          </fieldset>
          <button type="button" className="stay-action" disabled={busy === 'recommend' || !allPlaceIds.length} onClick={() => findStays()}>
            {busy === 'recommend' ? 'Finding stays…' : `Show ${tier === 'hostel' ? 'hostels' : `${tier} stays`}${focus ? ` near ${focus.label}` : ''}`}
          </button>
          {recommendations && (recommendations.hotels.length ? (
            <ul className="stay-list">
              {recommendations.hotels.map((hotel) => (
                <StayCard key={hotel.id} hotel={hotel} currency={recommendations.currency} chosen={stays.some((stay) => stay.key === hotel.id)} onChoose={chooseHotel} />
              ))}
            </ul>
          ) : <p className="stay-note">We don’t have {tier} stays listed for {destination.name} yet.</p>)}
          {recommendations?.hotels.length > 0 && <p className="stay-note">Prices are approximate public rates and change by date—check the hotel’s site before booking. Ranked by driving time to your places.</p>}
        </div>
      ) : (
        <form className="stay-panel" onSubmit={lookupOwn}>
          <label className="stay-own">
            Hotel name or address in {destination.name}
            <input value={ownQuery} onChange={(event) => setOwnQuery(event.target.value)} minLength={3} maxLength={120} required placeholder="e.g. Hotel name, area" />
          </label>
          <button className="stay-action" type="submit" disabled={busy === 'lookup'}>{busy === 'lookup' ? 'Searching…' : 'Find on map'}</button>
          {ownMatch && (
            <div className="stay-match">
              <p>Found: {ownMatch.displayName}</p>
              <button type="button" onClick={useOwn}>Use this location</button>
            </div>
          )}
          <p className="stay-note">We’ll use this location for routes only. Your own stay’s price isn’t known, so it’s left out of the stay total.</p>
        </form>
      )}

      {error && <p className="stay-error" role="alert">{error}</p>}

      {stays.length > 0 && (
        <div className="stay-chosen">
          <h4>Your stays</h4>
          <ul>
            {stays.map((stay) => (
              <li key={stay.key}>
                <span>{stay.name}</span>
                <button type="button" onClick={() => removeStay(stay.key)} aria-label={`Remove ${stay.name}`}>Remove</button>
              </li>
            ))}
          </ul>
          {stays.length > 1 && (
            <div className="stay-nights">
              <p>Which stay for each night?</p>
              {nightStays.map((value, index) => (
                <label key={index}>
                  Night {index + 1}
                  <select value={value} onChange={(event) => setAssignments(nightStays.map((current, position) => (position === index ? Number(event.target.value) : current)))}>
                    {stays.map((stay, position) => <option key={stay.key} value={position}>{stay.name}</option>)}
                  </select>
                </label>
              ))}
            </div>
          )}
          <p className="stay-note">You can add more than one stay—choose or search again, then assign nights.</p>
          <button type="button" className="stay-estimate" disabled={busy === 'estimate'} onClick={runEstimate}>
            {busy === 'estimate' ? 'Calculating routes…' : 'Estimate my trip cost'}
          </button>
        </div>
      )}

      {estimate && (
        <div className="stay-estimate-result" aria-live="polite">
          <h4>Your trip estimate</h4>

          {estimate.advice.messages.length > 0 && (
            <div className="stay-advice" role="note">
              <strong>Stay suggestion</strong>
              {estimate.advice.messages.map((message) => <p key={message}>{message}</p>)}
              {estimate.advice.clusters.length > 1 && (
                <div className="stay-advice-actions">
                  {estimate.advice.clusters.map((cluster) => (
                    <button type="button" key={cluster.label} onClick={() => findStays(cluster.placeIds, cluster.label)}>Find stays near {cluster.label}</button>
                  ))}
                </div>
              )}
            </div>
          )}

          <dl className="stay-totals">
            <div><dt>Road distance</dt><dd>{estimate.totals.km} km</dd></div>
            <div><dt>Driving time</dt><dd>{estimate.totals.driveHours.low}–{estimate.totals.driveHours.high} h</dd></div>
            {estimate.totals.fuel ? (
              <div>
                <dt>Fuel ({estimate.totals.fuel.litres.low}–{estimate.totals.fuel.litres.high} L)</dt>
                <dd>{range(estimate.totals.fuel.low, estimate.totals.fuel.high, estimate.currency)}</dd>
              </div>
            ) : <div><dt>Fuel</dt><dd>Not applicable for public transit</dd></div>}
            {estimate.totals.stayCost && (
              <div>
                <dt>Stays ({estimate.totals.stays.filter((stay) => stay.priced).map((stay) => `${stay.nights} night${stay.nights > 1 ? 's' : ''} × ${stay.rooms} ${stay.rooms > 1 ? stay.unit : stay.unit.replace(/s$/, '')}`).join(', ')})</dt>
                <dd>{range(estimate.totals.stayCost.low, estimate.totals.stayCost.high, estimate.currency)}</dd>
              </div>
            )}
            <div className="stay-total-row"><dt>Estimated total</dt><dd>{range(total.low, total.high, estimate.currency)}</dd></div>
          </dl>
          {estimate.totals.stays.some((stay) => stay.typical) && <p className="stay-note">Some stay prices use a typical rate for that type of stay rather than the hotel’s own rate, so check current prices before booking.</p>}
          {estimate.totals.stays.some((stay) => !stay.priced) && <p className="stay-note">Your own stay isn’t priced, so the total excludes it.</p>}
          {totalInUserCurrency && <p className="stay-note">≈ {range(Math.round(totalInUserCurrency.low), Math.round(totalInUserCurrency.high), converted.currency)} at today’s exchange rate ({new Date(converted.asOf).toLocaleDateString()}).</p>}
          {budgetCompare && (
            <p className={`stay-budget${budgetCompare.high > budgetValue ? ' is-over' : ''}`}>
              {budgetCompare.high <= budgetValue
                ? `✓ Within your ${money(budgetValue, currency)} budget, leaving room for food, tickets and extras.`
                : budgetCompare.low > budgetValue
                  ? `Over your ${money(budgetValue, currency)} budget even at the low estimate.`
                  : `Could exceed your ${money(budgetValue, currency)} budget at the high estimate.`}
            </p>
          )}
          {estimate.fuel && (
            <p className="stay-note">
              Fuel: {estimate.fuel.label} at {money(estimate.fuel.pricePerLitre, estimate.fuel.currency)}/L ({estimate.fuel.live ? 'read from' : 'could not read live price from'}{' '}
              <a href={estimate.fuel.source} target="_blank" rel="noreferrer">public price page</a>{estimate.fuel.live ? '' : '; using a recent default'}), assuming {estimate.totals.fuel?.mileage.low}–{estimate.totals.fuel?.mileage.high} km/L.
            </p>
          )}

          <div className="stay-days">
            {estimate.days.map((day) => (
              <article key={day.dayIndex} className="stay-day">
                <header>
                  <strong>Day {day.dayIndex + 1}</strong>
                  <span>{day.km} km · {day.driveHours.low}–{day.driveHours.high} h driving · back by {day.finishTime}</span>
                </header>
                <ol>
                  {day.timeline.map((item, index) => (
                    <li key={`${item.type}-${index}`}>
                      <span className="stay-time">{item.type === 'start' ? item.time : item.arrive}</span>
                      <span>
                        <strong>{item.type === 'start' ? `Leave ${item.name}` : item.type === 'end' ? `Return to ${item.name}` : item.name}</strong>
                        {item.type !== 'start' && <small>{item.km} km · about {item.driveMinutes} min drive</small>}
                        {item.type === 'stop' && <small>Stay about {item.visit} · leave {item.depart}</small>}
                      </span>
                    </li>
                  ))}
                </ol>
              </article>
            ))}
          </div>
          <p className="stay-note">
            Estimates only: road distances come from OpenStreetMap routing; driving time adds 0–40% for traffic. Entry fees, meals, parking and tolls aren’t included, and some stops may close or have set show times—confirm locally.
            Nights are counted as trip days minus one (minimum one).
          </p>
        </div>
      )}
    </section>
  )
}
