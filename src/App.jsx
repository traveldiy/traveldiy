import { useEffect, useRef, useState } from 'react'
import './App.css'

const destinations = [
  {
    id: 'kochi',
    name: 'Kochi',
    country: 'India',
    description: 'Waterfront sunsets, historic streets, and Kerala flavors.',
    image: 'https://images.unsplash.com/photo-1593693397690-362cb9666fc2?auto=format&fit=crop&w=900&q=85',
    imageAlt: 'A houseboat on Kerala’s backwaters',
    label: 'Culture & coast',
  },
  {
    id: 'bali',
    name: 'Bali',
    country: 'Indonesia',
    description: 'Lush landscapes, island mornings, and places to unwind.',
    image: 'https://images.unsplash.com/photo-1537996194471-e657df975ab4?auto=format&fit=crop&w=900&q=85',
    imageAlt: 'A temple beside a lake in Bali',
    label: 'Nature & soul',
  },
]

function Arrow({ diagonal = false }) {
  return <span aria-hidden="true">{diagonal ? '↗' : '→'}</span>
}

function SectionSparkles() {
  return (
    <span className="section-sparkles" aria-hidden="true">
      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((sparkle) => (
        <span key={sparkle}>✦</span>
      ))}
    </span>
  )
}

function Logo() {
  return (
    <a className="logo" href="#top" aria-label="Travel DIY home">
      <span className="logo-mark" aria-hidden="true">✳</span>
      travel<span className="logo-dot">.</span>diy
    </a>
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

function Header({ isPlanner }) {
  return (
    <header className={`site-header${isPlanner ? ' site-header--planner' : ''}`}>
      <div className="nav-wrap">
        <Logo />
        <nav className="nav-links" aria-label="Main navigation">
          <a href={isPlanner ? '#top' : '#destinations'}>Destinations</a>
          <a href={isPlanner ? '#top' : '#how-it-works'}>How it works</a>
        </nav>
        <a className="nav-cta" href={isPlanner ? '#top' : '#destinations'}>
          {isPlanner ? 'Back to exploring' : 'Start exploring'} <Arrow />
        </a>
      </div>
    </header>
  )
}

function PlannerPreview({ destination }) {
  return (
    <>
      <Header isPlanner />
      <main className="planner-page">
        <div className="planner-content">
          <a className="back-link" href="#top">← All destinations</a>
          <p className="eyebrow"><span>✳</span> YOUR NEXT ADVENTURE</p>
          <h1>Let’s dream up<br /><em>{destination.name}.</em></h1>
          <p className="planner-description">
            Your itinerary builder is coming soon. We’re working on a way to bring
            your favorite spots, travel times, and food stops together in one thoughtful plan.
          </p>
          <a className="button button-dark" href="#top">Keep exploring <Arrow /></a>
        </div>
        <div className="planner-image" style={{ backgroundImage: `url("${destination.image}")` }}>
          <span>{destination.name}, {destination.country}</span>
        </div>
      </main>
    </>
  )
}

function App() {
  const [hash, setHash] = useState(window.location.hash)

  useEffect(() => {
    const handleHashChange = () => setHash(window.location.hash)
    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  const destination = destinations.find((place) => hash === `#/plan/${place.id}`)

  if (destination) {
    return <PlannerPreview destination={destination} />
  }

  return (
    <>
      <Header />
      <main id="top">
        <section className="hero">
          <HeroBackground />
          <div className="hero-orbit hero-orbit-one" aria-hidden="true" />
          <div className="hero-orbit hero-orbit-two" aria-hidden="true" />
          <div className="hero-copy">
            <p className="eyebrow"><span>✳</span> YOUR NEXT ADVENTURE STARTS HERE</p>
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
              <img src={destinations[1].image} alt={destinations[1].imageAlt} />
              <span className="travel-frame-label">A LITTLE INSPIRATION / BALI</span>
            </div>
            <div className="travel-orb" aria-hidden="true">
              <div className="orb-ring orb-ring-one" />
              <div className="orb-ring orb-ring-two" />
              <span>✳</span>
            </div>
            <span className="hero-sparkle sparkle-one" aria-hidden="true">✳</span>
            <span className="hero-sparkle sparkle-two" aria-hidden="true">✦</span>
            <div className="travel-stamp" aria-hidden="true"><span>MADE FOR</span><strong>going<br />places.</strong><span>✳ &nbsp; TRAVEL DIY</span></div>
            <div className="travel-card" aria-hidden="true">
              <span className="travel-card-icon">↗</span>
              <div><small>THE WORLD IS WAITING</small><strong>Let’s go somewhere.</strong></div>
            </div>
          </div>
        </section>

        <div className="journey-divider">
          <div className="journey-divider-inner">
            <div className="journey-compass" aria-hidden="true"><span>✳</span></div>
            <div className="journey-message">
              <span>THE ART OF GOING YOUR OWN WAY</span>
              <p>Not just a trip. <em>Your kind of journey.</em></p>
            </div>
            <div className="journey-detail" aria-hidden="true">
              <span>COLLECT MOMENTS</span><span className="journey-detail-line" /><span>NOT JUST MILES ↗</span>
            </div>
          </div>
        </div>

        <section className="destinations section-wrap" id="destinations">
          <SectionSparkles />
          <div className="section-heading">
            <div>
              <p className="eyebrow"><span>✳</span> YOUR NEXT CHAPTER</p>
              <h2>Pick a place.<br /><em>Follow the feeling.</em></h2>
            </div>
            <div className="section-aside">
              <p>From slow mornings to new discoveries, your next story starts somewhere.</p>
            </div>
          </div>
          <div className="destination-grid">
            {destinations.map((place, index) => (
              <a className="destination-card" href={`#/plan/${place.id}`} key={place.id}>
                <div className="card-image">
                  <img src={place.image} alt={place.imageAlt} loading="lazy" />
                  <span className="card-tag">{place.label}</span>
                  <span className="card-arrow"><Arrow diagonal /></span>
                </div>
                <div className="card-title"><h3>{place.name}</h3><span>0{index + 1} / {place.country}</span></div>
                <p>{place.description}</p>
              </a>
            ))}
          </div>
          <p className="sample-note">A few destinations to inspire you. The itinerary builder is coming soon.</p>
        </section>

        <section className="how-section" id="how-it-works">
          <SectionSparkles />
          <div className="section-wrap how-inner">
            <div>
              <p className="eyebrow"><span>✳</span> THE TRAVEL-DIY WAY</p>
              <h2>A little less logistics.<br /><em>A lot more living.</em></h2>
              <p className="how-intro">The best trips leave room for the unexpected. We’re building a better way to plan the rest.</p>
            </div>
            <div className="steps">
              <div><span>01</span><h3>Pick your place</h3><p>Start with a destination and the spots you can’t wait to see.</p></div>
              <div><span>02</span><h3>Make it yours</h3><p>Choose your days, your pace, and how you want to get around.</p></div>
              <div><span>03</span><h3>Let the day unfold</h3><p>We’re working on thoughtful routes, travel times, and stops worth savoring.</p></div>
            </div>
          </div>
        </section>
        <section className="closing section-wrap">
          <SectionSparkles />
          <span className="closing-star" aria-hidden="true">✳</span>
          <p className="eyebrow">YOUR STORY IS OUT THERE</p>
          <h2>Good trips start with <em>curiosity.</em></h2>
          <a className="button button-dark" href="#destinations">Explore destinations <Arrow /></a>
        </section>
      </main>
      <footer><SectionSparkles /><div className="section-wrap footer-inner"><Logo /><p>Made for the places you’ll remember.</p><span>GO YOUR OWN WAY ✳</span></div></footer>
    </>
  )
}

export default App
