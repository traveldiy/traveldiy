import { useEffect, useRef, useState } from 'react'
import { Star, Arrow } from './Icons'
import DestinationPlanner from './DestinationPlanner'
import KeralaMap from './KeralaMap'
import KeralaTripPlanner from './KeralaTripPlanner'
import { destinations, homepageDestinations, keralaTripDestination } from './destinations'
import { keralaRegions } from './keralaRegions'
import { keralaPlanningAreas } from './keralaPlaces'
import SiteHeader from './SiteHeader'
import SiteFooter from './SiteFooter'
import WorkingItinerary from './WorkingItinerary.jsx'
import MyTrips from './MyTrips'
import './App.css'

function SectionSparkles() {
  return (
    <span className="section-sparkles" aria-hidden="true">
      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((sparkle) => (
        <span key={sparkle}>✦</span>
      ))}
    </span>
  )
}

function HeroBackground() {
  const videoRef = useRef(null)
  const [playing, setPlaying] = useState(
    () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  const [error, setError] = useState('')

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const handleChange = (event) => setPlaying(!event.matches)
    preference.addEventListener('change', handleChange)
    return () => preference.removeEventListener('change', handleChange)
  }, [])

  useEffect(() => {
    const video = videoRef.current
    let active = true
    if (playing) {
      video.play().catch(() => {
        if (active) {
          setPlaying(false)
          setError('Background video could not play.')
        }
      })
    } else {
      video.pause()
    }
    return () => { active = false }
  }, [playing])

  return (
    <>
      <video
        ref={videoRef}
        className="hero-video"
        src={`${import.meta.env.BASE_URL}hero-journey.m4v`}
        poster={`${import.meta.env.BASE_URL}hero-journey-poster.jpg`}
        muted
        loop
        playsInline
        preload="metadata"
        aria-hidden="true"
        onError={() => {
          setPlaying(false)
          setError('Background video could not load.')
        }}
      />
      {error && <span className="video-error" role="status">{error}</span>}
    </>
  )
}

const keralaRegionIds = new Set(keralaRegions.map((region) => region.id))
const keralaPlanningAreaIds = new Set(keralaPlanningAreas.map((region) => region.id))

function getKeralaRegionIds(query = '', allowedIds = keralaRegionIds) {
  const areas = new URLSearchParams(query).get('areas') ?? ''
  return [...new Set(areas.split(',').filter((id) => allowedIds.has(id)))]
}

function keralaAreaDestination(areaId) {
  const area = keralaPlanningAreas.find((item) => item.id === areaId)
  const region = keralaRegions.find((item) => item.id === areaId)
  if (!area) return null
  const image = region?.image || keralaTripDestination.image

  return {
    ...keralaTripDestination,
    name: area.name,
    region: 'Kerala, India',
    overview: region?.description || `Browse attractions and experiences in ${area.name}.`,
    image,
    heroImage: image,
    label: `${area.name} / KERALA`,
    places: keralaTripDestination.places.filter((place) => place.regionId === areaId),
  }
}

