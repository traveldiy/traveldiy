const RESTAURANT_QUERY_BY_DIET = Object.freeze({
  ANY: 'restaurants',
  VEGETARIAN: 'vegetarian restaurants',
  PURE_VEGETARIAN: 'pure vegetarian restaurants',
  VEGAN: 'vegan restaurants',
})

const PLACE_FIELD_MASK = 'places.id,places.displayName,places.formattedAddress,places.rating,places.userRatingCount,places.googleMapsUri'

export function restaurantQueryForDiet(dietPreference) {
  const query = RESTAURANT_QUERY_BY_DIET[dietPreference]
  if (!query) throw new Error('Food preference is not valid.')
  return query
}

function isGoogleMapsUri(value) {
  if (typeof value !== 'string') return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && (url.hostname === 'google.com' || url.hostname.endsWith('.google.com'))
  } catch {
    return false
  }
}

export function normalizeGoogleRestaurants(payload) {
  if (!Array.isArray(payload?.places)) return []
  return payload.places
    .map((place) => ({
      id: place?.id,
      name: typeof place?.displayName?.text === 'string' ? place.displayName.text.trim() : '',
      address: typeof place?.formattedAddress === 'string' ? place.formattedAddress.trim() : '',
      rating: place?.rating,
      userRatingCount: place?.userRatingCount,
      mapsUri: place?.googleMapsUri,
    }))
    .filter((place) => place.id && place.name && Number.isFinite(place.rating) &&
      place.rating >= 0 && place.rating <= 5 && Number.isInteger(place.userRatingCount) &&
      place.userRatingCount >= 0 && isGoogleMapsUri(place.mapsUri))
    .sort((a, b) => b.rating - a.rating || b.userRatingCount - a.userRatingCount)
    .slice(0, 3)
}

export async function fetchNearbyRestaurants({
  latitude,
  longitude,
  dietPreference,
  apiKey = process.env.GOOGLE_PLACES_API_KEY,
  fetchImpl = fetch,
}) {
  if (!apiKey) throw new Error('Google Places API key is not configured.')

  const response = await fetchImpl('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask': PLACE_FIELD_MASK,
    },
    body: JSON.stringify({
      textQuery: restaurantQueryForDiet(dietPreference),
      pageSize: 20,
      locationBias: {
        circle: {
          center: { latitude, longitude },
          radius: 5000,
        },
      },
    }),
    signal: AbortSignal.timeout(10_000),
  })

  if (!response.ok) throw new Error(`Google Places API returned ${response.status}.`)
  return normalizeGoogleRestaurants(await response.json())
}
