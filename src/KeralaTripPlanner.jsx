import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { collection, doc, getDocs, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore'
import { Arrow, Star } from './Icons'
import { useAuth } from './AuthContext'
import { appCheckHeaders, auth, db } from './firebase'
import Itinerary from './Itinerary'
import NightStayPicker from './NightStayPicker'
import PlaceDetailsModal from './PlaceDetailsModal'
import SiteFooter from './SiteFooter'
import SiteHeader from './SiteHeader'
import { keralaTripDestination } from './destinations'
import { MAX_SAVED_TRIPS, SAVED_TRIP_LIMIT_MESSAGE } from './savedTrips'
import { keralaRegions } from './keralaRegions'
import { hasChangedKeralaSelection, resolveKeralaRequiredRegionIds } from './keralaPlannerState'
import { defaultWeather, fetchItineraryWeather } from './weather'
import {
  normalizeWorkingItinerary,
  readKeralaFavoritePlaceIds,
  readKeralaPlannerDraft,
  readPlannerReturn,
  readWorkingItinerary,
  scheduleFromDraft,
  writeKeralaFavoritePlaceIds,
  writeKeralaPlannerDraft,
  writePlannerReturn,
} from './itineraryStorage'
import { keralaInterests, keralaPlanningAreas } from './keralaPlaces'
import { assignNightStay, nightStaysFor } from './savedPlan'
import './KeralaTripPlanner.css'

const dietOptions = [
  { value: 'ANY', label: 'No preference' },
  { value: 'VEGETARIAN', label: 'Vegetarian' },
  { value: 'PURE_VEGETARIAN', label: 'Pure vegetarian' },
  { value: 'VEGAN', label: 'Vegan' },
]

const paceOptions = [
  { value: 'relaxed', label: 'Relaxed', detail: 'More breathing room' },
  { value: 'balanced', label: 'Balanced', detail: 'A few stops each day' },
  { value: 'packed', label: 'Active', detail: 'Make the most of each day' },
]

const areaGuideDescriptions = {
  alappuzha: 'Backwater cruises, houseboats, and laid-back beaches.',
}

function todayAsInputDate() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

function dateLabel(date, dayOffset) {
  const parsedDate = new Date(`${date}T12:00:00`)
  parsedDate.setDate(parsedDate.getDate() + dayOffset)
  return new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' }).format(parsedDate)
}

function dateAtOffset(date, offset) {
  const result = new Date(`${date}T00:00:00Z`)
  result.setUTCDate(result.getUTCDate() + offset)
  return result.toISOString().slice(0, 10)
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsedDate = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === value
}

function sanitizePlannerDraft(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const days = Number(value.days)
  const travelers = Number(value.travelers)
  return {
    days: Number.isInteger(days) && days >= 1 && days <= 14 ? String(days) : undefined,
    startDate: validDate(value.startDate) ? value.startDate : undefined,
    startTime: typeof value.startTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value.startTime) ? value.startTime : undefined,
    travelers: Number.isInteger(travelers) && travelers >= 1 && travelers <= 30 ? String(travelers) : undefined,
    transport: ['DRIVE', 'TRANSIT'].includes(value.transport) ? value.transport : undefined,
    dietPreference: dietOptions.some((option) => option.value === value.dietPreference) ? value.dietPreference : undefined,
    selectedInterests: Array.isArray(value.selectedInterests)
      ? [...new Set(value.selectedInterests.filter((id) => keralaInterests.some((interest) => interest.id === id)))]
      : undefined,
    requiredRegionIds: Array.isArray(value.requiredRegionIds)
      ? [...new Set(value.requiredRegionIds.filter((id) => keralaPlanningAreas.some((area) => area.id === id)))]
      : undefined,
    pace: ['relaxed', 'balanced', 'packed'].includes(value.pace) ? value.pace : undefined,
    startArea: keralaPlanningAreas.some((area) => area.id === value.startArea) ? value.startArea : undefined,
    endArea: keralaPlanningAreas.some((area) => area.id === value.endArea) ? value.endArea : undefined,
  }
}

function restoreDraft() {
  try {
    const plannerState = sanitizePlannerDraft(readKeralaPlannerDraft())
    const favoritePlaceIds = readKeralaFavoritePlaceIds()
    const stored = readPlannerReturn('kerala') || readWorkingItinerary('kerala')
    const itinerary = normalizeWorkingItinerary(stored, keralaTripDestination)
    if (!itinerary) return {
      itinerary: null,
      draft: null,
      plannerState,
      favoritePlaceIds,
      draftNeedsRefresh: false,
      error: '',
    }

    const placeById = new Map(keralaTripDestination.places.map((place) => [place.id, place]))
    const draft = itinerary.schedule.map((day) => ({
      label: day.label,
      theme: day.theme,
      travelNote: day.travelNote,
      overnightArea: day.overnightArea,
      arrivalPoint: day.arrivalPoint,
      endPoint: day.endPoint,
      places: day.stops.map((stop) => placeById.get(stop.placeId)),
      stopInfo: Object.fromEntries(day.stops.map((stop) => [stop.placeId, { startTime: stop.startTime, tip: stop.tip }])),
    }))
    const previousFavorites = itinerary.tripPreferences?.mustVisitPlaceIds || []
    const draftNeedsRefresh = favoritePlaceIds !== null &&
      [...favoritePlaceIds].sort().join(',') !== [...previousFavorites].sort().join(',')
    return { itinerary, draft, plannerState, favoritePlaceIds, draftNeedsRefresh, error: '' }
  } catch (error) {
    console.error('Could not restore Kerala itinerary', error)
    return {
      itinerary: null,
      draft: null,
      plannerState: null,
      favoritePlaceIds: null,
      draftNeedsRefresh: false,
      error: 'Could not restore the saved Kerala itinerary from this device.',
    }
  }
}

