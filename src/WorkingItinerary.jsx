import { useEffect, useMemo, useState } from 'react'
import { doc, getDoc, serverTimestamp, updateDoc } from 'firebase/firestore'
import PlaceDetailsModal from './PlaceDetailsModal'
import { DayMap } from './Itinerary'
import SiteFooter from './SiteFooter'
import SiteHeader from './SiteHeader'
import { useAuth } from './AuthContext'
import { db } from './firebase'
import WeatherBackdrop from './WeatherBackdrop'
import { defaultWeather, fetchItineraryWeather } from './weather'
import { nightStaysFor } from './savedPlan'
import { mapsDirectionsUrl, mapsRestaurantSearchUrl, normalizeWorkingItinerary, readWorkingItinerary, restoreSavedItinerary, writePlannerReturn, writeWorkingItinerary } from './itineraryStorage'
import { weatherIcons } from './weather'
import './WorkingItinerary.css'

const dietPreferenceLabels = {
  ANY: 'no preference',
  VEGETARIAN: 'vegetarian',
  PURE_VEGETARIAN: 'pure vegetarian',
  VEGAN: 'vegan',
}

function readPageState(destination) {
  try {
    const stored = readWorkingItinerary(destination.id)
    return { itinerary: normalizeWorkingItinerary(stored, destination), error: '', loading: false }
  } catch (error) {
    console.error('Could not load working itinerary', error)
    return { itinerary: null, error: 'Could not load this itinerary from this device. Please return to the planner and try again.', loading: false }
  }
}

function stayForDay(nights, dayIndex, isStart) {
  if (!nights.length) return null
  const index = isStart ? Math.max(dayIndex - 1, 0) : dayIndex
  return nights[Math.min(index, nights.length - 1)]
}

function dateAtOffset(date, offset) {
  const result = new Date(`${date}T00:00:00Z`)
  result.setUTCDate(result.getUTCDate() + offset)
  return result.toISOString().slice(0, 10)
}

function weatherRegionForDay(day, destinationId, placeById) {
  if (destinationId !== 'kerala') return destinationId
  return day.stops.map((stop) => placeById.get(stop.placeId)?.regionId).find(Boolean)
}

function StayStep({ stay, title, transport, step, origin }) {
  return (
    <li className={`working-timeline-item working-timeline-item--stay${stay ? '' : ' is-empty'}`}>
      <span className="working-step-number" aria-hidden="true">{String(step).padStart(2, '0')}</span>
      <div className="working-timeline-content working-stay-content">
        <span className="working-step-label">{title}</span>
        {stay ? (
          <>
            <strong>{stay.name}</strong>
            <a href={mapsDirectionsUrl(stay, transport, origin)} target="_blank" rel="noreferrer">Get directions</a>
          </>
        ) : (
          <>
            <strong>No stay is set for this trip</strong>
            <p>Add your accommodation in the planner to include directions to and from it.</p>
          </>
        )}
      </div>
    </li>
  )
}

