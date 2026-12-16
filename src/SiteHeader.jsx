import { useState } from 'react'
import Account from './Account'
import { Star, Arrow } from './Icons'
import { useAuth } from './AuthContext'
import { scrollToSection } from './scrollToSection'

function Logo() {
  return (
    <a className="logo" href="/#top" aria-label="Travel DIY home">
      <span className="logo-mark" aria-hidden="true"><Star /></span>
      travel<span className="logo-dot">.</span>diy
    </a>
  )
}

export default function SiteHeader({ isPlanner = false, isMyTrips = false, workingItineraryHref, onGetWorkingItinerary, staysTarget = 'stay-choice' }) {
  const { user } = useAuth()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  function navigateToSection(event, section) {
    if (isPlanner) scrollToSection(event, section)
    setMobileMenuOpen(false)
  }

  return (
    <header className={`site-header${isPlanner ? ' site-header--planner' : ''}`}>
      <div className="nav-wrap">
        <Logo />
        <nav id="site-navigation" className={`nav-links${mobileMenuOpen ? ' is-open' : ''}`} aria-label="Main navigation">
          {isPlanner && <a href={`#${staysTarget}`} onClick={(event) => navigateToSection(event, staysTarget)}>Stays</a>}
          <a
            href={isPlanner ? '#places' : '/#destinations'}
            onClick={(event) => navigateToSection(event, 'places')}
          >
            Destinations
          </a>
          <a
            href={isPlanner ? '#trip-planner' : '/#how-it-works'}
            onClick={(event) => navigateToSection(event, 'trip-planner')}
          >
            How it works
          </a>
          {workingItineraryHref && onGetWorkingItinerary && (
            <a
              href={workingItineraryHref}
              onClick={(event) => {
                event.preventDefault()
                setMobileMenuOpen(false)
                onGetWorkingItinerary()
              }}
            >
              Get working itinerary
            </a>
          )}
          {user && (
            <a
              href="/#/my-trips"
              aria-current={isMyTrips ? 'page' : undefined}
              onClick={() => setMobileMenuOpen(false)}
            >
              My trips
            </a>
          )}
        </nav>
        <a
          className="nav-cta"
          href={isPlanner ? '#trip-planner' : '/#destinations'}
          onClick={(event) => navigateToSection(event, 'trip-planner')}
        >
          {isPlanner ? 'Plan this trip' : 'Start exploring'} <Arrow />
        </a>
        <Account />
        <button
          className="nav-menu-toggle"
          type="button"
          aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-controls="site-navigation"
          aria-expanded={mobileMenuOpen}
          onClick={() => setMobileMenuOpen((isOpen) => !isOpen)}
        >
          <span className="nav-menu-icon" aria-hidden="true"><span /><span /><span /></span>
          <span>{mobileMenuOpen ? 'Close' : 'Menu'}</span>
        </button>
      </div>
    </header>
  )
}
