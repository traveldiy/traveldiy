import { useEffect, useMemo, useState } from 'react'
import PlaceDetailsModal from './PlaceDetailsModal'
import SiteFooter from './SiteFooter'
import SiteHeader from './SiteHeader'
import { apiPublicPost } from './api'
import { nightStaysFor } from './savedPlan'
import { mapsDirectionsUrl, normalizeWorkingItinerary, readWorkingItinerary, writePlannerReturn, writeWorkingItinerary } from './itineraryStorage'
import './WorkingItinerary.css'

const dietPreferenceLabels = {
  ANY: 'no preference',
  VEGETARIAN: 'vegetarian',
  PURE_VEGETARIAN: 'pure vegetarian',
  VEGAN: 'vegan',
}

const restaurantSearchTerms = {
  ANY: 'restaurants',
  VEGETARIAN: 'vegetarian restaurants',
  PURE_VEGETARIAN: 'pure vegetarian restaurants',
  VEGAN: 'vegan restaurants',
}

function readPageState(destination) {
  try {
    const stored = readWorkingItinerary(destination.id)
    return { itinerary: normalizeWorkingItinerary(stored, destination), error: '' }
  } catch (error) {
    console.error('Could not load working itinerary', error)
    return { itinerary: null, error: 'Could not load this itinerary from this device. Please return to the planner and try again.' }
  }
}

function stayForDay(nights, dayIndex, isStart) {
  if (!nights.length) return null
  const index = isStart ? Math.max(dayIndex - 1, 0) : dayIndex
  return nights[Math.min(index, nights.length - 1)]
}

function StayStep({ stay, title, transport }) {
  if (!stay) {
    return (
      <div className="working-stay-step working-stay-step--empty">
        <span>{title}</span>
        <strong>No stay is set for this trip</strong>
        <p>Add your accommodation in the planner to include directions to and from it.</p>
      </div>
    )
  }

  const directions = mapsDirectionsUrl(stay, transport)
  return (
    <div className="working-stay-step">
      <span>{title}</span>
      <strong>{stay.name}</strong>
      <a href={directions} target="_blank" rel="noreferrer">Get directions to stay</a>
    </div>
  )
}

