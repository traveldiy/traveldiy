import { useEffect, useRef, useState } from 'react'
import { Star } from './Icons'
import WeatherBackdrop from './WeatherBackdrop'
import { weatherIcons } from './weather'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import './Itinerary.css'

const photoCache = new Map()

function dateAtOffset(date, offset) {
  const result = new Date(`${date}T00:00:00Z`)
  result.setUTCDate(result.getUTCDate() + offset)
  return result.toISOString().slice(0, 10)
}

function usePlacePhotos(destinationId, place) {
  const key = `${destinationId}:${place.id}`
  const [photos, setPhotos] = useState(() => photoCache.get(key) || null)

  useEffect(() => {
    if (photoCache.has(key)) return undefined
    const controller = new AbortController()
    fetch(`/api/place-photos?destinationId=${encodeURIComponent(destinationId)}&placeId=${encodeURIComponent(place.id)}`, { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error('photos'))))
      .then((data) => { photoCache.set(key, data.photos); setPhotos(data.photos) })
      .catch((error) => { if (error.name !== 'AbortError') setPhotos([]) })
    return () => controller.abort()
  }, [key, destinationId, place.id])

  if (photos?.length) return photos
  if (place.image && place.imageCredit) {
    return [{ url: place.image, alt: place.imageAlt, author: place.imageCredit.author, source: place.imageCredit.source, license: place.imageCredit.license, licenseUrl: place.imageCredit.licenseUrl }]
  }
  return []
}

function PhotoCarousel({ destinationId, place }) {
  const photos = usePlacePhotos(destinationId, place)
  const track = useRef(null)
  const [broken, setBroken] = useState(() => new Set())
  const visible = photos.filter((photo) => !broken.has(photo.url))

  if (!visible.length) return <div className="stop-photos stop-photos--empty">No photo available for this place</div>

  const scroll = (direction) => track.current?.scrollBy({ left: direction * track.current.clientWidth * 0.9, behavior: 'smooth' })

  return (
    <div className="stop-photos">
      <ul className="stop-photo-track" ref={track} aria-label={`Photos of ${place.name}`} tabIndex={0}>
        {visible.map((photo) => (
          <li key={photo.url}>
            <img src={photo.url} alt={photo.alt || place.name} loading="lazy" onError={() => setBroken((current) => new Set(current).add(photo.url))} />
            <small>
              Photo: <a href={photo.source} target="_blank" rel="noreferrer">{photo.author}</a>
              {photo.licenseUrl ? <> · <a href={photo.licenseUrl} target="_blank" rel="noreferrer">{photo.license}</a></> : ` · ${photo.license}`}
            </small>
          </li>
        ))}
      </ul>
      {visible.length > 1 && (
        <>
          <button type="button" className="stop-photo-nav stop-photo-nav--prev" onClick={() => scroll(-1)} aria-label="Previous photo">‹</button>
          <button type="button" className="stop-photo-nav stop-photo-nav--next" onClick={() => scroll(1)} aria-label="Next photo">›</button>
        </>
      )}
    </div>
  )
}

async function roadGeometry(points, signal) {
  const coords = points.map((point) => `${point.lng},${point.lat}`).join(';')
  const response = await fetch(`https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson`, { signal })
  if (!response.ok) throw new Error('route')
  const data = await response.json()
  const line = data.routes?.[0]?.geometry?.coordinates
  if (!line?.length) throw new Error('route')
  return { line: line.map(([lng, lat]) => [lat, lng]), legs: (data.routes[0].legs || []).map((leg) => leg.distance) }
}

function straightMeters([lat1, lng1], [lat2, lng2]) {
  const rad = Math.PI / 180
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lng2 - lng1) * rad) / 2) ** 2
  return 12742000 * Math.asin(Math.sqrt(a))
}

function formatDistance(meters) {
  return meters < 950 ? `${Math.max(10, Math.round(meters / 10) * 10)} m` : `${(meters / 1000).toFixed(meters < 10000 ? 1 : 0)} km`
}

