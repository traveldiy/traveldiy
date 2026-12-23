import { useEffect, useRef, useState } from 'react'
import { Arrow } from './Icons'
import PhotoCredit from './PhotoCredit'
import './PlaceDetailsModal.css'

export default function GroupPlacesModal({
  title,
  places,
  onClose,
  onSelectPlace,
  selectedIds,
  onTogglePlace,
  addLabel = 'Add to my trip',
  selectedLabel = 'Added to your trip',
}) {
  const dialog = useRef(null)

  useEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.showModal()
  }, [])

  return (
    <dialog
      ref={dialog}
      className="place-details group-places-dialog"
      aria-labelledby="group-places-title"
      onCancel={(event) => { event.preventDefault(); onClose() }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="place-details-inner group-places-inner">
        <div className="group-places-header">
          <button type="button" className="place-details-close" aria-label="Close" onClick={onClose}>×</button>
          <h2 id="group-places-title">{title}</h2>
          <p className="group-places-count">{places.length} place{places.length !== 1 ? 's' : ''}</p>
        </div>
        <div className="group-places-list">
          {places.map((place) => {
            const isSelected = selectedIds.includes(place.id)
            return (
              <div className="group-place-item" key={place.id}>
                <button
                  type="button"
                  className="group-place-details"
                  onClick={() => {
                    onClose()
                    onSelectPlace(place)
                  }}
                >
                  <div className="group-place-image">
                    {place.image ? <GroupPlaceImage src={place.image} alt={place.imageAlt} /> : <span className="group-place-placeholder">Photo coming soon</span>}
                  </div>
                  <span className="group-place-info">
                    <strong>{place.name}</strong>
                    <span className="group-place-category">{place.category}</span>
                    {place.duration && <span className="group-place-duration">{place.duration}</span>}
                    {place.locationPending && <span>Map location pending</span>}
                  </span>
                  <span className="group-place-arrow"><Arrow diagonal /></span>
                </button>
                {place.imageCredit && <small className="group-place-credit"><PhotoCredit credit={place.imageCredit} /></small>}
                <button
                  type="button"
                  className={`group-place-add${isSelected ? ' is-added' : ''}`}
                  aria-pressed={isSelected}
                  disabled={place.locationPending}
                  onClick={() => onTogglePlace(place.id)}
                >
                  {place.locationPending ? 'Location needed before planning' : isSelected ? selectedLabel : addLabel}
                  {!place.locationPending && <span aria-hidden="true">{isSelected ? '✓' : '+'}</span>}
                </button>
              </div>
            )
          })}
          <p className="place-details-note group-places-note">Tap a place to see more details.</p>
        </div>
        <div className="group-places-footer">
          <button type="button" className="group-places-done" onClick={onClose}>Done</button>
        </div>
      </div>
    </dialog>
  )
}

function GroupPlaceImage({ src, alt }) {
  const [failed, setFailed] = useState(false)
  if (failed) return <span className="group-place-placeholder">Photo coming soon</span>
  return (
    <img src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} />
  )
}
