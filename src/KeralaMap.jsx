import { useState } from 'react'
import SiteFooter from './SiteFooter'
import SiteHeader from './SiteHeader'
import { keralaOutline } from './keralaOutline'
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

const locations = [
  {
    id: 'kochi',
    name: 'Kochi',
    description: 'Heritage lanes, waterfront sunsets, and Kerala flavors.',
    coordinates: [9.9312, 76.2673],
    pin: { x: 215, y: 440 },
    image: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/23/Fort_Kochi_Beach_Sunset_1.jpg/330px-Fort_Kochi_Beach_Sunset_1.jpg',
    imageAlt: 'Sunset at Fort Kochi Beach',
    imageCredit: 'Rangan Datta Wiki',
    imageSource: 'https://commons.wikimedia.org/wiki/File:Fort_Kochi_Beach_Sunset_1.jpg',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    destinationId: 'kochi',
    live: true,
  },
  {
    id: 'munnar',
    name: 'Munnar',
    description: 'Tea-covered hills and cool mountain air.',
    coordinates: [10.0889, 77.0595],
    pin: { x: 625, y: 330 },
    image: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/09/Munnar_-_Tea_Plantations.jpg/330px-Munnar_-_Tea_Plantations.jpg',
    imageAlt: 'Tea plantations in Munnar',
    imageCredit: 'Ingo Mehling',
    imageSource: 'https://commons.wikimedia.org/wiki/File:Munnar_-_Tea_Plantations.jpg',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    live: false,
  },
  {
    id: 'trivandrum',
    name: 'Trivandrum',
    description: 'Temple architecture and a lively coastal capital.',
    coordinates: [8.5241, 76.9366],
    pin: { x: 410, y: 670 },
    image: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a5/Padmanabhaswamy_Temple%2C_Thiruvananthapuram%2C_Kerala.jpg/330px-Padmanabhaswamy_Temple%2C_Thiruvananthapuram%2C_Kerala.jpg',
    imageAlt: 'Padmanabhaswamy Temple in Thiruvananthapuram',
    imageCredit: 'SpeakingArch',
    imageSource: 'https://commons.wikimedia.org/wiki/File:Padmanabhaswamy_Temple,_Thiruvananthapuram,_Kerala.jpg',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    live: false,
  },
  {
    id: 'varkala',
    name: 'Varkala',
    description: 'Clifftop views, beach days, and slow sunsets.',
    coordinates: [8.7379, 76.7163],
    pin: { x: 620, y: 545 },
    image: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/49/Varkala_Beach%2C_Varkala%2C_Kerala.jpg/330px-Varkala_Beach%2C_Varkala%2C_Kerala.jpg',
    imageAlt: 'Varkala Beach in Kerala',
    imageCredit: 'Devender Goyal',
    imageSource: 'https://commons.wikimedia.org/wiki/File:Varkala_Beach,_Varkala,_Kerala.jpg',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    live: false,
  },
  {
    id: 'wayanad',
    name: 'Wayanad',
    description: 'Forest trails, waterfalls, and green highlands.',
    coordinates: [11.6854, 76.132],
    pin: { x: 215, y: 155 },
    image: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/fd/Soochipara_Falls%2C_Wayanad_Kerala%2C_2013_%28Landscape%29.jpeg/330px-Soochipara_Falls%2C_Wayanad_Kerala%2C_2013_%28Landscape%29.jpeg',
    imageAlt: 'Soochipara Falls in Wayanad',
    imageCredit: 'Yjenith',
    imageSource: 'https://commons.wikimedia.org/wiki/File:Soochipara_Falls,_Wayanad_Kerala,_2013_(Landscape).jpeg',
    license: 'CC BY-SA 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0/',
    live: false,
  },
].map((location) => ({
  ...location,
  point: project(location.coordinates[1], location.coordinates[0]),
}))

