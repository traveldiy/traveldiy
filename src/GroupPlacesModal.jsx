import { useEffect, useRef, useState } from 'react'
import { Arrow } from './Icons'
import './PlaceDetailsModal.css'

export default function GroupPlacesModal({ title, places, onClose, onSelectPlace, selectedIds, onTogglePlace }) {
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
              <div
                role="button"
                tabIndex={0}
                key={place.id}
                className="group-place-item"
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    onClose()
                    onSelectPlace(place)
                  }
                }}
                onClick={(event) => {
                  event.preventDefault()
                  onClose()
                  onSelectPlace(place)
                }}
              >
                <div className="group-place-image">
                  {place.image ? <GroupPlaceImage src={place.image} alt={place.imageAlt} /> : <span className="group-place-placeholder">Photo coming soon</span>}
                </div>
                <div className="group-place-info">
                  <h3>{place.name}</h3>
                  <p className="group-place-category">{place.category}</p>
                  {place.duration && <p className="group-place-duration">{place.duration}</p>}
                  <button
                    type="button"
                    className={`group-place-add${isSelected ? ' is-added' : ''}`}
                    aria-pressed={isSelected}
                    onClick={(event) => {
                      event.stopPropagation()
                      onTogglePlace(place.id)
                    }}
                  >
                    {isSelected ? 'Added to your trip' : 'Add to my trip'}
                    <span aria-hidden="true">{isSelected ? '✓' : '+'}</span>
                  </button>
                </div>
                <span className="group-place-arrow"><Arrow diagonal /></span>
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
