import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Star, Arrow } from './Icons'
import { addDoc, collection, doc, getDocs, onSnapshot, serverTimestamp, updateDoc } from 'firebase/firestore'
import { useAuth } from './AuthContext'
import { appCheckHeaders, auth, db } from './firebase'
import { isValidSavedTrip } from './tripValidation'
import { MAX_SAVED_TRIPS, SAVED_TRIP_LIMIT_MESSAGE } from './savedTrips'
import { nightStaysFor, ownStay, restorePlan, sanitizeStayChoice, sanitizeStayState, serializePlan } from './savedPlan'
import SiteHeader from './SiteHeader'
import SiteFooter from './SiteFooter'
import WeatherBackdrop from './WeatherBackdrop'
import { defaultWeather, fetchWeather, weatherIcons } from './weather'
import Itinerary from './Itinerary'
import StayChoice from './StayChoice'
import StayPlanner from './StayPlanner'
import PlaceDetailsModal from './PlaceDetailsModal'
import GroupPlacesModal from './GroupPlacesModal'
import DestinationMap from './DestinationMap.jsx'
import PhotoCredit from './PhotoCredit'
import { scrollToSection } from './scrollToSection'
import {
  normalizeWorkingItinerary,
  readKeralaFavoritePlaceIds,
  readPlannerReturn,
  readWorkingItinerary,
  scheduleFromDraft,
  writeKeralaFavoritePlaceIds,
  writeWorkingItinerary,
} from './itineraryStorage'
import './Planner.css'

const dietOptions = [
  { value: 'ANY', label: 'No preference', detail: 'Anything is fine' },
  { value: 'VEGETARIAN', label: 'Vegetarian', detail: 'No meat or fish' },
  { value: 'PURE_VEGETARIAN', label: 'Pure vegetarian', detail: 'No meat, fish, or eggs' },
  { value: 'VEGAN', label: 'Vegan', detail: 'No animal products' },
]

function Sparkles() {
  return <span className="planner-sparkles" aria-hidden="true">✦　✧　　 ✦　　✧</span>
}

function PlaceImage({ place }) {
  const [failed, setFailed] = useState(false)

  return (
    <>
      <div className="place-image">
        {place.image && !failed ? (
          <img src={place.image} alt={place.imageAlt} loading="lazy" onError={() => setFailed(true)} />
        ) : (
          <span className="place-image-placeholder">{failed ? 'Photo could not load' : 'Photo coming soon'}</span>
        )}
        <span className="place-category">{place.category}</span>
      </div>
      {place.imageCredit && (
        <p className="place-image-credit"><PhotoCredit credit={place.imageCredit} /></p>
      )}
    </>
  )
}

function ExploreImage({ src, alt, priority = false }) {
  const [failed, setFailed] = useState(false)
  if (failed) return <span className="explore-card-placeholder">Photos coming soon</span>
  return <img src={src} alt={alt} loading={priority ? 'eager' : 'lazy'} fetchPriority={priority ? 'high' : 'auto'} decoding="async" onError={() => setFailed(true)} />
}