function App() {
  const [hash, setHash] = useState(window.location.hash)

  useEffect(() => {
    const handleHashChange = () => setHash(window.location.hash)
    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  const plannerMatch = hash.match(/^#\/plan\/([^/?#]+)(?:\?([^#]*))?$/)
  const plannerDestinationId = plannerMatch?.[1]
  const plannerSavedTripId = new URLSearchParams(plannerMatch?.[2] || '').get('tripId')
  const destination = destinations.find((place) => place.id === plannerDestinationId)
  const workingMatch = hash.match(/^#\/itinerary\/([^/?#]+)(?:\?([^#]*))?$/)
  const workingDestinationId = workingMatch?.[1]
  const workingSavedTripId = new URLSearchParams(workingMatch?.[2] || '').get('tripId')
  const workingDestination = destinations.find((place) => place.id === workingDestinationId)
  const keralaTripMatch = hash.match(/^#\/kerala-trip(?:\?([^#]*))?$/)
  const keralaMapMatch = hash.match(/^#\/kerala(?:\?([^#]*))?$/)
  const keralaPlanMatch = hash.match(/^#\/plan\/kerala(?:\?([^#]*))?$/)
  const keralaAreaMatch = hash.match(/^#\/kerala-area\/([^/?#]+)(?:\?([^#]*))?$/)
  const myTripsMatch = hash === '#/my-trips'

  if (myTripsMatch) return <MyTrips key="my-trips" />
  if (keralaAreaMatch) {
    const areaId = keralaAreaMatch[1]
    const destination = keralaAreaDestination(areaId)
    if (destination) {
      const returnQuery = new URLSearchParams(keralaAreaMatch[2] || '')
      const returnAreas = getKeralaRegionIds(keralaAreaMatch[2], keralaPlanningAreaIds)
      const returnHash = `#/kerala-trip${returnQuery.has('areas') ? `?areas=${encodeURIComponent(returnAreas.join(','))}` : ''}`
      return (
        <DestinationPlanner
          key={`kerala-area-${areaId}`}
          destination={destination}
          keralaAreaId={areaId}
          keralaReturnHash={returnHash}
        />
      )
    }
  }
  if (keralaTripMatch || keralaPlanMatch) {
    const query = keralaTripMatch?.[1] ?? keralaPlanMatch?.[1]
    const hasInitialRegionSelection = new URLSearchParams(query || '').has('areas')
    return (
      <KeralaTripPlanner
        key={hash}
        initialRegionIds={getKeralaRegionIds(query, keralaPlanningAreaIds)}
        hasInitialRegionSelection={hasInitialRegionSelection}
      />
    )
  }
  if (keralaMapMatch) {
    return <KeralaMap key={hash} initialRegionIds={getKeralaRegionIds(keralaMapMatch[1])} />
  }
  if (workingDestination) {
    return <WorkingItinerary
      key={`${workingDestination.id}:${workingSavedTripId || 'device'}`}
      destination={workingDestination}
      savedTripId={workingSavedTripId}
    />
  }
  if (destination) {
    return (
      <DestinationPlanner
        key={`${destination.id}:${plannerSavedTripId || 'new'}`}
        destination={destination}
        initialSavedTripId={plannerSavedTripId}
      />
    )
  }

  return (
    <>
      <SiteHeader />
      <main id="top">
        <section className="hero">
          <HeroBackground />
          <div className="hero-orbit hero-orbit-one" aria-hidden="true" />
          <div className="hero-orbit hero-orbit-two" aria-hidden="true" />
          <div className="hero-copy">
            <p className="eyebrow"><span><Star /></span> YOUR NEXT ADVENTURE STARTS HERE</p>
            <h1>Travel your<br /><em>own</em> way<span className="heading-dot">.</span></h1>
            <p className="hero-description">
              Your places. Your pace. A more thoughtful way to turn
              everywhere you want to go into a trip that feels like you.
            </p>
            <a className="button button-light" href="#destinations">
              Find your somewhere <Arrow diagonal />
            </a>
            <div className="hero-note">
              <span>SCROLL TO WANDER</span><span className="note-line" />
            </div>
          </div>
          <div className="hero-visual">
            <div className="visual-orbit visual-orbit-one" aria-hidden="true" />
            <div className="visual-orbit visual-orbit-two" aria-hidden="true" />
            <div className="travel-frame">
              <img src={destinations[1].image} alt={destinations[1].imageAlt} fetchPriority="high" decoding="async" />
              <span className="travel-frame-label">A LITTLE INSPIRATION / BALI</span>
            </div>
            <div className="travel-orb" aria-hidden="true">
              <div className="orb-ring orb-ring-one" />
              <div className="orb-ring orb-ring-two" />
              <span><Star /></span>
            </div>
            <span className="hero-sparkle sparkle-one" aria-hidden="true"><Star /></span>
            <span className="hero-sparkle sparkle-two" aria-hidden="true">✦</span>
            <div className="travel-stamp" aria-hidden="true"><span>MADE FOR</span><strong>going<br />places.</strong><span><Star /> &nbsp; TRAVEL DIY</span></div>
            <div className="travel-card" aria-hidden="true">
              <span className="travel-card-icon"><Arrow diagonal /></span>
              <div><small>THE WORLD IS WAITING</small><strong>Let’s go somewhere.</strong></div>
            </div>
          </div>
        </section>

        <div className="journey-divider">
          <div className="journey-divider-inner">
            <div className="journey-compass" aria-hidden="true"><span><Star /></span></div>
            <div className="journey-message">
              <span>THE ART OF GOING YOUR OWN WAY</span>
              <p>Not just a trip. <em>Your kind of journey.</em></p>
            </div>
            <div className="journey-detail" aria-hidden="true">
              <span>COLLECT MOMENTS</span><span className="journey-detail-line" /><span>NOT JUST MILES <Arrow diagonal /></span>
            </div>
          </div>
        </div>

        <section className="destinations section-wrap" id="destinations">
          <SectionSparkles />
          <div className="section-heading">
            <div>
              <p className="eyebrow"><span><Star /></span> YOUR NEXT CHAPTER</p>
              <h2>Pick a place.<br /><em>Follow the feeling.</em></h2>
            </div>
            <div className="section-aside">
              <p>From slow mornings to new discoveries, your next story starts somewhere.</p>
            </div>
          </div>
          <div className="destination-grid">
            {homepageDestinations.map((place, index) => (
              <a className="destination-card" href={place.homepagePath || `#/plan/${place.id}`} key={place.id}>
                <div className="card-image">
                  <img src={place.image} alt={place.imageAlt} loading="lazy" />
                  <span className="card-tag">{place.label}</span>
                  <span className="card-arrow"><Arrow diagonal /></span>
                </div>
                <div className="card-title"><h3>{place.homepageName || place.name}</h3><span>0{index + 1} / {place.country}</span></div>
                <p>{place.description}</p>
              </a>
            ))}
          </div>
          <p className="sample-note">Choose a destination to browse curated spots and sketch a trip around your interests.</p>
        </section>

        <section className="how-section" id="how-it-works">
          <SectionSparkles />
          <div className="section-wrap how-inner">
            <div>
              <p className="eyebrow"><span><Star /></span> THE TRAVEL-DIY WAY</p>
              <h2>A little less logistics.<br /><em>A lot more living.</em></h2>
              <p className="how-intro">The best trips leave room for the unexpected. Start with the places, dates, and pace that feel right to you.</p>
            </div>
            <div className="steps">
              <div><span>01</span><h3>Pick your place</h3><p>Start with a destination and the spots you can’t wait to see.</p></div>
              <div><span>02</span><h3>Make it yours</h3><p>Choose your days, your pace, and how you want to get around.</p></div>
              <div><span>03</span><h3>Let the day unfold</h3><p>Build a draft route now; live travel details can be added as services are connected.</p></div>
            </div>
          </div>
        </section>
        <section className="closing section-wrap">
          <SectionSparkles />
          <span className="closing-star" aria-hidden="true"><Star /></span>
          <p className="eyebrow">YOUR STORY IS OUT THERE</p>
          <h2>Good trips start with <em>curiosity.</em></h2>
          <a className="button button-dark" href="#destinations">Explore destinations <Arrow /></a>
        </section>
      </main>
      <SiteFooter />
    </>
  )
}

export default App
