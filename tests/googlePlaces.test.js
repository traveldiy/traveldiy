import assert from 'node:assert/strict'
import test from 'node:test'
import { fetchNearbyRestaurants, normalizeGoogleRestaurants, restaurantQueryForDiet } from '../server/googlePlaces.js'

test('maps each food preference to a restaurant search query', () => {
  assert.equal(restaurantQueryForDiet('ANY'), 'restaurants')
  assert.equal(restaurantQueryForDiet('VEGETARIAN'), 'vegetarian restaurants')
  assert.equal(restaurantQueryForDiet('PURE_VEGETARIAN'), 'pure vegetarian restaurants')
  assert.equal(restaurantQueryForDiet('VEGAN'), 'vegan restaurants')
  assert.throws(() => restaurantQueryForDiet('INVALID'), /Food preference is not valid/)
})

test('returns the three highest-rated valid Google Places results', () => {
  const places = [
    { id: 'a', displayName: { text: 'Good' }, formattedAddress: 'Address A', rating: 4.7, userRatingCount: 90, googleMapsUri: 'https://maps.google.com/?cid=1' },
    { id: 'b', displayName: { text: 'Best' }, formattedAddress: 'Address B', rating: 4.9, userRatingCount: 20, googleMapsUri: 'https://www.google.com/maps/place/2' },
    { id: 'c', displayName: { text: 'Popular' }, formattedAddress: 'Address C', rating: 4.7, userRatingCount: 120, googleMapsUri: 'https://www.google.com/maps/place/3' },
    { id: 'd', displayName: { text: 'Unrated' }, formattedAddress: 'Address D', userRatingCount: 4, googleMapsUri: 'https://www.google.com/maps/place/4' },
    { id: 'e', displayName: { text: 'Not Google' }, formattedAddress: 'Address E', rating: 5, userRatingCount: 100, googleMapsUri: 'https://example.com/place/5' },
    { id: 'f', displayName: { text: 'Fourth' }, formattedAddress: 'Address F', rating: 4.5, userRatingCount: 80, googleMapsUri: 'https://www.google.com/maps/place/6' },
  ]

  assert.deepEqual(normalizeGoogleRestaurants({ places }).map(({ id }) => id), ['b', 'c', 'a'])
})

test('sends a location-biased search with the server-only key and returns ranked results', async () => {
  let request
  const restaurants = await fetchNearbyRestaurants({
    latitude: 9.9312,
    longitude: 76.2673,
    dietPreference: 'VEGAN',
    apiKey: 'server-test-key',
    fetchImpl: async (url, options) => {
      request = { url, ...options }
      return {
        ok: true,
        json: async () => ({
          places: [{
            id: 'vegan-cafe',
            displayName: { text: 'Vegan Cafe' },
            formattedAddress: 'Kochi',
            rating: 4.8,
            userRatingCount: 70,
            googleMapsUri: 'https://www.google.com/maps/place/vegan-cafe',
          }],
        }),
      }
    },
  })

  assert.equal(request.url, 'https://places.googleapis.com/v1/places:searchText')
  assert.equal(request.headers['X-Goog-Api-Key'], 'server-test-key')
  assert.match(request.headers['X-Goog-FieldMask'], /places\.rating/)
  assert.deepEqual(JSON.parse(request.body), {
    textQuery: 'vegan restaurants',
    pageSize: 20,
    locationBias: {
      circle: { center: { latitude: 9.9312, longitude: 76.2673 }, radius: 5000 },
    },
  })
  assert.equal(restaurants[0].name, 'Vegan Cafe')
})
