import { useMemo } from 'react'
import outlines from './destinationOutlines.json'
import { destinationSketch, mappedDestinationPlaces } from './destinationMapUtils'
import { connectorPath } from './mapConnector'
import PhotoCredit from './PhotoCredit'
import './DestinationMap.css'

const outlineLabels = {
  kochi: 'Kochi city',
  munnar: 'Devikulam area',
  bali: 'Bali',
  alappuzha: 'Alappuzha district',
  trivandrum: 'Thiruvananthapuram district',
  varkala: 'Thiruvananthapuram district',
  wayanad: 'Wayanad district',
}

export default function DestinationMap({ destination, areaId, onOpenPlace }) {
  const places = useMemo(() => mappedDestinationPlaces(destination.places), [destination.places])
  const outlineId = areaId || destination.id
  const geometry = outlines[outlineId]
  const sketch = useMemo(() => geometry ? destinationSketch(geometry, places) : null, [geometry, places])
  const pendingCount = destination.places.length - places.length

  return (
    <section className="destination-map-panel" aria-label={`${destination.name} places map`}>
      <div className="destination-map-heading">
        <div>
          <span>EXPLORE THE MAP</span>
          <h2>{destination.name}, at a glance.</h2>
        </div>
        <span className="destination-map-count">{places.length} mapped</span>
      </div>
      <p className="destination-map-hint">Choose a pin to explore a place. Dotted lines connect moved pins to their approximate locations.</p>
      {sketch ? (
        <div className="destination-sketch">
          <svg viewBox="0 0 800 600" aria-hidden="true">
            {sketch.paths.map((path, index) => <path className="destination-sketch-outline" d={path} key={index} />)}
            {sketch.pins.filter(({ point, pin }) => pin && (pin.x !== point.x || pin.y !== point.y)).map(({ place, point, pin }) => (
              <g key={place.id}>
                <path className="destination-sketch-line" d={connectorPath({ point, pin })} />
                <circle className="destination-sketch-anchor" cx={point.x} cy={point.y} r="4" />
              </g>
            ))}
          </svg>
          {sketch.pins.map(({ place, pin }, index) => pin && (
            <button
              className="destination-sketch-pin"
              type="button"
              key={place.id}
              style={{ left: `${pin.x / 8}%`, top: `${pin.y / 6}%` }}
              aria-label={`Open ${place.name}`}
              title={place.name}
              onClick={() => onOpenPlace(place)}
            >
              {place.image && <img src={place.image} alt="" loading="lazy" />}
              <span>{index + 1}</span>
            </button>
          ))}
          <span className="destination-sketch-boundary">{outlineLabels[outlineId]} outline</span>
        </div>
      ) : <p className="destination-map-status">An outline map is not available for this destination yet.</p>}
      {sketch?.pins.some(({ pin }) => !pin) && <p className="destination-map-status">Some places are shown in the list below to keep the map clear.</p>}
      {pendingCount > 0 && <p className="destination-map-status">{pendingCount} {pendingCount === 1 ? 'place is' : 'places are'} awaiting map locations.</p>}
      {places.length > 0 && (
        <details className="destination-map-list">
          <summary>View all {places.length} mapped places</summary>
          <ol>
            {places.map((place) => (
              <li key={place.id}><button type="button" onClick={() => onOpenPlace(place)}>{place.name}</button></li>
            ))}
          </ol>
        </details>
      )}
      {sketch && <p className="destination-map-credit">Outline: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a> · simplified</p>}
      {places.some((place) => place.imageCredit) && (
        <details className="destination-map-credit">
          <summary>Pin photo credits</summary>
          {places.filter((place) => place.imageCredit).map((place) => (
            <p key={place.id}>{place.name}: <PhotoCredit credit={place.imageCredit} /></p>
          ))}
        </details>
      )}
    </section>
  )
}
