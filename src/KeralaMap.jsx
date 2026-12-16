import { useLayoutEffect, useState } from 'react'
import SiteFooter from './SiteFooter'
import SiteHeader from './SiteHeader'
import { keralaOutline } from './keralaOutline'
import { keralaRegions } from './keralaRegions'
import './KeralaMap.css'

const VIEWBOX_WIDTH = 760
const VIEWBOX_HEIGHT = 820
const MAP_AREA = { left: 80, top: 24, width: 600, height: 772 }
const ring = keralaOutline.geometry.coordinates[0]
const bounds = ring.reduce((result, [lng, lat]) => ({
  minLng: Math.min(result.minLng, lng),
  maxLng: Math.max(result.maxLng, lng),
  minLat: Math.min(result.minLat, lat),
  maxLat: Math.max(result.maxLat, lat),
}), { minLng: Infinity, maxLng: -Infinity, minLat: Infinity, maxLat: -Infinity })

function project(lng, lat) {
  return {
    x: MAP_AREA.left + ((lng - bounds.minLng) / (bounds.maxLng - bounds.minLng)) * MAP_AREA.width,
    y: MAP_AREA.top + ((bounds.maxLat - lat) / (bounds.maxLat - bounds.minLat)) * MAP_AREA.height,
  }
}

const outlinePath = ring.map(([lng, lat], index) => {
  const { x, y } = project(lng, lat)
  return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
}).join(' ') + ' Z'

const locations = keralaRegions.map((location) => {
  const point = project(location.coordinates[1], location.coordinates[0])
  const offset = location.pinOffset ?? { x: 0, y: 0 }

  return {
    ...location,
    point,
    pin: { x: point.x + offset.x, y: point.y + offset.y },
  }
})

function connectorPath(location) {
  const { point, pin } = location
  const direction = pin.x > point.x ? 1 : -1
  const endY = pin.y
  return `M${point.x.toFixed(1)},${point.y.toFixed(1)} C${(point.x + direction * 34).toFixed(1)},${(point.y + 28).toFixed(1)} ${(pin.x - direction * 24).toFixed(1)},${(endY - 30).toFixed(1)} ${pin.x},${endY}`
}

