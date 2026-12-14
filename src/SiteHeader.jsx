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

export default function SiteHeader({ isPlanner = false, workingItineraryHref, onGetWorkingItinerary }) {
  const { user } = useAuth()
  return (
    <header className={`site-header${isPlanner ? ' site-header--planner' : ''}`}>
      <div className="nav-wrap">
        <Logo />
        <nav className="nav-links" aria-label="Main navigation">
          {isPlanner && <a href="#stay-choice" onClick={(event) => scrollToSection(event, 'stay-choice')}>Stays</a>}
          <a href={isPlanner ? '#places' : '/#destinations'} onClick={isPlanner ? (event) => scrollToSection(event, 'places') : undefined}>Destinations</a>
          <a href={isPlanner ? '#trip-planner' : '/#how-it-works'} onClick={isPlanner ? (event) => scrollToSection(event, 'trip-planner') : undefined}>How it works</a>
          {workingItineraryHref && onGetWorkingItinerary && (
            <a
              href={workingItineraryHref}
              onClick={(event) => {
                event.preventDefault()
                onGetWorkingItinerary()
              }}
            >
              Get working itinerary
            </a>
          )}
          {user && (
            <a
              href={isPlanner ? '#saved-trips' : '/#/plan/kochi'}
              onClick={isPlanner ? (event) => scrollToSection(event, 'saved-trips') : undefined}
            >
              Saved trips
            </a>
          )}
        </nav>
        <a
          className="nav-cta"
          href={isPlanner ? '#trip-planner' : '/#destinations'}
          onClick={isPlanner ? (event) => scrollToSection(event, 'trip-planner') : undefined}
        >
          {isPlanner ? 'Plan this trip' : 'Start exploring'} <Arrow />
        </a>
        <Account />
      </div>
    </header>
  )
}