function connectorPath(location) {
  const { point, pin } = location
  const direction = pin.x > point.x ? 1 : -1
  const endY = pin.y + 6
  return `M${point.x.toFixed(1)},${point.y.toFixed(1)} C${(point.x + direction * 34).toFixed(1)},${(point.y + 28).toFixed(1)} ${(pin.x - direction * 24).toFixed(1)},${(endY - 30).toFixed(1)} ${pin.x},${endY}`
}

export default function KeralaMap() {
  const [selectedLocation, setSelectedLocation] = useState(null)

  const openLocation = (location) => {
    if (location.live) {
      window.location.hash = `#/plan/${location.destinationId}`
      return
    }

    setSelectedLocation(location)
  }

  return (
    <>
      <SiteHeader />
      <main className="kerala-map-page" id="top">
        <div className="kerala-map-content">
          <a className="kerala-map-back" href="/#destinations">← All destinations</a>
          <header className="kerala-map-heading">
            <p className="kerala-map-eyebrow">EXPLORE GOD’S OWN COUNTRY</p>
            <h1>Find your <em>Kerala.</em></h1>
            <p>Pick a dangling photo pin to find the place that feels like your kind of journey.</p>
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
                <path className="kerala-outline-shadow" d={outlinePath} />
                <path className="kerala-outline" d={outlinePath} />
                <path className="kerala-outline-detail" d={outlinePath} />
                <text className="kerala-map-state-label" x="350" y="365">KERALA</text>
                <text className="kerala-map-state-subtitle" x="350" y="388">INDIA</text>
                {locations.map((location) => (
                  <g key={location.id}>
                    <path className="kerala-dangle-string" d={connectorPath(location)} />
                    <circle className="kerala-pin-anchor" cx={location.point.x} cy={location.point.y} r="5" />
                  </g>
                ))}
              </svg>

              {locations.map((location) => (
                <button
                  className={`kerala-photo-pin${location.live ? ' is-live' : ''}`}
                  key={location.id}
                  type="button"
                  style={{
                    '--pin-x': `${(location.pin.x / VIEWBOX_WIDTH) * 100}%`,
                    '--pin-y': `${(location.pin.y / VIEWBOX_HEIGHT) * 100}%`,
                  }}
                  onClick={() => openLocation(location)}
                  aria-label={`${location.name}: ${location.live ? 'Open destination planner' : 'Planner coming soon'}`}
                >
                  <span className="kerala-photo-pin-label">{location.name}</span>
                  <span className="kerala-photo-pin-head"><img src={location.image} alt="" /></span>
                  <span className="kerala-photo-pin-tail" aria-hidden="true" />
                </button>
              ))}

              {selectedLocation && (
                <div className="kerala-pin-preview" role="status" aria-live="polite">
                  <button
                    className="kerala-pin-preview-close"
                    type="button"
                    onClick={() => setSelectedLocation(null)}
                    aria-label="Close destination preview"
                  >
                    ×
                  </button>
                  <img src={selectedLocation.image} alt={selectedLocation.imageAlt} />
                  <span>
                    <strong>{selectedLocation.name}</strong>
                    <small>Planner coming soon</small>
                  </span>
                </div>
              )}
            </div>

            <aside className="kerala-map-sidebar">
              <p className="kerala-map-sidebar-label">PICK YOUR PLACE</p>
              <h2>Five ways to <em>find Kerala.</em></h2>
              <p className="kerala-map-hint">Kochi is ready to explore. More destination guides are on the way.</p>
              <div className="kerala-map-locations">
                {locations.map((location) => (
                  <button
                    className="kerala-map-location"
                    key={location.id}
                    type="button"
                    onClick={() => openLocation(location)}
                    aria-label={`${location.name}: ${location.live ? 'Open destination planner' : 'Planner coming soon'}`}
                  >
                    <img src={location.image} alt="" loading="lazy" />
                    <span className="kerala-map-location-copy">
                      <strong>{location.name}</strong>
                      <small>{location.live ? 'Explore destination' : 'Coming soon'}</small>
                    </span>
                    <span className={`kerala-map-location-dot${location.live ? ' is-live' : ''}`} aria-hidden="true" />
                  </button>
                ))}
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