export function DayMap({ places, start, end, driving }) {
  const container = useRef(null)

  useEffect(() => {
    if (!container.current || (!places.length && !start && !end)) return undefined
    const map = L.map(container.current, { scrollWheelZoom: false, zoomControl: false, attributionControl: false })
    L.control.zoom({ position: 'bottomright' }).addTo(map)
    L.control.attribution({ prefix: false, position: 'bottomleft' }).addTo(map)
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 16,
      attribution: 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ',
    }).addTo(map)

    const route = [...(start ? [start] : []), ...places, ...(end ? [end] : [])]
    const latLngs = route.map((point) => [point.lat, point.lng])
    const escape = (text) => text.replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char])
    const label = (text) => `<span class="stop-label">${escape(text)}</span>`

    places.forEach((place, index) => {
      L.marker([place.lat, place.lng], {
        icon: L.divIcon({ className: 'stop-marker', html: `<b>${index + 1}</b>${label(place.name.replace(/\s*\(.*?\)/g, ''))}`, iconSize: [22, 22], iconAnchor: [11, 11] }),
        title: place.name,
      }).addTo(map)
    })
    const stayPoints = [start, end].filter(Boolean)
    const uniqueStays = stayPoints.filter((point, index) => stayPoints.findIndex((other) => other.lat === point.lat && other.lng === point.lng) === index)
    uniqueStays.forEach((stay) => {
      const isStart = start && start.lat === stay.lat && start.lng === stay.lng
      const isEnd = end && end.lat === stay.lat && end.lng === stay.lng
      const pointLabel = stay.kind ? (isStart && isEnd ? 'start/end' : isEnd ? 'end' : 'start') : 'stay'
      L.marker([stay.lat, stay.lng], {
        icon: L.divIcon({ className: 'stop-marker stop-marker--stay', html: `<b>${stay.kind ? (isEnd && !isStart ? 'B' : 'A') : '⌂'}</b>${label(`${stay.name} (${pointLabel})`)}`, iconSize: [26, 26], iconAnchor: [13, 13] }),
        title: stay.name,
        zIndexOffset: 500,
      }).addTo(map)
    })
    map.fitBounds(L.latLngBounds(latLngs).pad(0.3), { maxZoom: 16 })

    const style = { color: '#2f6f4f', weight: 3, opacity: 0.85, lineCap: 'round', lineJoin: 'round' }
    const straight = L.polyline(latLngs, { ...style, dashArray: '2 7' }).addTo(map)
    const distanceLayer = L.layerGroup().addTo(map)
    const drawDistances = (meters, approximate) => {
      distanceLayer.clearLayers()
      meters.forEach((distance, index) => {
        const from = latLngs[index]
        const to = latLngs[index + 1]
        L.marker([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], {
          icon: L.divIcon({ className: 'leg-distance', html: `<span>${approximate ? '~' : ''}${formatDistance(distance)}</span>`, iconSize: [0, 0] }),
          interactive: false,
          keyboard: false,
        }).addTo(distanceLayer)
      })
    }
    drawDistances(latLngs.slice(1).map((point, index) => straightMeters(latLngs[index], point)), true)
    const controller = new AbortController()
    if (driving && route.length > 1) {
      roadGeometry(route, controller.signal)
        .then(({ line, legs }) => {
          straight.remove()
          L.polyline(line, style).addTo(map)
          if (legs.length === latLngs.length - 1) drawDistances(legs, false)
        })
        .catch(() => {})
    }
    return () => { controller.abort(); map.remove() }
  }, [places, start, end, driving])

  const label = `Map of the day’s route${start ? `, starting at ${start.name}` : ''}${end ? `, ending at ${end.name}` : ''}`
  return <div className="day-map" ref={container} role="img" aria-label={label} />
}