export default function WorkingItinerary({ destination }) {
  const [pageState, setPageState] = useState(() => readPageState(destination))
  const [detailPlace, setDetailPlace] = useState(null)
  const [actionError, setActionError] = useState('')
  const [actionMessage, setActionMessage] = useState('')
  const [restaurantSearch, setRestaurantSearch] = useState({ status: 'idle', results: [], error: '', mapsUrl: '' })
  const itinerary = pageState.itinerary
  const placeById = useMemo(() => new Map(destination.places.map((place) => [place.id, place])), [destination.places])
  const nights = useMemo(() => nightStaysFor(itinerary?.stayState, itinerary?.days || 0), [itinerary])
  const completed = new Set(itinerary?.completedPlaceIds || [])
  const completedCount = itinerary?.schedule.flatMap((day) => day.stops).filter((stop) => completed.has(stop.placeId)).length || 0
  const totalStops = itinerary?.placeIds.length || 0

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  }, [destination.id])

  function markVisited(placeId) {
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
      writeWorkingItinerary(destination.id, updated)
      setPageState({ itinerary: updated, error: '' })
      setActionError('')
      setActionMessage(completedPlaceIds.includes(placeId) ? 'Visit marked as complete.' : 'Visit completion undone.')
    } catch (error) {
      console.error('Could not save visit progress', error)
      setActionError('Could not save your progress on this device. Check available browser storage and try again.')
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

  async function findRestaurantsNearMe() {
    if (!itinerary) return
    setRestaurantSearch({ status: 'locating', results: [], error: '', mapsUrl: '' })

    let mapsUrl = ''
    try {
      if (!navigator.geolocation) throw new Error('Location is not available in this browser.')
      const position = await new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: false,
          maximumAge: 60_000,
          timeout: 10_000,
        })
      })
      const { latitude, longitude } = position.coords
      const preference = itinerary.dietPreference
      const query = restaurantSearchTerms[preference] || restaurantSearchTerms.ANY
      mapsUrl = `https://www.google.com/maps/search/?${new URLSearchParams({
        api: '1',
        query: `${query} near ${latitude},${longitude}`,
      })}`
      setRestaurantSearch({ status: 'searching', results: [], error: '', mapsUrl })

      const data = await apiPublicPost('/api/restaurants/nearby', {
        latitude,
        longitude,
        dietPreference: preference,
      })
      if (!Array.isArray(data.restaurants)) throw new Error('The restaurant search returned an invalid response.')
      setRestaurantSearch({ status: 'success', results: data.restaurants, error: '', mapsUrl })
    } catch (error) {
      console.error('Could not find nearby restaurants', error)
      const locationMessages = {
        1: 'Your browser blocked location for this site. If you denied access earlier, change this site’s location permission to Ask or Allow in your browser settings, then try again. Browsers cannot show the prompt again while access is blocked.',
        2: 'Your location could not be determined. Try again when you have a clearer GPS signal.',
        3: 'The location request timed out. Please try again.',
      }
      setRestaurantSearch({
        status: 'error',
        results: [],
        error: locationMessages[error?.code] || error.message || 'Restaurant search failed. Please try again.',
        mapsUrl,
      })
    }
  }

  return (
    <>
      <SiteHeader />
      <main className="working-itinerary-page">
        <div className="working-itinerary-shell">
          {!itinerary ? (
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
                <p className="working-directions-note">Directions open in Google Maps, which uses your current location as the starting point.</p>
                <p className="working-progress-note">Visit progress is saved on this device.</p>
              </header>

              <section className="working-restaurants" aria-labelledby="working-restaurants-heading">
                <div className="working-restaurants-intro">
                  <p className="eyebrow">FOOD NEAR YOU</p>
                  <h2 id="working-restaurants-heading">Find restaurants near me</h2>
                  <p>
                    Tap below to request your location; allow access if your browser prompts. Your location is sent to Google Maps for this search only. Results use your{' '}
                    <strong>{dietPreferenceLabels[itinerary.dietPreference] || dietPreferenceLabels.ANY}</strong> preference as a search term;
                    confirm menu options with the restaurant.
                  </p>
                  <button
                    type="button"
                    className="working-action-link"
                    disabled={restaurantSearch.status === 'locating' || restaurantSearch.status === 'searching'}
                    onClick={findRestaurantsNearMe}
                  >
                    {restaurantSearch.status === 'locating'
                      ? 'Finding your location…'
                      : restaurantSearch.status === 'searching'
                        ? 'Searching nearby…'
                        : 'Find restaurants near me'}
                  </button>
                </div>

                {restaurantSearch.status === 'locating' && <p className="working-restaurants-status" role="status">Requesting your location…</p>}
                {restaurantSearch.status === 'searching' && <p className="working-restaurants-status" role="status">Looking for highly rated places nearby…</p>}
                {restaurantSearch.status === 'error' && (
                  <div className="working-restaurants-error">
                    <p role="alert">{restaurantSearch.error}</p>
                    {restaurantSearch.mapsUrl && (
                      <a href={restaurantSearch.mapsUrl} target="_blank" rel="noreferrer">Search this area in Google Maps</a>
                    )}
                  </div>
                )}
                {restaurantSearch.status === 'success' && (
                  restaurantSearch.results.length ? (
                    <ol className="working-restaurant-results">
                      {restaurantSearch.results.map((restaurant, index) => (
                        <li key={restaurant.id}>
                          <span className="working-restaurant-rank">{String(index + 1).padStart(2, '0')}</span>
                          <div>
                            <h3>{restaurant.name}</h3>
                            {restaurant.address && <p>{restaurant.address}</p>}
                            <p className="working-restaurant-rating">
                              <strong>★ {restaurant.rating.toFixed(1)}</strong>
                              <span>{restaurant.userRatingCount.toLocaleString()} Google Maps ratings</span>
                            </p>
                            <a href={restaurant.mapsUri} target="_blank" rel="noreferrer">View on Google Maps</a>
                          </div>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <div className="working-restaurants-status">
                      <p role="status">No rated restaurants matched nearby.</p>
                      {restaurantSearch.mapsUrl && (
                        <a href={restaurantSearch.mapsUrl} target="_blank" rel="noreferrer">Search this area in Google Maps</a>
                      )}
                    </div>
                  )
                )}
                {restaurantSearch.status === 'success' && (
                  <p className="working-restaurants-attribution">Restaurant names and ratings provided by Google Maps.</p>
                )}
              </section>

              {itinerary.schedule.map((day, dayIndex) => {
                const startStay = stayForDay(nights, dayIndex, true)
                const endStay = stayForDay(nights, dayIndex, false)
                return (
                  <section className="working-day" key={`${day.label}-${dayIndex}`}>
                    <header className="working-day-heading">
                      <div>
                        <span>DAY {String(dayIndex + 1).padStart(2, '0')}</span>
                        <h2>{day.label}{day.theme ? ` · ${day.theme}` : ''}</h2>
                      </div>
                    </header>
                    <StayStep stay={startStay} title="START FROM YOUR STAY" transport={itinerary.transport} />
                    {day.stops.length ? (
                      <ol className="working-stop-list">
                        {day.stops.map((stop, stopIndex) => {
                          const place = placeById.get(stop.placeId)
                          if (!place) return null
                          const isComplete = completed.has(place.id)
                          const directions = mapsDirectionsUrl(place, itinerary.transport)
                          return (
                            <li className={`working-stop${isComplete ? ' is-complete' : ''}`} key={place.id}>
                              <div className="working-stop-meta">
                                <span>STOP {String(stopIndex + 1).padStart(2, '0')}</span>
                                <span>{stop.startTime || (stopIndex === 0 ? itinerary.startTime : 'Next stop')} · {place.duration}</span>
                              </div>
                              <h3>
                                <button type="button" className="working-place-name" onClick={() => setDetailPlace(place)}>{place.name}</button>
                              </h3>
                              <p>{place.description}</p>
                              {stop.tip && <p className="working-place-tip">{stop.tip}</p>}
                              <div className="working-stop-actions">
                                <a className="working-directions-button" href={directions} target="_blank" rel="noreferrer">Get directions</a>
                                <button type="button" className="working-complete-button" aria-pressed={isComplete} onClick={() => markVisited(place.id)}>
                                  {isComplete ? `✓ Visit completed: ${place.name}` : `I have completed my visit to ${place.name}`}
                                </button>
                              </div>
                            </li>
                          )
                        })}
                      </ol>
                    ) : <p className="working-empty-day">No stops are scheduled for this day.</p>}
                    <StayStep stay={endStay} title="RETURN TO YOUR STAY" transport={itinerary.transport} />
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
