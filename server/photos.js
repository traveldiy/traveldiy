import { destinations } from '../src/destinations.js'

const TTL_MS = 24 * 60 * 60 * 1000
const cache = new Map()

const stripHtml = (value = '') => value.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').trim()

function toPhoto(page) {
  const info = page.imageinfo?.[0]
  const meta = info?.extmetadata
  if (!info || !/^image\/jpeg$/.test(info.mime) || (info.width || 0) < 800) return null
  return {
    url: info.thumburl || info.url,
    alt: stripHtml(meta?.ObjectName?.value) || page.title.replace(/^File:/, '').replace(/\.\w+$/, ''),
    author: stripHtml(meta?.Artist?.value).slice(0, 60) || 'Wikimedia Commons contributor',
    source: info.descriptionurl,
    license: stripHtml(meta?.LicenseShortName?.value) || 'See source',
    licenseUrl: meta?.LicenseUrl?.value,
  }
}

async function searchCommons(query) {
  const url = new URL('https://commons.wikimedia.org/w/api.php')
  url.search = new URLSearchParams({
    action: 'query', format: 'json', generator: 'search', gsrnamespace: '6', gsrlimit: '12', gsrsearch: query,
    prop: 'imageinfo', iiprop: 'url|mime|size|extmetadata', iiurlwidth: '900', origin: '*',
  })
  const response = await fetch(url, { headers: { 'User-Agent': 'TravelDIY/0.1 (personal trip planner)' }, signal: AbortSignal.timeout(10_000) })
  if (!response.ok) throw new Error(`Commons ${response.status}`)
  const pages = Object.values((await response.json()).query?.pages || {}).sort((a, b) => a.index - b.index)
  return pages.map(toPhoto).filter(Boolean)
}

export async function placePhotos(destinationId, placeId) {
  const destination = destinations.find((item) => item.id === destinationId)
  const place = destination?.places.find((item) => item.id === placeId)
  if (!place) return null
  const key = `${destinationId}:${placeId}`
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < TTL_MS) return hit.photos

  const curated = place.image && place.imageCredit ? [{
    url: place.image, alt: place.imageAlt, author: place.imageCredit.author, source: place.imageCredit.source,
    license: place.imageCredit.license, licenseUrl: place.imageCredit.licenseUrl,
    ...(place.imageCredit.caption ? { caption: place.imageCredit.caption } : {}),
  }] : []
  if (place.curatedPhotosOnly) return curated
  let found = []
  try {
    found = await searchCommons(`${place.name.replace(/\(.*?\)/g, '')} ${destination.name}`)
  } catch (error) {
    console.error('Photo lookup failed', error.message)
    return curated
  }
  const seen = new Set()
  const photos = [...curated, ...found].filter((photo) => !seen.has(photo.source) && seen.add(photo.source)).slice(0, 5)
  cache.set(key, { at: Date.now(), photos })
  return photos
}