export default function Itinerary({
  destination,
  draft,
  startTime,
  driving,
  aiExtra,
  nightStays = [],
  dietLabel,
  weatherByDate,
  tripStartDate,
  weatherCoverageLimited = false,
  perNightStays = false,
  renderNightStay,
  onEditPlaces,
  onOpenPlace,
}) {
  return (
    <div className="itinerary" id="itinerary-draft" aria-live="polite">
      <div className="planner-section-heading">
        <p className="eyebrow"><span><Star /></span> YOUR ITINERARY</p>
        <h2>Your trip to <em>{destination.name}.</em></h2>
        {aiExtra?.summary && <p>{aiExtra.summary}</p>}
      </div>
      <div className="itinerary-toolbar">
        <span>Food: {dietLabel}</span>
        <button type="button" onClick={onEditPlaces}>✎ Modify itinerary</button>
      </div>
      <p className="draft-disclaimer">
        {aiExtra
          ? 'Generated by AI from your selected places. Times and tips are suggestions—confirm opening hours, performance times, and prices locally. Photos come from Wikimedia Commons; routes come from OpenStreetMap data.'
          : 'Stops are arranged in your chosen order. Photos come from Wikimedia Commons; routes come from OpenStreetMap data.'}
      </p>
      {weatherByDate?.size > 0 && (
        <p className="itinerary-weather-note">
          Daily weather backdrops by <a href="https://www.foreca.com/" target="_blank" rel="noreferrer">Foreca</a> for your trip dates.
          {weatherCoverageLimited && ' Forecasts are limited to 14 days ahead.'}
        </p>
      )}

      {draft.map((day, index) => {
        const dayStart = day.arrivalPoint || (perNightStays
          ? (index > 0 ? nightStays[index - 1] : null)
          : (nightStays.length ? nightStays[Math.min(Math.max(index - 1, 0), nightStays.length - 1)] : null))
        const dayEnd = day.endPoint || (perNightStays
          ? (index < draft.length - 1 ? nightStays[index] : null)
          : (nightStays.length ? nightStays[Math.min(index, nightStays.length - 1)] : null))
        const regionId = day.places.map((place) => place.regionId).find(Boolean) || destination.id
        const dayWeather = tripStartDate && weatherByDate?.get(`${regionId}:${dateAtOffset(tripStartDate, index)}`)
        return (
        <section
          className={`itinerary-day${dayWeather ? ' has-day-weather' : ''}`}
          data-background-tone="dark"
          key={`${day.label}-${index}`}
        >
          {dayWeather && <WeatherBackdrop condition={dayWeather.condition} />}
          <header className="draft-day-heading">
            <div className="itinerary-day-title">
              <span>DAY {String(index + 1).padStart(2, '0')}</span>
              <strong>{day.label}{day.theme ? ` · ${day.theme}` : ''}</strong>
            </div>
            {dayWeather && (
              <span className="itinerary-day-weather">
                <span aria-hidden="true">{weatherIcons[dayWeather.condition]}</span>
                {dayWeather.label} · {dayWeather.low}–{dayWeather.high}°C
              </span>
            )}
          </header>
            {day.travelNote && <p className="day-travel-note">{day.travelNote}</p>}
            {day.overnightArea && !day.endPoint && (!perNightStays || index < draft.length - 1) && <p className="day-overnight-note">{perNightStays ? 'Suggested overnight area: ' : 'Overnight around '}<strong>{day.overnightArea}</strong></p>}
          {(day.places.length || dayStart || dayEnd) ? (
            <>
              <DayMap places={day.places} start={dayStart} end={dayEnd} driving={driving} />
              {(dayStart || dayEnd) && <p className="day-stay-note">{dayStart && <>Starts at <strong>{dayStart.name}</strong>{day.arrivalPoint?.time && ` · arrival ${day.arrivalPoint.time}`}</>}{dayEnd && <>{dayStart && ' · '}Ends at <strong>{dayEnd.name}</strong>{day.endPoint?.time && ` by ${day.endPoint.time}`}</>}</p>}
              <ol className="itinerary-stops">
                {day.places.map((place, placeIndex) => (
                  <li key={place.id}>
                    <span className="stop-number" aria-hidden="true">{placeIndex + 1}</span>
                    <div className="stop-body" onClick={(event) => {
                      if (!event.target.closest('button, a')) onOpenPlace(place)
                    }}>
                      <div className="stop-heading">
                        <h3><button type="button" className="place-detail-link" onClick={() => onOpenPlace(place)}>{place.name}</button></h3>
                        <span className="draft-time">{day.stopInfo?.[place.id]?.startTime || (placeIndex === 0 ? startTime : 'Next stop')} · {place.duration}</span>
                      </div>
                      <PhotoCarousel destinationId={destination.id} place={place} />
                      {day.stopInfo?.[place.id]?.tip && <p className="ai-tip">{day.stopInfo[place.id].tip}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            </>
          ) : (
            <p className="draft-empty">
              {day.travelNote ? 'Travel-only day. Follow the transfer notes above and confirm your travel times.' : 'No stops on this day.'}
            </p>
          )}
          {renderNightStay && index < draft.length - 1 && renderNightStay(day, index)}
        </section>
        )
      })}

      {aiExtra?.tips.length > 0 && (
        <ul className="ai-tips">
          {aiExtra.tips.map((tip) => <li key={tip}>{tip}</li>)}
        </ul>
      )}
    </div>
  )
}