export default function KeralaTripPlanner({ initialRegionIds = [], hasInitialRegionSelection = false }) {
  const { user, loading: authLoading, error: authError } = useAuth()
  const [restored] = useState(restoreDraft)
  const [days, setDays] = useState(restored.plannerState?.days || String(restored.itinerary?.days || 5))
  const [startDate, setStartDate] = useState(restored.plannerState?.startDate || restored.itinerary?.startDate || todayAsInputDate())
  const [startTime, setStartTime] = useState(restored.plannerState?.startTime || restored.itinerary?.startTime || '09:00')
  const [travelers, setTravelers] = useState(restored.plannerState?.travelers || String(restored.itinerary?.travelers || 2))
  const [transport, setTransport] = useState(restored.plannerState?.transport || restored.itinerary?.transport || 'DRIVE')
  const [dietPreference, setDietPreference] = useState(restored.plannerState?.dietPreference || restored.itinerary?.dietPreference || 'ANY')
  const [selectedInterests, setSelectedInterests] = useState(
    restored.plannerState?.selectedInterests
      ? restored.plannerState.selectedInterests
      : restored.itinerary?.tripPreferences?.interests?.length
      ? restored.itinerary.tripPreferences.interests
      : ['scenic', 'beaches'],
  )
  const [requiredRegionIds, setRequiredRegionIds] = useState(() => resolveKeralaRequiredRegionIds({
    hasInitialSelection: hasInitialRegionSelection,
    initialRegionIds,
    plannerState: restored.plannerState,
    itinerary: restored.itinerary,
  }))
  const [mustVisitPlaceIds, setMustVisitPlaceIds] = useState(() => {
    const placeIds = restored.favoritePlaceIds ?? restored.itinerary?.tripPreferences?.mustVisitPlaceIds ?? []
    return placeIds.filter((id) => {
      const place = keralaTripDestination.places.find((item) => item.id === id)
      return place && requiredRegionIds.includes(place.regionId)
    })
  })
  const [pace, setPace] = useState(restored.plannerState?.pace || restored.itinerary?.tripPreferences?.pace || 'balanced')
  const [startArea, setStartArea] = useState(restored.plannerState?.startArea || restored.itinerary?.tripPreferences?.startArea || 'kochi')
  const [endArea, setEndArea] = useState(restored.plannerState?.endArea || restored.itinerary?.tripPreferences?.endArea || 'trivandrum')
  const [endAreaIsAutomatic, setEndAreaIsAutomatic] = useState(!restored.plannerState?.endArea && !restored.itinerary?.tripPreferences?.endArea)
  const selectionChanged = hasChangedKeralaSelection(hasInitialRegionSelection, initialRegionIds, restored.itinerary)
  const [draft, setDraft] = useState(selectionChanged ? null : restored.draft)
  const [stayState, setStayState] = useState(restored.itinerary?.stayState || { perNight: true, stays: [], assignments: [] })
  const [aiExtra, setAiExtra] = useState(restored.itinerary?.aiExtra || null)
  const [isGenerating, setIsGenerating] = useState(false)
  const generationInFlight = useRef(false)
  const [isEditingItinerary, setIsEditingItinerary] = useState(false)
  const [editRequest, setEditRequest] = useState('')
  const [arrivalResults, setArrivalResults] = useState([])
  const [arrivalLocation, setArrivalLocation] = useState(null)
  const [arrivalQuery, setArrivalQuery] = useState('')
  const [locationPurpose, setLocationPurpose] = useState('arrival')
  const [editNotes, setEditNotes] = useState([])
  const [editError, setEditError] = useState('')
  const [saving, setSaving] = useState(false)
  const [generationError, setGenerationError] = useState('')
  const [saveError, setSaveError] = useState('')
  const [detailPlace, setDetailPlace] = useState(null)
  const [savedTripId, setSavedTripId] = useState(selectionChanged ? null : restored.itinerary?.savedTripId || null)
  const [hasSavedItinerary, setHasSavedItinerary] = useState(!selectionChanged && Boolean(restored.itinerary?.savedTripId))
  const [savedTripsState, setSavedTripsState] = useState({ uid: null, items: [] })
  const [savedTripsLoading, setSavedTripsLoading] = useState(false)
  const [savedTripsError, setSavedTripsError] = useState('')
  const [draftNeedsRefresh, setDraftNeedsRefresh] = useState(selectionChanged || restored.draftNeedsRefresh)
  const [weather, setWeather] = useState(defaultWeather)
  const [weatherError, setWeatherError] = useState('')
  const itineraryRegionIds = useMemo(
    () => [...new Set((draft || []).flatMap((day) => day.places
      .map((place) => place.regionId)
      .filter(Boolean)))],
    [draft],
  )
  const weatherByDate = useMemo(
    () => new Map((weather.daily || []).map((day) => [`${day.regionId}:${day.date}`, day])),
    [weather.daily],
  )
  const missingDayForecast = draft?.some((day, dayIndex) => {
    const regionId = day.places.map((place) => place.regionId).find(Boolean)
    return !regionId || !weatherByDate.has(`${regionId}:${dateAtOffset(startDate, dayIndex)}`)
  }) || false
  const accountTrips = savedTripsState.uid === user?.uid ? savedTripsState.items : []
  const savedTrips = accountTrips.filter((trip) => (
    trip.destinationId === 'kerala' && trip.workingItinerary && typeof trip.workingItinerary === 'object'
  ))
  const savedTripLimitReached = accountTrips.length >= MAX_SAVED_TRIPS
  const savedTripsReady = Boolean(user && savedTripsState.uid === user.uid && !savedTripsLoading && !savedTripsError)
  const saveActionLabel = saving
    ? 'Saving to your account…'
    : !user
      ? 'Log in to save this itinerary'
      : savedTripId
        ? hasSavedItinerary ? 'Open saved trip' : 'Save changes & open'
        : savedTripLimitReached ? 'Trip limit reached'
        : 'Save itinerary & open'

  useLayoutEffect(() => {
    const resetScroll = () => window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
    resetScroll()
    const frame = window.requestAnimationFrame(resetScroll)
    return () => window.cancelAnimationFrame(frame)
  }, [])

  useEffect(() => {
    if (!draft) {
      setWeather(defaultWeather)
      setWeatherError('')
      return undefined
    }

    const controller = new AbortController()
    setWeather({ ...defaultWeather, source: 'loading', daily: [] })
    fetchItineraryWeather({
      destinationId: 'kerala',
      regionIds: itineraryRegionIds,
      startDate,
      days: draft.length,
    }, controller.signal)
      .then((result) => {
        setWeather(result)
        setWeatherError('')
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setWeather({ ...defaultWeather, source: 'error', daily: [] })
          setWeatherError(error.message)
        }
      })

    return () => controller.abort()
  }, [draft, startDate, itineraryRegionIds])

  useEffect(() => {
    if (!user || !db) {
      setSavedTripsState({ uid: null, items: [] })
      setSavedTripsLoading(false)
      setSavedTripsError('')
      return undefined
    }

    setSavedTripsLoading(true)
    setSavedTripsError('')
    return onSnapshot(collection(db, 'users', user.uid, 'trips'), (snapshot) => {
      const items = snapshot.docs.map((savedTrip) => ({ id: savedTrip.id, ...savedTrip.data() }))
      items.sort((a, b) => {
        const timestamp = (item) => item.updatedAt?.toMillis?.() || item.createdAt?.toMillis?.() || 0
        return timestamp(b) - timestamp(a)
      })
      setSavedTripsState({ uid: user.uid, items })
      setSavedTripsLoading(false)
    }, (error) => {
      console.error('Could not load saved Kerala itineraries', error)
      setSavedTripsState({ uid: user.uid, items: [] })
      setSavedTripsLoading(false)
      setSavedTripsError(`Could not load saved itineraries (${error.code || 'unknown error'}).`)
    })
  }, [user])

  function toggleInterest(id) {
    setSelectedInterests((current) => (
      current.includes(id)
        ? current.filter((interest) => interest !== id)
        : [...current, id]
    ))
    setDraft(null)
  }

  function toggleRequiredRegion(id) {
    const removing = requiredRegionIds.includes(id)
    setRequiredRegionIds((current) => (
      current.includes(id)
        ? current.filter((regionId) => regionId !== id)
        : [...current, id]
    ))
    if (removing) {
      const areaPlaceIds = new Set(keralaTripDestination.places
        .filter((place) => place.regionId === id)
        .map((place) => place.id))
      const nextPlaceIds = mustVisitPlaceIds.filter((placeId) => !areaPlaceIds.has(placeId))
      setMustVisitPlaceIds(nextPlaceIds)
      try {
        writeKeralaFavoritePlaceIds(nextPlaceIds)
      } catch (error) {
        console.error('Could not update Kerala favorite places', error)
        setGenerationError('Could not update your favorite places on this device.')
      }
    }
    if (draft) setDraftNeedsRefresh(true)
    setDraft(null)
  }

  function removeFavoritePlace(id) {
    const nextPlaceIds = mustVisitPlaceIds.filter((placeId) => placeId !== id)
    setMustVisitPlaceIds(nextPlaceIds)
    setDraft(null)
    setDraftNeedsRefresh(false)
    try {
      writeKeralaFavoritePlaceIds(nextPlaceIds)
    } catch (error) {
      console.error('Could not update Kerala favorite places', error)
      setGenerationError('Could not update your favorite places on this device.')
    }
  }

  function currentWorkingItinerary() {
    if (!draft) return null
    const schedule = scheduleFromDraft(draft)
    const placeIds = schedule.flatMap((day) => day.stops.map((stop) => stop.placeId))
    return normalizeWorkingItinerary({
      version: 1,
      destinationId: 'kerala',
      tripKey: `kerala:${startDate}:${schedule.length}:${placeIds.join(',')}`,
      savedTripId,
      startDate,
      startTime,
      days: schedule.length,
      travelers: Number(travelers),
      transport,
      dietPreference,
      placeIds,
      schedule,
      tripPreferences: { interests: selectedInterests, requiredRegionIds, mustVisitPlaceIds, pace, startArea, endArea },
      stayChoice: { mode: 'need', tier: '4-star', own: null },
      stayState,
      aiExtra,
      completedPlaceIds: [],
    }, keralaTripDestination)
  }

  function changeNightStay(index, stay) {
    setStayState((current) => assignNightStay(current, draft.length, index, stay))
    setHasSavedItinerary(false)
  }

  function exploreArea(areaId) {
    setGenerationError('')
    try {
      writeKeralaPlannerDraft({
        days,
        startDate,
        startTime,
        travelers,
        transport,
        dietPreference,
        selectedInterests,
        requiredRegionIds,
        pace,
        startArea,
        endArea,
      })
      if (draft) {
        const itinerary = currentWorkingItinerary()
        if (!itinerary) throw new Error('The current itinerary could not be prepared for return.')
        writePlannerReturn('kerala', itinerary)
      }
      const query = new URLSearchParams({ areas: requiredRegionIds.join(',') })
      window.location.hash = `#/kerala-area/${areaId}?${query}`
    } catch (error) {
      console.error('Could not open Kerala area guide', error)
      setGenerationError('Could not save your trip settings before opening the destination guide.')
    }
  }

  async function createItinerary(event) {
    event.preventDefault()
    if (generationInFlight.current) return
    setGenerationError('')
    setSaveError('')

    const dayCount = Number(days)
    const travelerCount = Number(travelers)
    if (!Number.isInteger(dayCount) || dayCount < 1 || dayCount > 14) {
      setGenerationError('Choose a trip length between 1 and 14 days.')
      return
    }
    if (requiredRegionIds.length > dayCount) {
      setGenerationError(`This plan is not viable for ${dayCount} day${dayCount === 1 ? '' : 's'} because each must-visit area needs at least one day. Add days or choose fewer must-visit areas.`)
      return
    }
    if (mustVisitPlaceIds.length > dayCount * 4) {
      setGenerationError('Your chosen places need more daily stops than this trip allows. Add days or unselect some places.')
      return
    }
    if (selectedInterests.length === 0) {
      setGenerationError('Choose at least one interest to shape your itinerary.')
      return
    }

    generationInFlight.current = true
    setIsGenerating(true)
    try {
      const token = await auth?.currentUser?.getIdToken()
      if (!token) throw new Error('Log in with a verified account to create a personalized itinerary.')
      let response
      try {
        response = await fetch('/api/kerala-plan', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            ...(await appCheckHeaders()),
          },
          body: JSON.stringify({
            days: dayCount,
            startDate,
            startTime,
            travelers: travelerCount,
            transport,
            dietPreference,
            interests: selectedInterests,
            requiredRegionIds,
            mustVisitPlaceIds,
            pace,
            startArea,
            endArea,
          }),
        })
      } catch (error) {
        console.error('Kerala planner request could not reach the API', error)
        throw new Error('Could not reach the Kerala planner. Check your connection and try again.')
      }
      const data = await response.json().catch(() => null)
      if (!response.ok) {
        if (response.status === 504) throw new Error('The Kerala planner took too long to respond. Please try again.')
        if (response.status === 503) throw new Error(data?.error || 'The Kerala planner is temporarily unavailable. Please try again shortly.')
        throw new Error(data?.error || `The Kerala planner request failed (${response.status}). Please try again.`)
      }
      if (!data?.itinerary || !Array.isArray(data.itinerary.days) ||
        data.itinerary.days.some((day) => !day || !Array.isArray(day.stops))) {
        throw new Error('The Kerala planner returned an invalid response. Please try again.')
      }

      const placeById = new Map(keralaTripDestination.places.map((place) => [place.id, place]))
      const nextDraft = data.itinerary.days.map((day, index) => {
        const places = day.stops.map((stop) => placeById.get(stop.placeId))
        if (places.some((place) => !place)) throw new Error('The itinerary included an unavailable place. Please generate it again.')
        return {
          label: dateLabel(startDate, index),
          theme: day.theme,
          travelNote: day.travelNote,
          overnightArea: day.overnightArea,
          places,
          stopInfo: Object.fromEntries(day.stops.map((stop) => [stop.placeId, stop])),
        }
      })
      setDraft(nextDraft)
      setAiExtra({ summary: data.itinerary.summary, tips: data.itinerary.tips })
      setHasSavedItinerary(false)
      setDraftNeedsRefresh(false)
      setTimeout(() => document.getElementById('kerala-itinerary')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
    } catch (error) {
      setGenerationError(error instanceof Error ? error.message : 'The Kerala itinerary could not be created. Please try again.')
    } finally {
      generationInFlight.current = false
      setIsGenerating(false)
    }
  }

  async function editItinerary(event) {
    event.preventDefault()
    setEditError('')
    setEditNotes([])
    const request = editRequest.trim()
    if (!request) {
      setEditError('Describe the change you would like to make.')
      return
    }
    if (arrivalResults.length && !arrivalLocation) {
      setEditError('Select the correct location before updating your itinerary.')
      return
    }
    if (draftNeedsRefresh) {
      setEditError('Your favorite places changed. Rebuild the itinerary before editing it.')
      return
    }
    const itinerary = currentWorkingItinerary()
    if (!itinerary) {
      setEditError('This itinerary could not be validated. Please rebuild it before editing.')
      return
    }

    setIsEditingItinerary(true)
    try {
      const token = await auth?.currentUser?.getIdToken()
      if (!token) throw new Error('Log in with a verified account to edit your itinerary.')
      const editContext = {
        version: itinerary.version,
        destinationId: itinerary.destinationId,
        startDate: itinerary.startDate,
        startTime: itinerary.startTime,
        days: itinerary.days,
        travelers: itinerary.travelers,
        transport: itinerary.transport,
        dietPreference: itinerary.dietPreference,
        tripPreferences: itinerary.tripPreferences,
        schedule: itinerary.schedule.map((day) => ({
          label: day.label,
          theme: day.theme,
          travelNote: day.travelNote,
          overnightArea: day.overnightArea,
          arrivalPoint: day.arrivalPoint,
          endPoint: day.endPoint,
          stops: day.stops.map(({ placeId, startTime, tip }) => ({ placeId, startTime, tip })),
        })),
      }
      const response = await fetch('/api/kerala-itinerary-edit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          ...(await appCheckHeaders()),
        },
        body: JSON.stringify({ itinerary: editContext, request, ...(arrivalLocation ? { location: arrivalLocation } : {}) }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'Could not update this itinerary right now.')
      if (data.needsLocation) {
        setArrivalQuery(data.needsLocation.query)
        setLocationPurpose(data.needsLocation.purpose)
        setArrivalResults(data.needsLocation.results)
        setArrivalLocation(null)
        return
      }

      const placeById = new Map(keralaTripDestination.places.map((place) => [place.id, place]))
      const nextDraft = data.itinerary.days.map((day, index) => {
        const places = day.stops.map((stop) => placeById.get(stop.placeId))
        if (places.some((place) => !place)) throw new Error('The updated itinerary included an unavailable place.')
        return {
          label: dateLabel(startDate, index),
          theme: day.theme,
          travelNote: day.travelNote,
          overnightArea: day.overnightArea,
          arrivalPoint: day.arrivalPoint,
          endPoint: day.endPoint,
          places,
          stopInfo: Object.fromEntries(day.stops.map((stop) => [stop.placeId, stop])),
        }
      })
      setDraft(nextDraft)
      setAiExtra({ summary: data.itinerary.summary, tips: data.itinerary.tips })
      setHasSavedItinerary(false)
      setSaveError('')
      setEditRequest('')
      setArrivalLocation(null)
      setArrivalResults([])
      setArrivalQuery('')
      setEditNotes(Array.isArray(data.notes) && data.notes.length ? data.notes : ['Your itinerary was updated.'])
    } catch (error) {
      setEditError(error instanceof TypeError
        ? 'Could not reach the editing service. Check your connection and try again.'
        : error.message)
    } finally {
      setIsEditingItinerary(false)
    }
  }

  async function saveAndOpenItinerary() {
    if (!draft || !user || !db || saving) return
    setSaveError('')
    if (!savedTripId && savedTripLimitReached) {
      setSaveError(SAVED_TRIP_LIMIT_MESSAGE)
      return
    }
    if (!savedTripId && !savedTripsReady) {
      setSaveError('Could not verify your saved trip limit. Please wait for your saved trips to load and try again.')
      return
    }
    if (draftNeedsRefresh) {
      setSaveError('Your favorites changed. Rebuild the itinerary to include them before saving.')
      return
    }
    const itinerary = currentWorkingItinerary()

    if (!itinerary) {
      setSaveError('This itinerary could not be saved because its dates or stops are invalid. Please generate it again.')
      return
    }

    setSaving(true)
    try {
      const trips = collection(db, 'users', user.uid, 'trips')
      if (!savedTripId && (await getDocs(trips)).size >= MAX_SAVED_TRIPS) {
        setSaveError(SAVED_TRIP_LIMIT_MESSAGE)
        return
      }
      const tripRef = savedTripId ? doc(trips, savedTripId) : doc(trips)
      const savedItinerary = normalizeWorkingItinerary({
        ...itinerary,
        savedTripId: tripRef.id,
      }, keralaTripDestination)
      if (!savedItinerary) throw new Error('The itinerary could not be validated for account storage.')

      const tripData = {
        destinationId: 'kerala',
        placeIds: savedItinerary.placeIds,
        startDate: savedItinerary.startDate,
        startTime: savedItinerary.startTime,
        days: savedItinerary.days,
        travelers: savedItinerary.travelers,
        transport: savedItinerary.transport,
        dietPreference: savedItinerary.dietPreference,
        tripPreferences: savedItinerary.tripPreferences,
        workingItinerary: savedItinerary,
        updatedAt: serverTimestamp(),
      }
      if (savedTripId) {
        await updateDoc(tripRef, tripData)
      } else {
        await setDoc(tripRef, { ...tripData, createdAt: serverTimestamp() })
      }

      setSavedTripId(tripRef.id)
      setHasSavedItinerary(true)
      window.location.hash = `#/itinerary/kerala?tripId=${encodeURIComponent(tripRef.id)}`
    } catch (error) {
      console.error('Could not save Kerala itinerary to account', error)
      setSaveError(`Could not save this itinerary to your account (${error.code || 'unknown error'}). Please try again.`)
    } finally {
      setSaving(false)
    }
  }

  const selectedAreas = keralaPlanningAreas.filter((area) => requiredRegionIds.includes(area.id))
  const favoritePlaces = keralaTripDestination.places.filter((place) => mustVisitPlaceIds.includes(place.id))
  const dayCount = Number(days)
  const maxMustVisitPlaces = Number.isInteger(dayCount) && dayCount > 0 ? dayCount * 4 : 0
  const tooManyMustVisitPlaces = mustVisitPlaceIds.length > maxMustVisitPlaces
  const dietLabel = dietOptions.find((option) => option.value === dietPreference)?.label || 'No preference'

  return (
    <>
      <SiteHeader
      />
      <main className="kerala-trip-page">
        <div className="kerala-trip-content">
          <a className="kerala-trip-back" href={`#/kerala?areas=${encodeURIComponent(requiredRegionIds.join(','))}`}>
            ← Explore the Kerala map
          </a>
          <header className="kerala-trip-heading">
            <p className="kerala-trip-eyebrow"><Star /> YOUR WHOLE KERALA TRIP</p>
            <h1>Every day, <em>beautifully planned.</em></h1>
            <p>Tell us how long you have and what you love. We’ll shape one connected, day-by-day itinerary across Kerala.</p>
          </header>

          {restored.error && <p className="kerala-trip-error" role="alert">{restored.error}</p>}
          {authError ? (
            <p className="kerala-trip-error" role="alert">{authError}</p>
          ) : !user && !authLoading && (
            <p className="kerala-trip-login-note" role="status">
              Log in with a verified account to generate a personalized itinerary and save it to your account.
            </p>
          )}

          {user && (
            <section className="kerala-trip-saved-trips" aria-labelledby="kerala-saved-trips-heading">
              <h2 id="kerala-saved-trips-heading">Saved itineraries</h2>
              {savedTripsLoading ? <p role="status">Loading your saved itineraries…</p> : savedTripsError ? (
                <p className="kerala-trip-error" role="alert">{savedTripsError}</p>
              ) : savedTrips.length ? (
                <ul>
                  {savedTrips.map((trip) => (
                    <li key={trip.id}>
                      <span>{trip.startDate} · {trip.days} {trip.days === 1 ? 'day' : 'days'}</span>
                      <button
                        type="button"
                        onClick={() => { window.location.hash = `#/itinerary/kerala?tripId=${encodeURIComponent(trip.id)}` }}
                      >
                        Open
                      </button>
                    </li>
                  ))}
                </ul>
              ) : <p>No saved Kerala itineraries yet.</p>}
            </section>
          )}

          <form className="kerala-trip-form" id="kerala-trip-form" onSubmit={createItinerary}>
            <section className="kerala-trip-form-section">
              <div className="kerala-trip-section-heading">
                <span>01</span>
                <div>
                  <h2>When are you going?</h2>
                  <p>Choose your dates and how much time you have.</p>
                </div>
              </div>
              <div className="kerala-trip-fields">
                <label>
                  Trip start date
                  <input type="date" required value={startDate} onChange={(event) => { setStartDate(event.target.value); setDraft(null) }} />
                </label>
                <label>
                  Number of days
                  <input type="number" min="1" max="14" required value={days} onChange={(event) => {
                    const value = event.target.value
                    setDays(value)
                    if (endAreaIsAutomatic && Number(value) === 1) setEndArea(startArea)
                    else if (endAreaIsAutomatic && Number(value) > 1) setEndArea('trivandrum')
                    setDraft(null)
                  }} />
                </label>
                <label>
                  Start each day around
                  <input type="time" required value={startTime} onChange={(event) => { setStartTime(event.target.value); setDraft(null) }} />
                </label>
                <label>
                  Travelers
                  <input type="number" min="1" max="30" required value={travelers} onChange={(event) => { setTravelers(event.target.value); setDraft(null) }} />
                </label>
              </div>
            </section>

            <section className="kerala-trip-form-section">
              <div className="kerala-trip-section-heading">
                <span>02</span>
                <div>
                  <h2>What do you want to experience?</h2>
                  <p>Pick a few interests to guide the places in your itinerary.</p>
                </div>
              </div>
              <div className="kerala-trip-choice-grid">
                {keralaInterests.map((interest) => (
                  <label className={`kerala-trip-choice${selectedInterests.includes(interest.id) ? ' is-selected' : ''}`} key={interest.id}>
                    <input
                      type="checkbox"
                      checked={selectedInterests.includes(interest.id)}
                      onChange={() => toggleInterest(interest.id)}
                    />
                    <span>{interest.label}</span>
                  </label>
                ))}
              </div>
            </section>

            <section className="kerala-trip-form-section">
              <div className="kerala-trip-section-heading">
                <span>03</span>
                <div>
                  <h2>Any must-visit areas?</h2>
                  <p>Only selected areas will appear as sightseeing destinations. Leave them all unchecked and we’ll choose areas that fit your days and interests.</p>
                </div>
              </div>
              <div className="kerala-trip-area-grid">
                {keralaPlanningAreas.map((area) => (
                  <label className={`kerala-trip-area${requiredRegionIds.includes(area.id) ? ' is-selected' : ''}`} key={area.id}>
                    <input
                      type="checkbox"
                      checked={requiredRegionIds.includes(area.id)}
                      onChange={() => toggleRequiredRegion(area.id)}
                    />
                    <span>{area.name}</span>
                    {requiredRegionIds.includes(area.id) && <small>Must include</small>}
                  </label>
                ))}
              </div>
              {selectedAreas.length > 0 && (
                <div className="kerala-trip-area-guides">
                  <p>Want to choose the attractions yourself? Browse a destination guide and add favorites to this trip.</p>
                  <div>
                    {selectedAreas.map((area) => {
                      const region = keralaRegions.find((item) => item.id === area.id)
                      return (
                        <button className="kerala-trip-area-guide" type="button" key={area.id} onClick={() => exploreArea(area.id)}>
                          <span className="kerala-trip-area-guide-image">
                            {region?.image
                              ? <img src={region.image} alt="" loading="lazy" />
                              : <span aria-hidden="true">{area.name.charAt(0)}</span>}
                          </span>
                          <span className="kerala-trip-area-guide-content">
                            <strong>{area.name}</strong>
                            <span>{region?.description || areaGuideDescriptions[area.id]}</span>
                            <span className="kerala-trip-area-guide-action">Explore guide <Arrow diagonal /></span>
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </section>

            {favoritePlaces.length > 0 && (
              <div className="kerala-trip-favorites">
                <div>
                  <strong>{favoritePlaces.length} favorite {favoritePlaces.length === 1 ? 'place' : 'places'} selected</strong>
                  <span>They’ll be included in your full-trip itinerary.</span>
                </div>
                <ul>
                  {favoritePlaces.map((place) => (
                    <li key={place.id}>
                      {place.name}
                      <button type="button" aria-label={`Remove ${place.name} from favorites`} onClick={() => removeFavoritePlace(place.id)}>×</button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {tooManyMustVisitPlaces && (
              <p className="kerala-trip-error" role="alert">
                Add days or remove favorite places so they fit your trip.
              </p>
            )}

            <section className="kerala-trip-form-section">
              <div className="kerala-trip-section-heading">
                <span>04</span>
                <div>
                  <h2>Set your route and pace</h2>
                  <p>Arrival and departure areas help order your trip; they don’t add sightseeing stops outside your selected areas. Add an exact airport or other location through itinerary changes.</p>
                </div>
              </div>
              <div className="kerala-trip-fields kerala-trip-route-fields">
                <label>
                  Arriving near
                  <select value={startArea} onChange={(event) => {
                    setStartArea(event.target.value)
                    if (endAreaIsAutomatic && Number(days) === 1) setEndArea(event.target.value)
                    setDraft(null)
                  }}>
                    {keralaPlanningAreas.map((area) => <option value={area.id} key={area.id}>{area.name}</option>)}
                  </select>
                </label>
                <label>
                  Leaving from
                  <select value={endArea} onChange={(event) => { setEndArea(event.target.value); setEndAreaIsAutomatic(false); setDraft(null) }}>
                    {keralaPlanningAreas.map((area) => <option value={area.id} key={area.id}>{area.name}</option>)}
                  </select>
                </label>
                <label>
                  Getting around
                  <select value={transport} onChange={(event) => { setTransport(event.target.value); setDraft(null) }}>
                    <option value="DRIVE">Car or taxi</option>
                    <option value="TRANSIT">Public transit</option>
                  </select>
                </label>
                <label>
                  Food preference
                  <select value={dietPreference} onChange={(event) => setDietPreference(event.target.value)}>
                    {dietOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
                  </select>
                </label>
              </div>
              {dayCount === 1 && (
                <p className="kerala-trip-form-note" role="status">
                  {requiredRegionIds.length || startArea === endArea
                    ? 'A one-day trip does not need an overnight stay.'
                    : 'For a one-day trip, choose the same arrival and departure area or add days.'}
                </p>
              )}
              <fieldset className="kerala-trip-pace">
                <legend>Trip pace</legend>
                <div>
                  {paceOptions.map((option) => (
                    <label className={pace === option.value ? 'is-selected' : ''} key={option.value}>
                      <input type="radio" name="pace" value={option.value} checked={pace === option.value} onChange={() => { setPace(option.value); setDraft(null) }} />
                      <span><strong>{option.label}</strong><small>{option.detail}</small></span>
                    </label>
                  ))}
                </div>
              </fieldset>
            </section>

            {selectionChanged && draftNeedsRefresh && !draft && <p className="kerala-trip-form-note" role="status">Your selected areas changed. Rebuild the itinerary to use your new selection; your previous itinerary is unchanged.</p>}
            {generationError && <p className="kerala-trip-error" role="alert">{generationError}</p>}
            <button className="kerala-trip-generate" type="submit" disabled={!user || authLoading || isGenerating}>
              {isGenerating ? 'Building your itinerary…' : user ? draftNeedsRefresh ? 'Rebuild itinerary' : 'Create my full itinerary' : 'Log in to create my itinerary'}
              <span aria-hidden="true"><Arrow diagonal /></span>
            </button>
            <p className="kerala-trip-form-note">Place timing is a suggestion. Live road times and opening-hour checks aren’t connected yet.</p>
          </form>

          {draft && (
            <section className="kerala-trip-result" id="kerala-itinerary">
              <div className="kerala-trip-result-heading">
                <div>
                  <p className="kerala-trip-eyebrow">YOUR COMPLETE TRIP</p>
                  <h2>{days} {dayCount === 1 ? 'day' : 'days'} across <em>Kerala.</em></h2>
                  {aiExtra?.summary && <p>{aiExtra.summary}</p>}
                </div>
                <button
                  className="kerala-trip-save"
                  type="button"
                  onClick={saveAndOpenItinerary}
                  disabled={!user || authLoading || !db || saving || draftNeedsRefresh || (!savedTripId && (!savedTripsReady || savedTripLimitReached))}
                >
                  {saveActionLabel}
                  <Arrow diagonal />
                </button>
              </div>
              {user && savedTripsReady && (
                <p className="kerala-trip-saved-count">{accountTrips.length} of {MAX_SAVED_TRIPS} saved trips used across your account.</p>
              )}
              {savedTripLimitReached && !savedTripId && (
                <p className="kerala-trip-error" role="status">{SAVED_TRIP_LIMIT_MESSAGE}</p>
              )}
              {draftNeedsRefresh && (
                <p className="kerala-trip-error" role="alert">
                  Your favorite places changed. Rebuild this itinerary to include them before saving.
                </p>
              )}
              {saveError && <p className="kerala-trip-error" role="alert">{saveError}</p>}
              {hasSavedItinerary && <p className="kerala-trip-saved-note" role="status">Your latest itinerary is saved to your account.</p>}
              {weather.source === 'loading' && (
                <p className="kerala-trip-weather-note" role="status">Checking forecasts for your trip dates and regions…</p>
              )}
              {weather.source === 'unavailable' && (
                <p className="kerala-trip-weather-note" role="status">Weather forecasts are available up to 14 days ahead.</p>
              )}
              {weather.source === 'error' && (
                <p className="kerala-trip-error" role="alert">Weather backdrops unavailable: {weatherError}</p>
              )}
              {weather.source === 'regional' && (
                <p className="kerala-trip-weather-note" role="status">Add attractions from a Kerala region to show its local weather.</p>
              )}
              <Itinerary
                destination={keralaTripDestination}
                draft={draft}
                startTime={startTime}
                driving={transport === 'DRIVE'}
                aiExtra={aiExtra}
                nightStays={nightStaysFor(stayState, draft.length)}
                perNightStays
                renderNightStay={(day, index) => (
                  <NightStayPicker
                    key={`${index}:${day.overnightArea}:${day.places.map((place) => place.id).join(',')}:${draft[index + 1].places[0]?.id || ''}`}
                    destination={keralaTripDestination}
                    day={day}
                    nextDay={draft[index + 1]}
                    nightIndex={index}
                    selected={nightStaysFor(stayState, draft.length)[index]}
                    user={user}
                    onChange={changeNightStay}
                  />
                )}
                dietLabel={dietLabel}
                weatherByDate={weatherByDate}
                tripStartDate={startDate}
                weatherCoverageLimited={missingDayForecast}
                onEditPlaces={() => document.getElementById('kerala-trip-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                onOpenPlace={setDetailPlace}
              />
              <section className="kerala-trip-ai-edit" aria-labelledby="kerala-trip-ai-edit-heading">
                <div>
                  <p className="kerala-trip-eyebrow">MAKE IT YOURS</p>
                  <h3 id="kerala-trip-ai-edit-heading">Want to change a day?</h3>
                  <p>Describe one change at a time. We’ll adjust times and move stops where possible, while keeping your must-visits.</p>
                </div>
                <form onSubmit={editItinerary}>
                  <label htmlFor="kerala-trip-edit-request">Describe your change</label>
                  <textarea id="kerala-trip-edit-request" value={editRequest} onChange={(event) => { setEditRequest(event.target.value); setArrivalResults([]); setArrivalLocation(null); setArrivalQuery(''); setEditError('') }} maxLength={1000} placeholder="For example: Arrive at Kochi airport at 11 AM on day 1." disabled={isEditingItinerary || draftNeedsRefresh} required />
                  <small>Try “move Fort Kochi Beach to day 2”, “make day 3 a free day”, or “end the trip at Kochi airport”. Use full place names.</small>
                  {arrivalResults.length > 0 && (
                    <>
                      <label htmlFor="kerala-arrival-result">Choose the correct {locationPurpose === 'endpoint' ? 'final destination' : 'arrival point'} for “{arrivalQuery}”</label>
                      <select id="kerala-arrival-result" value={arrivalLocation ? String(arrivalResults.indexOf(arrivalLocation)) : ''} onChange={(event) => setArrivalLocation(event.target.value === '' ? null : arrivalResults[Number(event.target.value)])} disabled={isEditingItinerary}>
                        <option value="">Select a result</option>
                        {arrivalResults.map((item, index) => <option key={`${item.lat}:${item.lng}:${index}`} value={index}>{item.displayName}</option>)}
                      </select>
                      <small>Map search uses OpenStreetMap and Photon. Confirm the location before updating.</small>
                    </>
                  )}
                  <button type="submit" disabled={!user || authLoading || isEditingItinerary || draftNeedsRefresh || !editRequest.trim()}>
                    {isEditingItinerary ? 'Updating your itinerary…' : 'Update my itinerary'}
                  </button>
                </form>
                {editNotes.length > 0 && <ul className="kerala-trip-edit-notes" role="status">{editNotes.map((note, index) => <li key={`${index}-${note}`}>{note}</li>)}</ul>}
                {draftNeedsRefresh && <p className="kerala-trip-error" role="alert">Rebuild this itinerary to include your latest favorite places before editing.</p>}
                {editError && <p className="kerala-trip-error" role="alert">{editError}</p>}
              </section>
              <div className="kerala-trip-result-footer">
                <button
                  className="kerala-trip-save"
                  type="button"
                  onClick={saveAndOpenItinerary}
                  disabled={!user || authLoading || !db || saving || draftNeedsRefresh || (!savedTripId && (!savedTripsReady || savedTripLimitReached))}
                >
                  {saveActionLabel}
                  <Arrow diagonal />
                </button>
                {saveError && <p className="kerala-trip-error" role="alert">{saveError}</p>}
              </div>
            </section>
          )}
        </div>
      </main>
      <SiteFooter />
      {detailPlace && (
        <PlaceDetailsModal
          key={`kerala:${detailPlace.id}`}
          destinationId="kerala"
          place={detailPlace}
          onClose={() => setDetailPlace(null)}
        />
      )}
    </>
  )
}
