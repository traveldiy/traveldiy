import { useEffect, useRef, useState } from 'react'
import { doc, getDoc } from 'firebase/firestore'
import { getDownloadURL, ref } from 'firebase/storage'
import { db, storage } from './firebase'
import PhotoCredit from './PhotoCredit'
import './PlaceDetailsModal.css'

export default function PlaceDetailsModal({ destinationId, place, onClose }) {
  const dialog = useRef(null)
  const [result, setResult] = useState({ loading: !place.details, details: place.details || null, error: '' })

  useEffect(() => {
    const element = dialog.current
    if (!element.open) element.showModal()
  }, [])

  useEffect(() => {
    if (place.details) {
      setResult({ loading: false, details: place.details, error: '' })
      return undefined
    }
    let active = true
    async function loadDetails() {
      try {
        if (!db) throw new Error('Firebase is not configured.')
        const snapshot = await getDoc(doc(db, 'destinations', destinationId, 'placeDetails', place.id))
        if (active) setResult({ loading: false, details: snapshot.exists() ? snapshot.data() : null, error: '' })
      } catch (error) {
        console.error('Could not load place details', error)
        if (active) setResult({ loading: false, details: null, error: 'Could not load place details. Please try again later.' })
      }
    }
    loadDetails()
    return () => { active = false }
  }, [destinationId, place.id, place.details])

  const { details, loading, error } = result
  return (
    <dialog ref={dialog} className="place-details" aria-labelledby="place-details-title" onCancel={(event) => { event.preventDefault(); onClose() }} onClick={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <div className="place-details-inner">
        <button type="button" className="place-details-close" aria-label="Close place details" onClick={onClose}>×</button>
        <h2 id="place-details-title">{details?.title || place.name}</h2>
        {place.mapsUrl && <p><a href={place.mapsUrl} target="_blank" rel="noreferrer">View location on Google Maps</a></p>}
        {place.locationPending && <p role="status">Map location pending. This place cannot be added to an itinerary yet.</p>}
        {loading && <p role="status">Loading place details…</p>}
        {error && <p role="alert">{error}</p>}
        {!loading && !error && !details && <p>More details are not available yet.</p>}
        {details && (
          <>
            {details.description && <p>{details.description}</p>}
            {details.duration && <p>Recommended time: {details.duration}</p>}
            {place.details && place.image && place.imageCredit && (
              <figure className="place-details-curated-photo">
                <img src={place.image} alt={place.imageAlt} loading="lazy" />
                <figcaption><PhotoCredit credit={place.imageCredit} /></figcaption>
              </figure>
            )}
            {details.images?.length > 0 && (
              <div className="place-details-images" aria-label="Place photos">
                {details.images.map((image) => <PlacePhoto key={image.path} image={image} />)}
              </div>
            )}
            {details.highlights && <DetailList title="Highlights" items={details.highlights} />}
            {details.cost && <section><h3>Expected cost</h3><p>{details.cost}</p></section>}
            {details.sections?.map((section) => (
              <section key={section.title}>
                <h3>{section.title}</h3>
                {section.text && <p>{section.text}</p>}
                {section.items && <ul>{section.items.map((item) => <li key={item}>{item}</li>)}</ul>}
              </section>
            ))}
            {details.nearby && <DetailList title="Nearby attractions" items={details.nearby} />}
            {details.tip && <section><h3>TravelDIY tip</h3><p>{details.tip}</p></section>}
            {(details.cost || details.sections?.length > 0) && <p className="place-details-note">Prices and schedules are approximate; confirm locally before visiting.</p>}
            {details.video && (
              <section>
                <h3>Watch the video</h3>
                <iframe className="place-details-video" title={`Video: ${details.title || place.name}`} src={`https://www.youtube-nocookie.com/embed/${details.video}`} loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen />
                <a href={`https://www.youtube.com/watch?v=${details.video}`} target="_blank" rel="noreferrer">Watch on YouTube</a>
              </section>
            )}
            {details.additionalVideos?.length > 0 && (
              <section>
                <h3>More videos</h3>
                <ul>{details.additionalVideos.map((video) => <li key={video}><a href={`https://www.youtube.com/watch?v=${encodeURIComponent(video)}`} target="_blank" rel="noreferrer">Watch on YouTube</a></li>)}</ul>
              </section>
            )}
          </>
        )}
      </div>
    </dialog>
  )
}

function PlacePhoto({ image }) {
  const [state, setState] = useState({ url: '', error: false })
  useEffect(() => {
    let active = true
    if (!storage) {
      return undefined
    }
    getDownloadURL(ref(storage, image.path))
      .then((url) => { if (active) setState({ url, error: false }) })
      .catch((error) => {
        console.error('Could not load place photo', error)
        if (active) setState({ url: '', error: true })
      })
    return () => { active = false }
  }, [image.path])
  if (state.error || !storage) return <p>Photo unavailable.</p>
  if (!state.url) return <p role="status">Loading photo…</p>
  return <img src={state.url} alt={image.alt} loading="lazy" onError={() => setState({ url: '', error: true })} />
}

function DetailList({ title, items }) {
  return <section><h3>{title}</h3><ul>{items.map((item) => <li key={item}>{item}</li>)}</ul></section>
}