function KeralaAreaBrowserSummary({ areaName, selectedPlaces, onTogglePlace, onFinish, error }) {
  return (
    <>
      <div className="planner-sidebar-heading">
        <p className="eyebrow"><span><Star /></span> YOUR KERALA TRIP</p>
        <h2>Choose your <em>favorites.</em></h2>
        <p>Pick attractions from {areaName}. Your choices will be included in the complete Kerala itinerary.</p>
      </div>
      <div className="selected-summary">
        <div className="selected-summary-heading">
          <h3>{areaName} shortlist</h3>
          <span>{selectedPlaces.length} {selectedPlaces.length === 1 ? 'place' : 'places'}</span>
        </div>
        {selectedPlaces.length ? (
          <ul>
            {selectedPlaces.map((place) => (
              <li key={place.id}>
                <span>{place.name}</span>
                <button type="button" onClick={() => onTogglePlace(place.id)} aria-label={`Remove ${place.name}`}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty-shortlist">Add a place from the guide, or continue without favorites.</p>
        )}
      </div>
      {error && <p className="trip-error" role="alert">{error}</p>}
      <button type="button" className="button planner-primary kerala-area-finish" onClick={onFinish}>
        Use {selectedPlaces.length} {selectedPlaces.length === 1 ? 'favorite' : 'favorites'} in my Kerala plan
        <span aria-hidden="true"><Arrow diagonal /></span>
      </button>
    </>
  )
}

function dateLabel(date, dayOffset) {
  if (!date) return `Day ${dayOffset + 1}`
  const parsedDate = new Date(`${date}T12:00:00`)
  parsedDate.setDate(parsedDate.getDate() + dayOffset)
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(parsedDate)
}

function makeDraft(startDate, dayCount, places) {
  const placesPerDay = Math.ceil(places.length / dayCount)
  return Array.from({ length: dayCount }, (_, dayIndex) => ({
    label: dateLabel(startDate, dayIndex),
    places: places.slice(dayIndex * placesPerDay, (dayIndex + 1) * placesPerDay),
  }))
}

export default function DestinationPlanner({
  destination,
  keralaAreaId,
  keralaReturnHash = '#/kerala-trip',
  initialSavedTripId = null,
}) {
  const { user, loading: authLoading, error: authError } = useAuth()
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  }, [destination.id])
  const [selectedIds, setSelectedIds] = useState([])
  const [group, setGroup] = useState('All')
  const [startDate, setStartDate] = useState('')
  const [startTime, setStartTime] = useState('09:00')
  const [days, setDays] = useState('3')
  const [travelers, setTravelers] = useState('2')
  const [transport, setTransport] = useState('DRIVE')
  const [dietPreference, setDietPreference] = useState('ANY')
  const [draft, setDraft] = useState(null)
  const [detailPlace, setDetailPlace] = useState(null)
  const [isMobile, setIsMobile] = useState(window.innerWidth < 768)
  const [exploreGroup, setExploreGroup] = useState(null)
  const [weather, setWeather] = useState(defaultWeather)
  const [weatherError, setWeatherError] = useState('')
  const [stayChoice, setStayChoice] = useState({ mode: 'need', tier: '4-star', own: null })
  const [stayState, setStayState] = useState({ stays: [], assignments: [] })
  const [stayPlannerVersion, setStayPlannerVersion] = useState(0)
  const [savedTripsState, setSavedTripsState] = useState({ uid: null, items: [] })
  const [tripsLoading, setTripsLoading] = useState(false)
  const [tripError, setTripError] = useState('')
  const [tripMessage, setTripMessage] = useState('')
  const [aiExtra, setAiExtra] = useState(null)
  const [aiLoading, setAiLoading] = useState(false)
  const aiRequestInFlight = useRef(false)
  const [aiError, setAiError] = useState('')
  const [openedTripId, setOpenedTripId] = useState(null)
  const [pendingSavedTripId, setPendingSavedTripId] = useState(initialSavedTripId)
  const [justSaved, setJustSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const [workingEditActive, setWorkingEditActive] = useState(false)

  const groups = ['All', ...new Set(destination.places.map((place) => place.group))]
  const visiblePlaces = group === 'All'
    ? destination.places
    : destination.places.filter((place) => place.group === group)
  const selectedPlaces = useMemo(
    () => destination.places.filter((place) => selectedIds.includes(place.id)),
    [destination.places, selectedIds],
  )

  const weatherByDate = useMemo(
    () => new Map((weather.daily || []).map((day) => [`${destination.id}:${day.date}`, day])),
    [weather.daily, destination.id],
  )

  useEffect(() => {
    const dayCount = Number(days)
    if (keralaAreaId || !startDate || !Number.isInteger(dayCount) || dayCount < 1 || dayCount > 14) {
      setWeather(defaultWeather)
      setWeatherError('')
      return undefined
    }
    const controller = new AbortController()
    setWeather({ ...defaultWeather, source: 'loading' })
    setWeatherError('')
    const timer = setTimeout(() => {
      fetchWeather({ destinationId: destination.id, startDate, days: dayCount }, controller.signal)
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
    }, 400)
    return () => { clearTimeout(timer); controller.abort() }
  }, [destination.id, startDate, days, keralaAreaId])

  useEffect(() => {
    if (!keralaAreaId) return undefined
    try {
      const favoriteIds = readKeralaFavoritePlaceIds() || []
      setSelectedIds(destination.places.filter((place) => favoriteIds.includes(place.id)).map((place) => place.id))
    } catch (error) {
      console.error('Could not restore Kerala favorite places', error)
      setTripError('Could not restore your Kerala favorites from this device.')
    }
    return undefined
  }, [destination.places, keralaAreaId])

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const placeGroups = useMemo(() => {
    const map = new Map()
    destination.places.forEach((place) => {
      if (!map.has(place.group)) map.set(place.group, [])
      map.get(place.group).push(place)
    })
    return Array.from(map.entries())
  }, [destination.places])

  const accountTrips = savedTripsState.uid === user?.uid ? savedTripsState.items : []
  const savedTrips = accountTrips.filter((trip) => trip.destinationId === destination.id)
  const savedTripLimitReached = accountTrips.length >= MAX_SAVED_TRIPS
  const isUpdatingSavedTrip = savedTrips.some((trip) => trip.id === openedTripId)

  useEffect(() => {
    if (keralaAreaId || !user || !db) return undefined

    const trips = collection(db, 'users', user.uid, 'trips')
    return onSnapshot(trips, (snapshot) => {
      const items = snapshot.docs.map((trip) => ({ id: trip.id, ...trip.data() }))
      const timestamp = (item) => typeof item.createdAt?.toMillis === 'function' ? item.createdAt.toMillis() : 0
      items.sort((a, b) => timestamp(b) - timestamp(a))
      setSavedTripsState({ uid: user.uid, items })
      setTripsLoading(false)
      setTripError('')
    }, (error) => {
      setSavedTripsState({ uid: user.uid, items: [] })
      setTripsLoading(false)
      setTripError(`Could not load saved trips (${error.code}). Check Firestore setup and permissions.`)
    })
  }, [user, destination.id, keralaAreaId])

  useEffect(() => {
    if (!draft) setAiExtra(null)
  }, [draft])

  useEffect(() => {
    if (!tripMessage && !tripError) return undefined
    const timer = setTimeout(() => { setTripMessage(''); setTripError('') }, 5000)
    return () => clearTimeout(timer)
  }, [tripMessage, tripError])

  useEffect(() => {
    if (!justSaved) return undefined
    const timer = setTimeout(() => setJustSaved(false), 3000)
    return () => clearTimeout(timer)
  }, [justSaved])

  useEffect(() => {
    setOpenedTripId(null)
    setJustSaved(false)
    setSavedTripsState({ uid: user?.uid || null, items: [] })
    setTripError('')
    setTripMessage('')
    setTripsLoading(!keralaAreaId && Boolean(user))
  }, [user, destination.id, keralaAreaId])

  useEffect(() => {
    if (keralaAreaId) {
      setWorkingEditActive(false)
      setDraft(null)
      return undefined
    }
    let restored
    try {
      restored = normalizeWorkingItinerary(readPlannerReturn(destination.id), destination)
    } catch (error) {
      console.error('Could not restore planner state', error)
      setTripError('Could not restore this trip from this device. Please try opening it again.')
      return
    }
    if (!restored) {
      setWorkingEditActive(false)
      return
    }

    const placeById = new Map(destination.places.map((place) => [place.id, place]))
    const restoredDraft = restored.schedule.map((day) => ({
      label: day.label,
      theme: day.theme,
      places: day.stops.map((stop) => placeById.get(stop.placeId)),
      stopInfo: Object.fromEntries(day.stops.map((stop) => [stop.placeId, { startTime: stop.startTime, tip: stop.tip }])),
    }))
    setSelectedIds(restored.placeIds)
    setStartDate(restored.startDate)
    setStartTime(restored.startTime)
    setDays(String(restored.days))
    setTravelers(String(restored.travelers))
    setTransport(restored.transport)
    setDietPreference(restored.dietPreference)
    setStayChoice(restored.stayChoice)
    setStayState(restored.stayState)
    setDraft(restoredDraft)
    setAiExtra(restored.aiExtra)
    setOpenedTripId(restored.savedTripId)
    setWorkingEditActive(true)
    setTripMessage('Trip loaded for editing. Update your plan, then regenerate the working itinerary.')
  }, [destination, keralaAreaId])

  function togglePlace(placeId) {
    setSelectedIds((current) => (
      current.includes(placeId)
        ? current.filter((id) => id !== placeId)
        : [...current, placeId]
    ))
    setDraft(null)
  }

  function finishKeralaAreaSelection() {
    if (!keralaAreaId) return
    try {
      const existingIds = readKeralaFavoritePlaceIds() || []
      const areaPlaceIds = new Set(destination.places.map((place) => place.id))
      const nextIds = [...new Set([
        ...existingIds.filter((placeId) => !areaPlaceIds.has(placeId)),
        ...selectedIds,
      ])]
      writeKeralaFavoritePlaceIds(nextIds)
      window.location.hash = keralaReturnHash
    } catch (error) {
      console.error('Could not save Kerala favorite places', error)
      setTripError('Could not save your favorite places on this device. Check browser storage and try again.')
    }
  }

  function changeStayChoice(choice) {
    setStayChoice(choice)
    setStayState(choice.mode === 'have' && choice.own
      ? { stays: [ownStay(choice.own)], assignments: [] }
      : { stays: [], assignments: [] })
  }

  function modifyItinerary() {
    setDraft(null)
    setTimeout(() => document.getElementById('places')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }

  async function planWithAi() {
    if (!user || !selectedPlaces.length || aiRequestInFlight.current) return
    if (!startDate) { setAiError('Choose a trip start date first.'); return }
    aiRequestInFlight.current = true
    setAiLoading(true)
    setAiError('')
    try {
      const token = await auth.currentUser.getIdToken()
      const response = await fetch('/api/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(await appCheckHeaders()) },
        body: JSON.stringify({
          destinationId: destination.id,
          placeIds: selectedPlaces.map((place) => place.id),
          days: Number(days),
          travelers: Number(travelers),
          transport,
          dietPreference,
          startTime,
          ...(stayChoice.mode === 'have' && stayChoice.own && { stay: stayChoice.own }),
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'The planner is unavailable right now.')
      const byId = new Map(selectedPlaces.map((place) => [place.id, place]))
      setDraft(data.itinerary.days.map((day, index) => ({
        label: dateLabel(startDate, index),
        theme: day.theme,
        overnightArea: day.overnightArea,
        places: day.stops.map((stop) => byId.get(stop.placeId)),
        stopInfo: Object.fromEntries(day.stops.map((stop) => [stop.placeId, stop])),
      })))
      setStayState(stayChoice.mode === 'have' && stayChoice.own
        ? { stays: [ownStay(stayChoice.own)], assignments: [] }
        : { stays: [], assignments: [] })
      setStayPlannerVersion((version) => version + 1)
      setAiExtra({ summary: data.itinerary.summary, tips: data.itinerary.tips })
      setWorkingEditActive(false)
      setTimeout(() => document.getElementById('itinerary-draft')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
    } catch (error) {
      setAiError(error instanceof TypeError ? 'Could not reach the planner. Make sure the API server is running.' : error.message)
    } finally {
      aiRequestInFlight.current = false
      setAiLoading(false)
    }
  }

  async function saveTrip() {
    if (!user || !db || !draft) return
    setSaving(true)
    setTripMessage('')
    setTripError('')
    try {
      const plan = serializePlan(draft, aiExtra)
      const trips = collection(db, 'users', user.uid, 'trips')
      const tripData = {
        ...(plan && { plan }),
        stayChoice,
        stayState: JSON.parse(JSON.stringify(stayState)),
        destinationId: destination.id,
        placeIds: selectedPlaces.map((place) => place.id),
        startDate,
        startTime,
        days: Number(days),
        travelers: Number(travelers),
        transport,
        dietPreference,
        updatedAt: serverTimestamp(),
      }
      if (isUpdatingSavedTrip) {
        await updateDoc(doc(trips, openedTripId), tripData)
      } else {
        const existingTrips = await getDocs(trips)
        if (existingTrips.size >= MAX_SAVED_TRIPS) {
          setTripError(SAVED_TRIP_LIMIT_MESSAGE)
          return
        }
        const ref = await addDoc(trips, { ...tripData, createdAt: serverTimestamp() })
        setOpenedTripId(ref.id)
      }
      setJustSaved(true)
      setTripMessage('Trip saved to your account.')
    } catch (error) {
      setTripError(`Could not save your trip (${error.code || 'unknown error'}). Check Firestore setup and try again.`)
    } finally {
      setSaving(false)
    }
  }

  function loadTrip(trip) {
    if (!isValidSavedTrip(trip, destination, dietOptions)) {
      setTripError('This saved trip contains invalid or unavailable information and could not be opened.')
      return
    }
    const places = destination.places.filter((place) => trip.placeIds.includes(place.id))
    setSelectedIds(places.map((place) => place.id))
    setStartDate(trip.startDate)
    setStartTime(trip.startTime)
    setDays(String(trip.days))
    setTravelers(String(trip.travelers))
    setTransport(trip.transport)
    setDietPreference(trip.dietPreference)
    const restored = restorePlan(trip.plan, places, (index) => dateLabel(trip.startDate, index))
    const savedChoice = sanitizeStayChoice(trip.stayChoice)
    const savedStays = sanitizeStayState(trip.stayState)
    setStayChoice(savedChoice || { mode: 'need', tier: '4-star', own: null })
    const ownFallback = savedChoice?.mode === 'have' && savedChoice.own ? [ownStay(savedChoice.own)] : []
    const restoredStays = savedStays?.stays.length ? savedStays.stays : ownFallback
    setStayState({ stays: restoredStays, assignments: savedStays?.stays.length ? savedStays.assignments : [] })
    setStayPlannerVersion((version) => version + 1)
    setDraft(restored ? restored.draft : makeDraft(trip.startDate, trip.days, places))
    setAiExtra(restored ? restored.aiExtra : null)
    setTripError('')
    setOpenedTripId(trip.id)
    setWorkingEditActive(false)
    setTripMessage(`Opened your trip from ${trip.startDate}. Your itinerary is shown below.`)
    setTimeout(() => document.getElementById('itinerary-draft')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }

  useEffect(() => {
    if (!pendingSavedTripId || authLoading) return
    if (!user) {
      setTripError('Sign in to open this saved trip.')
      setPendingSavedTripId(null)
      return
    }
    if (tripsLoading || savedTripsState.uid !== user.uid) return
    if (tripError) {
      setPendingSavedTripId(null)
      return
    }

    const savedTrip = savedTrips.find((trip) => trip.id === pendingSavedTripId)
    setPendingSavedTripId(null)
    if (savedTrip) loadTrip(savedTrip)
    else setTripError('This saved trip could not be found in your account.')
  }, [authLoading, pendingSavedTripId, savedTrips, savedTripsState.uid, tripError, tripsLoading, user])

  const mostRecentSavedTrip = savedTrips.find((trip) => isValidSavedTrip(trip, destination, dietOptions))
  const canOpenWorkingItinerary = Boolean(draft || (!workingEditActive && mostRecentSavedTrip))

  function openWorkingItinerary(savedTrip = null) {
    let source
    if (!savedTrip && draft) {
      source = {
        draft,
        savedTripId: openedTripId,
        startDate,
        startTime,
        travelers: Number(travelers),
        transport,
        dietPreference,
        stayChoice,
        stayState,
        aiExtra,
      }
    } else if (savedTrip || (!workingEditActive && mostRecentSavedTrip)) {
      const trip = savedTrip || mostRecentSavedTrip
      const places = destination.places.filter((place) => trip.placeIds.includes(place.id))
      const restored = restorePlan(trip.plan, places, (index) => dateLabel(trip.startDate, index))
      const savedChoice = sanitizeStayChoice(trip.stayChoice)
      const savedStays = sanitizeStayState(trip.stayState)
      const ownFallback = savedChoice?.mode === 'have' && savedChoice.own ? [ownStay(savedChoice.own)] : []
      source = {
        draft: restored ? restored.draft : makeDraft(trip.startDate, trip.days, places),
        savedTripId: trip.id,
        startDate: trip.startDate,
        startTime: trip.startTime,
        travelers: trip.travelers,
        transport: trip.transport,
        dietPreference: trip.dietPreference,
        stayChoice: savedChoice,
        stayState: savedStays?.stays.length ? savedStays : { stays: ownFallback, assignments: [] },
        aiExtra: restored?.aiExtra || null,
      }
    } else {
      return
    }

    const schedule = scheduleFromDraft(source.draft)
    const placeIds = schedule.flatMap((day) => day.stops.map((stop) => stop.placeId))
    const tripKey = source.savedTripId
      ? `saved:${source.savedTripId}`
      : `draft:${destination.id}:${source.startDate}:${schedule.length}:${[...placeIds].sort().join(',')}`
    let previous
    try {
      previous = normalizeWorkingItinerary(readWorkingItinerary(destination.id), destination)
    } catch (error) {
      console.error('Could not read working itinerary progress', error)
      setTripError('Could not read this device’s saved trip progress. Please check browser storage and try again.')
      return
    }
    const itinerary = normalizeWorkingItinerary({
      version: 1,
      destinationId: destination.id,
      tripKey,
      savedTripId: source.savedTripId,
      startDate: source.startDate,
      startTime: source.startTime,
      days: schedule.length,
      travelers: source.travelers,
      transport: source.transport,
      dietPreference: source.dietPreference,
      placeIds,
      schedule,
      stayChoice: source.stayChoice,
      stayState: source.stayState,
      aiExtra: source.aiExtra,
      completedPlaceIds: previous?.tripKey === tripKey ? previous.completedPlaceIds : [],
    }, destination)
    if (!itinerary) {
      setTripError('This itinerary is missing valid dates or places and cannot be opened.')
      return
    }
    try {
      writeWorkingItinerary(destination.id, itinerary)
      window.location.hash = `#/itinerary/${destination.id}`
    } catch (error) {
      console.error('Could not save working itinerary', error)
      setTripError('Could not save this itinerary on your device. Check available browser storage and try again.')
    }
  }

  return (
    <>
      <SiteHeader
        isPlanner={!keralaAreaId}
        staysTarget={draft ? 'stay-planner' : 'stay-choice'}
        workingItineraryHref={!keralaAreaId && mostRecentSavedTrip ? `#/itinerary/${destination.id}` : undefined}
        onGetWorkingItinerary={!keralaAreaId ? () => openWorkingItinerary(mostRecentSavedTrip) : undefined}
      />
      <main className="destination-page" id="top" data-background-tone="light">
        <section className="destination-hero" data-background-tone="light">
          <div className="destination-hero-content">
            {keralaAreaId ? (
              <a className="destination-back" href={keralaReturnHash} onClick={(event) => {
                event.preventDefault()
                finishKeralaAreaSelection()
              }}>← Back to your full Kerala plan</a>
            ) : <a className="destination-back" href="/#destinations">← All destinations</a>}
            {!keralaAreaId && <p className="weather-chip">
              {weather.source === 'default' ? 'Pick your dates to see the weather'
                : weather.source === 'loading' ? 'Checking the forecast…'
                  : weather.source === 'unavailable' ? 'No forecast available for those dates'
                    : weather.source === 'error' ? 'Weather forecast unavailable'
                      : <>{weather.label}{weather.high != null && ` · ${weather.low}–${weather.high}°C`} <small>forecast for your dates</small></>}
            </p>}
            <p className="eyebrow"><span><Star /></span> DESTINATION GUIDE / {destination.region.toUpperCase()}</p>
            <h1>Find your way<br />around <em>{destination.name}.</em></h1>
            <p className="destination-overview">{destination.overview}</p>
            {destination.id === 'kochi' && <p><button type="button" className="place-detail-link" onClick={() => setDetailPlace({ id: 'fort-kochi', name: 'Fort Kochi' })}>About Fort Kochi</button></p>}
            <a className="button planner-primary" href="#places" onClick={(event) => scrollToSection(event, 'places')}>
              {keralaAreaId ? 'Choose attractions' : 'Explore the guide'} <span aria-hidden="true">↓</span>
            </a>
          </div>
          <DestinationMap destination={destination} areaId={keralaAreaId} onOpenPlace={setDetailPlace} />
        </section>

        <section className="planner-workspace" aria-label={`${destination.name} trip planner`}>
          {!keralaAreaId && <aside className="dietary-banner">
            <span className="dietary-banner-icon" aria-hidden="true"><Star /></span>
            <div className="dietary-banner-copy">
              <p className="eyebrow">FOOD THAT FITS YOUR WAY</p>
              <h2>Pure vegetarian or vegan?<br /><em>We’ve got you covered.</em></h2>
              <p>Choose your preference in trip details to guide the restaurant search from your working itinerary.</p>
            </div>
            <a href="#trip-planner" onClick={(event) => scrollToSection(event, 'trip-planner')}>Set my food preference <span aria-hidden="true">↓</span></a>
          </aside>}
          {draft ? (
            <Itinerary
              destination={destination}
              draft={draft}
              startTime={startTime}
              driving={transport === 'DRIVE'}
              aiExtra={aiExtra}
              nightStays={nightStaysFor(stayState, draft.length)}
              dietLabel={dietOptions.find((option) => option.value === dietPreference).label}
              weatherByDate={weatherByDate}
              tripStartDate={startDate}
              onEditPlaces={modifyItinerary}
              onOpenPlace={setDetailPlace}
            />
          ) : (
            <div className="places-panel" id="places">
              <div className="planner-section-heading">
                <p className="eyebrow"><span><Star /></span> THE SHORTLIST</p>
                <h2>Places to <em>make yours.</em></h2>
                <p>
                  {keralaAreaId
                    ? `Browse ${destination.name} and add the attractions you want in your Kerala trip.`
                    : 'Pick the stops you’d like to include. Visit durations are rough estimates; confirm opening hours and performance schedules before your trip.'}
                </p>
              </div>
              {isMobile ? (
                <div className="explore-cards">
                  {placeGroups.map(([groupName, groupPlaces]) => {
                    const cover = groupPlaces.find((place) => place.image) || groupPlaces[0]
                    return (
                    <div key={groupName}>
                      <button
                        type="button"
                        className="explore-card"
                        onClick={() => setExploreGroup({ title: `Explore ${groupName}`, places: groupPlaces })}
                      >
                        <div className="explore-card-image">
                          {cover?.image ? (
                            <ExploreImage src={cover.image} alt={cover.imageAlt} priority={groupName === 'Cafés'} />
                          ) : (
                            <span className="explore-card-placeholder">Photos coming soon</span>
                          )}
                        </div>
                        <div className="explore-card-content">
                          <h2>Explore {groupName}</h2>
                          <p>{groupPlaces.length} place{groupPlaces.length !== 1 ? 's' : ''}</p>
                          <span className="explore-card-arrow"><Arrow diagonal /></span>
                        </div>
                      </button>
                      {cover?.imageCredit && (
                        <p className="place-image-credit"><PhotoCredit credit={cover.imageCredit} /></p>
                      )}
                    </div>
                    )
                  })}
                </div>
              ) : (
                <>
                  <div className="place-filters" aria-label="Filter places by collection">
                    {groups.map((item) => (
                      <button
                        type="button"
                        className={group === item ? 'place-filter is-active' : 'place-filter'}
                        aria-pressed={group === item}
                        key={item}
                        onClick={() => setGroup(item)}
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                  <div className="place-grid">
                    {visiblePlaces.map((place) => {
                      const isSelected = selectedIds.includes(place.id)
                      return (
                        <article className={`place-card${isSelected ? ' is-selected' : ''}`} key={place.id} onClick={(event) => {
                          if (!event.target.closest('button, a')) setDetailPlace(place)
                        }}>
                          <PlaceImage place={place} />
                          <div className="place-card-content">
                            <div className="place-title-row">
                              <h3><button type="button" className="place-detail-link" onClick={() => setDetailPlace(place)}>{place.name}</button></h3>
                              <span className="place-duration">{place.duration}</span>
                            </div>
                            <p>{place.description}</p>
                            {place.locationPending && <p>Map location pending; this place cannot be added to a trip yet.</p>}
                            <button
                              type="button"
                              className={isSelected ? 'place-add is-added' : 'place-add'}
                              aria-pressed={isSelected}
                              disabled={place.locationPending}
                              onClick={() => togglePlace(place.id)}
                            >
                              {place.locationPending ? 'Location needed before planning' : keralaAreaId
                                ? isSelected ? 'Favorite selected' : 'Add to Kerala favorites'
                                : isSelected ? 'Added to your trip' : 'Add to my trip'}
                              {!place.locationPending && <span aria-hidden="true">{isSelected ? '✓' : '+'}</span>}
                            </button>
                          </div>
                        </article>
                      )
                    })}
                  </div>
                </>
              )}
            </div>

          )}

          <aside className={`planner-sidebar${keralaAreaId ? ' kerala-area-browser-sidebar' : ''}`} id="trip-planner" data-background-tone="light">
            <WeatherBackdrop condition={weather.condition} />
            <div className="planner-sidebar-content">
              {keralaAreaId ? (
                <KeralaAreaBrowserSummary
                  areaName={destination.name}
                  selectedPlaces={selectedPlaces}
                  onTogglePlace={togglePlace}
                  onFinish={finishKeralaAreaSelection}
                  error={tripError}
                />
              ) : (
                <>
              {(Number(days) !== 1 || stayChoice.own || stayState.stays.length > 0) && (
                <StayChoice destination={destination} user={user} value={stayChoice} onChange={changeStayChoice} placeIds={selectedIds} />
              )}
              <div className="planner-sidebar-heading"><br/>
              <p className="eyebrow"><span><Star /></span> YOUR TRIP, YOUR PACE</p>
              <h2>Shape your <em>plan.</em></h2>
              <p>Choose your dates and travel preferences to arrange your selected places into a simple draft.</p>
              </div>

              <div className="selected-summary">
              <div className="selected-summary-heading">
                <h3>Your shortlist</h3>
                <span>{selectedPlaces.length} {selectedPlaces.length === 1 ? 'place' : 'places'}</span>
              </div>
              {selectedPlaces.length ? (
                <ul>
                  {selectedPlaces.map((place) => (
                    <li key={place.id}>
                      <span>{place.name}</span>
                      <button type="button" onClick={() => togglePlace(place.id)} aria-label={`Remove ${place.name}`}>
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="empty-shortlist">Add a place from the guide to start your shortlist.</p>
              )}
              </div>

              <section className="saved-trips" id="saved-trips" aria-labelledby="saved-trips-heading">
              <h3 id="saved-trips-heading">Saved trips</h3>
              {authError ? <p>{authError}</p> : authLoading ? <p>Checking your account…</p> : !user ? (
                <p>Log in using the header to save and open trips across devices.</p>
              ) : tripsLoading ? <p>Loading saved trips…</p> : savedTrips.length ? (
                <ul>
                  {savedTrips.map((trip) => (
                    <li key={trip.id} className={trip.id === openedTripId ? 'is-open' : undefined}>
                      <span>{trip.startDate} · {trip.days} {trip.days === 1 ? 'day' : 'days'}</span>
                      <button type="button" onClick={() => loadTrip(trip)} aria-current={trip.id === openedTripId ? 'true' : undefined}>{trip.id === openedTripId ? '✓ Opened' : 'Open'}</button>
                    </li>
                  ))}
                </ul>
              ) : <p>No saved trips for {destination.name} yet.</p>}
              {user && !tripsLoading && !tripError && (
                <p className="saved-trip-count">{accountTrips.length} of {MAX_SAVED_TRIPS} saved trips used across your account.</p>
              )}
              {savedTripLimitReached && !isUpdatingSavedTrip && (
                <p className="trip-limit-note">
                  {SAVED_TRIP_LIMIT_MESSAGE} <a href="/#/my-trips">Manage saved trips</a>
                </p>
              )}
              {tripError && <p className="trip-error" role="alert">{tripError}</p>}
              {tripMessage && <p className="trip-message" role="status">{tripMessage}</p>}
              </section>

              <form className="trip-form" onSubmit={(event) => { event.preventDefault(); planWithAi() }}>
              <label>
                Trip start date
                <input type="date" required value={startDate} onChange={(event) => { setStartDate(event.target.value); setDraft(null) }} />
              </label>
              <div className="form-grid">
                <label>
                  Number of days
                  <input type="number" min="1" max="14" required value={days} onChange={(event) => { setDays(event.target.value); setDraft(null) }} />
                </label>
                <label>
                  Start time
                  <input type="time" required value={startTime} onChange={(event) => { setStartTime(event.target.value); setDraft(null) }} />
                </label>
              </div>
              {Number(days) === 1 && <p className="form-note">A one-day trip does not need an overnight stay.</p>}
              {weather.daily?.length > 0 && (
                <div className="weather-forecast" aria-live="polite">
                  <p className="weather-forecast-title">
                    Expect {weather.label.toLowerCase()} weather, around {weather.low}–{weather.high}°C
                  </p>
                  <p className="weather-forecast-note">
                    Forecast from <a href="https://www.foreca.com/" target="_blank" rel="noreferrer">Foreca</a>.
                    {weather.daily.length < Number(days) && ' Forecasts are available up to 14 days ahead, so only part of this trip is covered.'}
                  </p>
                  <ul>
                    {weather.daily.map((day) => (
                      <li key={day.date}>
                        <span>{new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(`${day.date}T12:00:00`))}</span>
                        <span aria-hidden="true">{weatherIcons[day.condition]}</span>
                        <span>{day.label}</span>
                        <strong>{day.low}–{day.high}°C</strong>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {weather.source === 'unavailable' && (
                <p className="weather-forecast-note" role="status">
                  Weather forecasts by Foreca are available up to 14 days ahead.
                </p>
              )}
              {weather.source === 'error' && <p className="weather-forecast-note" role="alert">{weatherError}</p>}
              <label>
                Travelers
              <input type="number" min="1" max="30" required value={travelers} onChange={(event) => { setTravelers(event.target.value); setDraft(null) }} />
              </label>
              <fieldset className="transport-options">
                <legend>Getting around</legend>
                <label>
                  <input type="radio" name="transport" value="DRIVE" checked={transport === 'DRIVE'} onChange={(event) => { setTransport(event.target.value); setDraft(null) }} />
                  Driving
                </label>
                <label>
                  <input type="radio" name="transport" value="TRANSIT" checked={transport === 'TRANSIT'} onChange={(event) => { setTransport(event.target.value); setDraft(null) }} />
                  Public transit
                </label>
              </fieldset>
              <fieldset className="diet-options">
                <legend>Food preference</legend>
                {dietOptions.map((option) => (
                  <label
                    className={`diet-option${dietPreference === option.value ? ' is-selected' : ''}`}
                    key={option.value}
                  >
                    <input
                      type="radio"
                      name="dietPreference"
                      value={option.value}
                      checked={dietPreference === option.value}
                      onChange={(event) => setDietPreference(event.target.value)}
                    />
                    <span><strong>{option.label}</strong><small>{option.detail}</small></span>
                  </label>
                ))}
              </fieldset>
              <p className="form-note">
                {draft
                  ? 'Changing this updates your working itinerary’s restaurant search. Re-plan to apply it to the generated advice.'
                  : 'Your preference guides the Google Maps restaurant search in your working itinerary.'}
              </p>
              <button className="button planner-primary planner-submit" type="submit" disabled={!user || !selectedPlaces.length || aiLoading}>
                {aiLoading ? 'Planning your trip…' : user ? 'Plan my trip' : 'Log in to plan your trip'} <span aria-hidden="true"><Arrow diagonal /></span>
              </button>
              {aiError && <p className="trip-error ai-error" role="alert">{aiError}</p>}
              </form>

              {draft && (
                <section className="draft-plan" aria-live="polite">
                <p className="eyebrow"><span><Star /></span> {aiExtra ? 'ITINERARY READY' : 'ITINERARY READY'}</p>
                <h3>{startDate ? `Starting ${startDate}` : 'Your itinerary'}</h3>
                <p className="draft-meta">
                  {draft.length} {draft.length === 1 ? 'day' : 'days'} · {travelers} {Number(travelers) === 1 ? 'traveler' : 'travelers'} · {transport === 'DRIVE' ? 'Driving' : 'Public transit'}
                </p>
                <p className="itinerary-note">Your day-by-day plan, photos and maps are on the left.</p>
                <button className={`save-trip${justSaved ? ' is-saved' : ''}`} type="button" disabled={!user || !db || saving || tripsLoading || (savedTripLimitReached && !isUpdatingSavedTrip)} onClick={saveTrip}>
                  {saving ? 'Saving…' : justSaved ? '✓ Trip saved' : !user ? 'Log in to save this trip' : savedTripLimitReached && !isUpdatingSavedTrip ? 'Trip limit reached' : 'Save trip to my account'}
                </button>
                <button className="back-to-places" type="button" onClick={modifyItinerary}>Modify itinerary</button>
                </section>
              )}
                </>
              )}
            </div>
          </aside>
        </section>

        {!keralaAreaId && draft && draft.length > 1 && (
          <StayPlanner
            key={`${destination.id}:${openedTripId || 'draft'}:${stayPlannerVersion}`}
            destination={destination}
            days={draft.map((day) => day.places.map((place) => place.id))}
            nightAreas={draft.map((day) => day.overnightArea)}
            startTime={startTime}
            travelers={travelers}
            currency={destination.localCurrency}
            transport={transport}
            user={user}
            initialTier={stayChoice.tier}
            initialStays={stayState.stays}
            initialAssignments={stayState.assignments}
            onStaysChange={setStayState}
          />
        )}

        {!keralaAreaId && <section className="working-itinerary-cta" aria-labelledby="working-itinerary-heading">
          <div>
            <p className="eyebrow"><span><Star /></span> READY WHEN YOU ARE</p>
            <h2 id="working-itinerary-heading">Done with planning?</h2>
            <p>Take your itinerary with you. Open each stop, get directions, and keep track of the places you’ve visited.</p>
            {!canOpenWorkingItinerary && (
              <p className="working-itinerary-hint">
                {tripsLoading ? 'Checking your saved trips…' : 'Create or open an itinerary first to use the on-the-go guide.'}
              </p>
            )}
          </div>
          <button type="button" className="button planner-primary" disabled={!canOpenWorkingItinerary} onClick={() => openWorkingItinerary()}>
            Show me the working itinerary <span aria-hidden="true"><Arrow diagonal /></span>
          </button>
        </section>}

        {!keralaAreaId && <section className="planner-integration-note">
          <Sparkles />
          <div>
            <p className="eyebrow">THE NEXT LAYER</p>
            <h2>Thoughtful planning,<br /><em>with the details to match.</em></h2>
            <p>Your itinerary is built from our curated place data. Live route estimates and exchange-rate conversions are not currently connected.</p>
          </div>
          <a className="destination-back" href="/#destinations">← Explore another destination</a>
        </section>}
      </main>
      <SiteFooter />
      {detailPlace && <PlaceDetailsModal
        key={`${destination.id}:${detailPlace.id}`}
        destinationId={keralaAreaId === 'kochi' ? 'kochi' : destination.id}
        place={detailPlace}
        onClose={() => setDetailPlace(null)}
      />}
      {exploreGroup && <GroupPlacesModal
        title={exploreGroup.title}
        places={exploreGroup.places}
        onClose={() => setExploreGroup(null)}
        onSelectPlace={setDetailPlace}
        selectedIds={selectedIds}
        onTogglePlace={togglePlace}
        addLabel={keralaAreaId ? 'Add to Kerala favorites' : undefined}
        selectedLabel={keralaAreaId ? 'Favorite selected' : undefined}
      />}
      {(tripMessage || tripError) && (
        <div className={`trip-toast${tripError ? ' trip-toast--error' : ''}`} role={tripError ? 'alert' : 'status'}>
          <span aria-hidden="true">{tripError ? '!' : '✓'}</span>
          {tripError || tripMessage}
        </div>
      )}
    </>
  )
}