export default function WorkingItinerary({ destination, savedTripId = null }) {
  const { user, loading: authLoading } = useAuth()
  const [pageState, setPageState] = useState(() => savedTripId
    ? { itinerary: null, error: '', loading: true }
    : readPageState(destination))
  const [detailPlace, setDetailPlace] = useState(null)
  const [actionError, setActionError] = useState('')
  const [actionMessage, setActionMessage] = useState('')
  const [weather, setWeather] = useState(defaultWeather)
  const [weatherError, setWeatherError] = useState('')
  const itinerary = pageState.itinerary
  const placeById = useMemo(() => new Map(destination.places.map((place) => [place.id, place])), [destination.places])
  const dayPlaces = useMemo(
    () => itinerary?.schedule.map((day) => day.stops.map((stop) => placeById.get(stop.placeId))) || [],
    [itinerary?.schedule, placeById],
  )
  const nights = useMemo(() => nightStaysFor(itinerary?.stayState, itinerary?.days || 0), [itinerary])
  const weatherByDate = useMemo(
    () => new Map((weather.daily || []).map((day) => [`${day.regionId}:${day.date}`, day])),
    [weather.daily],
  )
  const missingDayForecast = itinerary?.schedule.some((day, dayIndex) => {
    const regionId = weatherRegionForDay(day, destination.id, placeById)
    return !regionId || !weatherByDate.has(`${regionId}:${dateAtOffset(itinerary.startDate, dayIndex)}`)
  }) || false
  const completed = new Set(itinerary?.completedPlaceIds || [])
  const completedCount = itinerary?.schedule.flatMap((day) => day.stops).filter((stop) => completed.has(stop.placeId)).length || 0
  const totalStops = itinerary?.placeIds.length || 0

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  }, [destination.id])

  useEffect(() => {
    if (!savedTripId || authLoading) return undefined
    if (!user || !db) {
      setPageState({ itinerary: null, error: 'Sign in to open this saved itinerary from your account.', loading: false })
      return undefined
    }

    let active = true
    setPageState({ itinerary: null, error: '', loading: true })
    getDoc(doc(db, 'users', user.uid, 'trips', savedTripId))
      .then((snapshot) => {
        if (!snapshot.exists()) throw new Error('Saved itinerary not found.')
        const itinerary = restoreSavedItinerary(snapshot.data(), savedTripId, destination)
        if (!itinerary) throw new Error('Saved itinerary data is invalid.')
        if (active) setPageState({ itinerary, error: '', loading: false })
      })
      .catch((error) => {
        console.error('Could not load saved itinerary from account', error)
        if (active) setPageState({
          itinerary: null,
          error: 'Could not load this itinerary from your account. Check your connection and try again.',
          loading: false,
        })
      })
    return () => { active = false }
  }, [savedTripId, user, authLoading, destination])

  useEffect(() => {
    if (!itinerary) {
      setWeather(defaultWeather)
      setWeatherError('')
      return undefined
    }

    const regionIds = destination.id === 'kerala'
      ? [...new Set(itinerary.schedule
        .map((day) => weatherRegionForDay(day, destination.id, placeById))
        .filter(Boolean))]
      : []

    const controller = new AbortController()
    fetchItineraryWeather({
      destinationId: destination.id,
      regionIds,
      startDate: itinerary.startDate,
      days: itinerary.days,
    }, controller.signal)
      .then((result) => {
        setWeather(result)
        setWeatherError('')
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setWeather({ ...defaultWeather, source: 'error' })
          setWeatherError(error.message)
        }
      })

    return () => controller.abort()
  }, [destination.id, itinerary?.startDate, itinerary?.days, placeById])

  async function markVisited(placeId) {
    if (!itinerary) return
    const completedPlaceIds = completed.has(placeId)
      ? itinerary.completedPlaceIds.filter((id) => id !== placeId)
      : [...itinerary.completedPlaceIds, placeId]
    const updated = normalizeWorkingItinerary({ ...itinerary, completedPlaceIds }, destination)
    if (!updated) {
      setActionError('Could not update this visit. Please reload the itinerary.')
      return
    }
    try {
      if (savedTripId) {
        if (!user || !db) throw new Error('Sign in to update this saved itinerary.')
        await updateDoc(doc(db, 'users', user.uid, 'trips', savedTripId), {
          workingItinerary: updated,
          updatedAt: serverTimestamp(),
        })
      } else {
        writeWorkingItinerary(destination.id, updated)
      }
      setPageState({ itinerary: updated, error: '' })
      setActionError('')
      setActionMessage(completedPlaceIds.includes(placeId) ? 'Visit marked as complete.' : 'Visit completion undone.')
    } catch (error) {
      console.error('Could not save visit progress', error)
      setActionError(savedTripId
        ? 'Could not save your visit to your account. Please try again.'
        : 'Could not save your progress on this device. Check available browser storage and try again.')
    }
  }

  function modifyInPlanner() {
    if (!itinerary) return
    try {
      writePlannerReturn(destination.id, itinerary)
      window.location.hash = `#/plan/${destination.id}`
    } catch (error) {
      console.error('Could not prepare itinerary for editing', error)
      setActionError('Could not open this itinerary in the planner. Check available browser storage and try again.')
    }
  }

  return (
    <>
      <SiteHeader />
      <main className="working-itinerary-page" data-background-tone="dark">
        <div className="working-itinerary-shell">
          <div
            className="working-itinerary-cover"
            role="img"
            aria-label={destination.imageAlt}
            style={{ '--working-image': `url("${destination.heroImage || destination.image}")` }}
          >
            <span>FIELD NOTES · {destination.region.toUpperCase()}</span>
            <strong>{destination.name}</strong>
          </div>
          {pageState.loading ? (
            <section className="working-itinerary-empty">
              <p role="status">Loading your saved itinerary…</p>
            </section>
          ) : !itinerary ? (
            <section className="working-itinerary-empty">
              <a className="working-back-link" href={`#/plan/${destination.id}`}>← Back to {destination.name} planner</a>
              <p className="eyebrow">YOUR TRIP, ON THE GO</p>
              <h1>Working itinerary</h1>
              <p role={pageState.error ? 'alert' : undefined}>
                {pageState.error || 'No working itinerary is saved on this device yet. Open or create a trip in the destination planner first.'}
              </p>
              <a className="working-action-link" href={`#/plan/${destination.id}`}>Open the destination planner</a>
            </section>
          ) : (
            <>
              <a className="working-back-link" href={`#/plan/${destination.id}`} onClick={(event) => {
                event.preventDefault()
                modifyInPlanner()
              }}>← Back to planner</a>
              <header className="working-itinerary-heading">
                <p className="eyebrow">YOUR TRIP, ON THE GO</p>
                <h1>{destination.name}, <em>your way.</em></h1>
                <p>{itinerary.startDate} · {itinerary.days} {itinerary.days === 1 ? 'day' : 'days'} · {completedCount} of {totalStops} stops completed</p>
                {itinerary.aiExtra?.summary && <p className="working-trip-summary">{itinerary.aiExtra.summary}</p>}
                <button type="button" className="working-action-link" onClick={modifyInPlanner}>Modify itinerary in planner</button>
                <p className="working-page-note">
                  Directions open in Google Maps · {savedTripId ? 'Itinerary and visit progress save to your account.' : 'Visit progress saves on this device.'}
                </p>
                {weather.source === 'forecast' && (
                  <p className="working-weather-note">
                    Weather wallpaper by <a href="https://www.foreca.com/" target="_blank" rel="noreferrer">Foreca</a>
                    {missingDayForecast && ' · Forecasts are limited to 14 days ahead.'}
                  </p>
                )}
                {weather.source === 'unavailable' && (
                  <p className="working-weather-note">Foreca forecasts are available up to 14 days ahead.</p>
                )}
                {weather.source === 'regional' && (
                  <p className="working-weather-note">Weather can vary across Kerala; check a local forecast for each area.</p>
                )}
                {weather.source === 'error' && (
                  <p className="working-weather-note" role="alert">Weather wallpaper unavailable: {weatherError}</p>
                )}
              </header>

              <section className="working-restaurants" aria-labelledby="working-restaurants-heading">
                <div className="working-restaurants-intro">
                  <p className="eyebrow">FOOD NEAR YOU</p>
                  <h2 id="working-restaurants-heading">Find restaurants near me</h2>
                  <p>
                    Open Google Maps to search near you using your{' '}
                    <strong>{dietPreferenceLabels[itinerary.dietPreference] || dietPreferenceLabels.ANY}</strong> preference;
                    Google Maps may ask to use your location. Confirm menu options with the restaurant.
                  </p>
                  <a
                    className="working-action-link"
                    href={mapsRestaurantSearchUrl(itinerary.dietPreference)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Find restaurants near me
                  </a>
                </div>
              </section>

              {itinerary.schedule.map((day, dayIndex) => {
                const perNightStays = itinerary.stayState.perNight || (itinerary.days === 1 && !nights.length)
                const startStay = perNightStays ? (dayIndex > 0 ? nights[dayIndex - 1] : null) : stayForDay(nights, dayIndex, true)
                const endStay = perNightStays ? (dayIndex < itinerary.schedule.length - 1 ? nights[dayIndex] : null) : stayForDay(nights, dayIndex, false)
                const hasStartStep = (day.stops.length > 0 || day.arrivalPoint) && (!perNightStays || day.arrivalPoint || startStay)
                const dayRegionId = weatherRegionForDay(day, destination.id, placeById)
                const dayWeather = weatherByDate.get(`${dayRegionId}:${dateAtOffset(itinerary.startDate, dayIndex)}`)
                return (
                  <section
                    className={`working-day${dayWeather ? ' has-day-weather' : ''}`}
                    data-background-tone={dayWeather ? 'light' : 'dark'}
                    key={`${day.label}-${dayIndex}`}
                  >
                    {dayWeather && <WeatherBackdrop condition={dayWeather.condition} />}
                    <header className="working-day-heading">
                      <div>
                        <span>DAY {String(dayIndex + 1).padStart(2, '0')}</span>
                        <h2>{day.label}{day.theme ? ` · ${day.theme}` : ''}</h2>
                      </div>
                      {dayWeather && (
                        <span className="working-day-weather">
                          <span aria-hidden="true">{weatherIcons[dayWeather.condition]}</span>
                          {dayWeather.label} · {dayWeather.low}–{dayWeather.high}°C
                        </span>
                      )}
                    </header>
                    {day.travelNote && <p className="working-day-travel-note">{day.travelNote}</p>}
                    {itinerary.days > 1 && day.overnightArea && !day.endPoint && (!perNightStays || dayIndex < itinerary.schedule.length - 1) && <p className="working-day-overnight-note">{perNightStays ? 'Suggested overnight area: ' : 'Overnight around '}<strong>{day.overnightArea}</strong></p>}
                    {(day.arrivalPoint || day.endPoint || (perNightStays && (startStay || endStay))) && (
                      <DayMap
                        places={dayPlaces[dayIndex]}
                        start={day.arrivalPoint || startStay}
                        end={day.endPoint || endStay}
                        driving={itinerary.transport === 'DRIVE'}
                      />
                    )}
                    <ol className="working-timeline" aria-label={`${day.label} itinerary`}>
                      {hasStartStep && (
                        <StayStep stay={day.arrivalPoint || startStay} title={day.arrivalPoint ? 'ARRIVAL / STARTING POINT' : 'START FROM YOUR STAY'} transport={itinerary.transport} step={1} />
                      )}
                      {day.stops.map((stop, stopIndex) => {
                        const place = placeById.get(stop.placeId)
                        if (!place) return null
                        const isComplete = completed.has(place.id)
                        const directions = mapsDirectionsUrl(place, itinerary.transport, stopIndex === 0 ? day.arrivalPoint || (perNightStays ? startStay : null) : null)
                        return (
                          <li className={`working-timeline-item${isComplete ? ' is-complete' : ''}`} key={place.id}>
                            <span className="working-step-number" aria-hidden="true">{String(stopIndex + (hasStartStep ? 2 : 1)).padStart(2, '0')}</span>
                            <div className="working-timeline-content">
                              <div className="working-stop-meta">
                                <span>{stop.startTime || (stopIndex === 0 ? itinerary.startTime : 'Next stop')} · {place.duration}</span>
                              </div>
                              <h3>
                                <button type="button" className="working-place-name" onClick={() => setDetailPlace(place)}>{place.name}</button>
                              </h3>
                              <p>{place.description}</p>
                              {stop.tip && <p className="working-place-tip">{stop.tip}</p>}
                              <div className="working-stop-actions">
                                <a className="working-directions-button" href={directions} target="_blank" rel="noreferrer">Get directions</a>
                                <button
                                  type="button"
                                  className="working-complete-button"
                                  aria-label={isComplete ? `Undo visit completion for ${place.name}` : `Mark ${place.name} as visited`}
                                  aria-pressed={isComplete}
                                  onClick={() => markVisited(place.id)}
                                >
                                  {isComplete ? 'Visited ✓' : 'Mark visited'}
                                </button>
                              </div>
                            </div>
                          </li>
                        )
                      })}
                      {!day.stops.length && (
                        <li className="working-timeline-item working-timeline-item--empty">
                          <span className="working-step-number" aria-hidden="true">—</span>
                          <p className="working-empty-day">
                            {day.travelNote ? 'Travel-only day. Follow the notes above and confirm your transfer details.' : 'No stops are scheduled for this day.'}
                          </p>
                        </li>
                      )}
                      {(day.stops.length > 0 || day.endPoint || endStay) && (!perNightStays || day.endPoint || endStay) && (
                        <StayStep
                          stay={day.endPoint || endStay}
                          title={day.endPoint ? 'FINAL DESTINATION' : perNightStays ? 'OVERNIGHT STAY' : 'RETURN TO YOUR STAY'}
                          transport={itinerary.transport}
                          step={day.stops.length + (hasStartStep ? 2 : 1)}
                          origin={day.endPoint || perNightStays ? placeById.get(day.stops.at(-1)?.placeId) || day.arrivalPoint || startStay : null}
                        />
                      )}
                    </ol>
                  </section>
                )
              })}

              {actionMessage && <p className="working-action-message" role="status">{actionMessage}</p>}
              {actionError && <p className="working-action-error" role="alert">{actionError}</p>}
            </>
          )}
        </div>
      </main>
      <SiteFooter />
      {detailPlace && (
        <PlaceDetailsModal
          key={`${destination.id}:${detailPlace.id}`}
          destinationId={destination.id}
          place={detailPlace}
          onClose={() => setDetailPlace(null)}
        />
      )}
    </>
  )
}
