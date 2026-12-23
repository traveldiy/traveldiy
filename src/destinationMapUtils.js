export function mappedDestinationPlaces(places) {
  return places.filter((place) => !place.locationPending &&
    Number.isFinite(place.lat) && Math.abs(place.lat) <= 90 &&
    Number.isFinite(place.lng) && Math.abs(place.lng) <= 180)
}

export function destinationSketch(geometry, places) {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
  const rings = polygons.flat()
  const coordinates = [...rings.flat(), ...places.map(({ lng, lat }) => [lng, lat])]
  const lngs = coordinates.map(([lng]) => lng)
  const lats = coordinates.map(([, lat]) => lat)
  const minLng = Math.min(...lngs)
  const maxLng = Math.max(...lngs)
  const minLat = Math.min(...lats)
  const maxLat = Math.max(...lats)
  const scale = Math.min(640 / (maxLng - minLng || 1), 460 / (maxLat - minLat || 1))
  const project = ([lng, lat]) => ({
    x: 400 + (lng - (minLng + maxLng) / 2) * scale,
    y: 300 - (lat - (minLat + maxLat) / 2) * scale,
  })

  const paths = rings.map((ring) => ring.map((coordinate, index) => {
    const point = project(coordinate)
    return `${index ? 'L' : 'M'}${point.x.toFixed(1)},${point.y.toFixed(1)}`
  }).join(' ') + ' Z')

  const placed = []
  const minimumSeparation = 125
  const pins = places.map((place) => {
    const point = project([place.lng, place.lat])
    let pin = null
    for (let radius = 0; radius <= 1000 && !pin; radius += 20) {
      const candidates = radius === 0 ? 1 : 48
      for (let angle = 0; angle < candidates; angle += 1) {
        const theta = angle * 2 * Math.PI / candidates
        const candidate = { x: point.x + radius * Math.cos(theta), y: point.y + radius * Math.sin(theta) }
        if (candidate.x < 45 || candidate.x > 755 || candidate.y < 45 || candidate.y > 555) continue
        if (placed.some((other) => Math.hypot(candidate.x - other.x, candidate.y - other.y) < minimumSeparation)) continue
        pin = candidate
        break
      }
    }
    if (pin) placed.push(pin)
    return { place, point, pin }
  })

  return { paths, pins }
}
