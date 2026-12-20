const kinds = new Set(['airport', 'station', 'bus', 'ferry', 'landmark'])
const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/

export function normalizeArrivalPoint(value) {
  if (!value || typeof value !== 'object' ||
    typeof value.name !== 'string' || !value.name.trim() || value.name.length > 120 ||
    !Number.isFinite(value.lat) || value.lat < 8 || value.lat > 12.9 ||
    !Number.isFinite(value.lng) || value.lng < 74.5 || value.lng > 77.5 ||
    !kinds.has(value.kind) || typeof value.time !== 'string' ||
    (value.time && !timePattern.test(value.time))) return null
  return { name: value.name.trim(), lat: value.lat, lng: value.lng, kind: value.kind, time: value.time }
}