export default function KeralaMap({ initialRegionIds = [] }) {
  const [selectedRegionIds, setSelectedRegionIds] = useState(() => (
    initialRegionIds.filter((id) => keralaRegions.some((region) => region.id === id))
  ))

  useLayoutEffect(() => {
    const resetScroll = () => window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
    resetScroll()
    const frame = window.requestAnimationFrame(resetScroll)
    return () => window.cancelAnimationFrame(frame)
  }, [])

  const toggleRegion = (id) => {
    setSelectedRegionIds((current) => (
      current.includes(id)
        ? current.filter((regionId) => regionId !== id)
        : [...current, id]
    ))
  }

  const buildTrip = () => {
    const query = selectedRegionIds.length
      ? `?${new URLSearchParams({ areas: selectedRegionIds.join(',') })}`
      : ''
    window.location.hash = `#/kerala-trip${query}`
  }

  return (
    <>
      <SiteHeader />
      <main className="kerala-map-page" id="top">
        <div className="kerala-map-content">
          <a className="kerala-map-back" href="/#destinations">← All destinations</a>
          <header className="kerala-map-heading">
            <p className="kerala-map-eyebrow">EXPLORE GOD’S OWN COUNTRY</p>
            <h1>Make it a <em>Kerala trip.</em></h1>
            <p>Mark any must-visit areas. Next, we’ll build one complete day-by-day trip around your dates and interests.</p>
          </header>

          <section className="kerala-map-layout" aria-label="Kerala destinations">
            <div className="kerala-sketch-board">
              <span className="kerala-sketch-note" aria-hidden="true">a little place to wander</span>
              <span className="kerala-sketch-sparkle sparkle-left" aria-hidden="true">✦</span>
              <span className="kerala-sketch-sparkle sparkle-right" aria-hidden="true">✧</span>
              <svg
                className="kerala-sketch-svg"
                viewBox={`0 0 ${VIEWBOX_WIDTH} ${VIEWBOX_HEIGHT}`}
                role="img"
                aria-label="Hand-drawn outline of Kerala with five photo pins"
              >
                <path className="kerala-outline" d={outlinePath} />
                <text className="kerala-map-state-label" x="350" y="365">KERALA</text>
                <text className="kerala-map-state-subtitle" x="350" y="388">INDIA</text>
                {locations.filter((location) => location.pinOffset).map((location) => (
                  <g key={location.id}>
                    <path className="kerala-dangle-string" d={connectorPath(location)} />
                    <circle className="kerala-pin-anchor" cx={location.point.x} cy={location.point.y} r="5" />
                  </g>
                ))}
              </svg>

              {locations.map((location) => {
                const isSelected = selectedRegionIds.includes(location.id)
                return (
                  <button
                    className={`kerala-photo-pin${location.live ? ' is-live' : ''}${isSelected ? ' is-selected' : ''}`}
                    key={location.id}
                    type="button"
                    style={{
                      '--pin-x': `${(location.pin.x / VIEWBOX_WIDTH) * 100}%`,
                      '--pin-y': `${(location.pin.y / VIEWBOX_HEIGHT) * 100}%`,
                    }}
                    onClick={() => toggleRegion(location.id)}
                    aria-label={`${isSelected ? 'Remove' : 'Add'} ${location.name} ${isSelected ? 'from' : 'to'} your Kerala trip`}
                    aria-pressed={isSelected}
                  >
                    <span className="kerala-photo-pin-label">{location.name}</span>
                    <span className="kerala-photo-pin-head">
                      <img src={location.image} alt="" />
                      <span className="kerala-photo-pin-selection" aria-hidden="true">{isSelected ? '✓' : '+'}</span>
                    </span>
                    <span className="kerala-photo-pin-tail" aria-hidden="true" />
                  </button>
                )
              })}
            </div>

            <aside className="kerala-map-sidebar">
              <p className="kerala-map-sidebar-label">SET YOUR PRIORITIES</p>
              <h2>Pick your <em>must-visits.</em></h2>
              <p className="kerala-map-hint">These are optional priorities, not separate itineraries. The trip planner can add other Kerala places that fit your interests.</p>
              <div className="kerala-map-locations">
                {locations.map((location) => (
                  <div className="kerala-map-region" key={location.id}>
                    <button
                      className={`kerala-map-location${selectedRegionIds.includes(location.id) ? ' is-selected' : ''}`}
                      type="button"
                      onClick={() => toggleRegion(location.id)}
                      aria-label={`${selectedRegionIds.includes(location.id) ? 'Remove' : 'Add'} ${location.name} ${selectedRegionIds.includes(location.id) ? 'from' : 'to'} your Kerala trip`}
                      aria-pressed={selectedRegionIds.includes(location.id)}
                    >
                      <img src={location.image} alt="" loading="lazy" />
                      <span className="kerala-map-location-copy">
                        <strong>{location.name}</strong>
                        <small>{selectedRegionIds.includes(location.id) ? 'Must-visit area' : 'Optional area'}</small>
                      </span>
                      <span className="kerala-map-location-mark" aria-hidden="true">{selectedRegionIds.includes(location.id) ? '✓' : '+'}</span>
                    </button>
                    {location.live && <a className="kerala-map-explore-link" href={`#/plan/${location.destinationId}`}>Explore Kochi planner →</a>}
                  </div>
                ))}
              </div>
              <div className="kerala-map-trip-action">
                <p>{selectedRegionIds.length === 0
                  ? 'No must-visits? The planner can choose places from your interests.'
                  : `${selectedRegionIds.length} must-visit ${selectedRegionIds.length === 1 ? 'area' : 'areas'}`}</p>
                <button type="button" onClick={buildTrip}>
                  Plan my full trip <span aria-hidden="true">→</span>
                </button>
              </div>
            </aside>
          </section>

          <div className="kerala-map-attribution">
            <span>Kerala boundary: <a href="https://projects.datameet.org/maps/states/" target="_blank" rel="noreferrer">DataMeet India</a> · <a href="https://creativecommons.org/licenses/by/2.5/in/" target="_blank" rel="noreferrer">CC BY 2.5 IN</a></span>
            <details>
              <summary>Photo credits</summary>
              <p>
                Kochi: <a href="https://commons.wikimedia.org/wiki/File:Fort_Kochi_Beach_Sunset_1.jpg" target="_blank" rel="noreferrer">Rangan Datta Wiki</a>;
                {' '}Munnar: <a href="https://commons.wikimedia.org/wiki/File:Munnar_-_Tea_Plantations.jpg" target="_blank" rel="noreferrer">Ingo Mehling</a>;
                {' '}Trivandrum: <a href="https://commons.wikimedia.org/wiki/File:Padmanabhaswamy_Temple,_Thiruvananthapuram,_Kerala.jpg" target="_blank" rel="noreferrer">SpeakingArch</a>;
                {' '}Varkala: <a href="https://commons.wikimedia.org/wiki/File:Varkala_Beach,_Varkala,_Kerala.jpg" target="_blank" rel="noreferrer">Devender Goyal</a>
                {' '}(CC BY-SA 4.0); Wayanad: <a href="https://commons.wikimedia.org/wiki/File:Soochipara_Falls,_Wayanad_Kerala,_2013_(Landscape).jpeg" target="_blank" rel="noreferrer">Yjenith</a>
                {' '}(CC BY-SA 3.0). <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>
                {' '}· <a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noreferrer">CC BY-SA 3.0</a>.
              </p>
            </details>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  )
}
