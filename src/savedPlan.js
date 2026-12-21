export function serializePlan(draft, aiExtra) {
  if (!aiExtra) return null
  return {
    summary: aiExtra.summary,
    tips: aiExtra.tips,
    days: draft.map((day) => ({
      theme: day.theme || '',
      overnightArea: day.overnightArea || '',
      stops: day.places.map((place) => ({
        placeId: place.id,
        startTime: day.stopInfo?.[place.id]?.startTime || '',
        tip: day.stopInfo?.[place.id]?.tip || '',
      })),
    })),
  }
}

// Returns null when the stored plan is missing or does not match the trip's places.
export function restorePlan(plan, places, labelFor) {
  if (!plan || typeof plan.summary !== 'string' || !Array.isArray(plan.tips) || !Array.isArray(plan.days) || !plan.days.length) return null
  const byId = new Map(places.map((place) => [place.id, place]))
  const text = (value) => (typeof value === 'string' ? value : '')
  const days = []
  for (const [index, day] of plan.days.entries()) {
    if (!Array.isArray(day?.stops) || day.stops.some((stop) => !byId.has(stop?.placeId))) return null
    days.push({
      label: labelFor(index),
      theme: text(day.theme),
      overnightArea: text(day.overnightArea),
      places: day.stops.map((stop) => byId.get(stop.placeId)),
      stopInfo: Object.fromEntries(day.stops.map((stop) => [stop.placeId, { startTime: text(stop.startTime), tip: text(stop.tip) }])),
    })
  }
  return { draft: days, aiExtra: { summary: plan.summary, tips: plan.tips.filter((tip) => typeof tip === 'string') } }
}

const finite = (value) => typeof value === 'number' && Number.isFinite(value)

// Keeps only well-formed stays from stored data.
export function sanitizeStayState(state) {
  if (!state || !Array.isArray(state.stays)) return null
  const valid = (stay) => stay && typeof stay.key === 'string' && typeof stay.name === 'string' &&
    finite(stay.lat) && finite(stay.lng) && Math.abs(stay.lat) <= 90 && Math.abs(stay.lng) <= 180
  const indexed = state.stays.slice(0, state.perNight ? 14 : 6).map((stay, index) => ({ stay, index })).filter(({ stay }) => valid(stay))
  const stays = indexed.map(({ stay }) => ({
      key: stay.key.slice(0, 80), name: stay.name.slice(0, 120), lat: stay.lat, lng: stay.lng,
      tier: typeof stay.tier === 'string' ? stay.tier : 'custom',
      ...(typeof stay.area === 'string' && { area: stay.area }),
      ...(typeof stay.hotelId === 'string' && { hotelId: stay.hotelId }),
      ...(!stay.hotelId && { custom: { name: stay.name.slice(0, 120), lat: stay.lat, lng: stay.lng } }),
    }))
  const assignments = Array.isArray(state.assignments)
    ? state.perNight
      ? state.assignments.slice(0, 14).map((index) => indexed.findIndex((entry) => entry.index === index))
      : state.assignments.filter(Number.isInteger).slice(0, 14)
    : []
  return { stays, assignments, ...(state.perNight === true && { perNight: true }) }
}

// The stay for each night, falling back to the first stay.
export function nightStaysFor(stayState, dayCount) {
  if (stayState?.perNight) {
    return Array.from({ length: Math.max(dayCount - 1, 0) }, (_, index) => {
      const picked = stayState.assignments[index]
      return Number.isInteger(picked) && picked >= 0 ? stayState.stays[picked] || null : null
    })
  }
  if (!stayState?.stays.length) return []
  const nights = Math.max(dayCount - 1, 1)
  return Array.from({ length: nights }, (_, index) => {
    const picked = stayState.assignments[index]
    return stayState.stays[picked < stayState.stays.length ? picked : 0]
  })
}

export function assignNightStay(state, dayCount, nightIndex, stay) {
  const count = Math.max(dayCount - 1, 0)
  if (!Number.isInteger(nightIndex) || nightIndex < 0 || nightIndex >= count) throw new RangeError('Invalid night index')
  const current = nightStaysFor(state, dayCount)
  const nights = Array.from({ length: count }, (_, index) => index === nightIndex ? stay : current[index] || null)
  const stays = [...new Map(nights.filter(Boolean).map((item) => [item.key, item])).values()]
  return { perNight: true, stays, assignments: nights.map((item) => item ? stays.findIndex((saved) => saved.key === item.key) : -1) }
}

export function sanitizeStayChoice(choice) {
  if (!choice || !['have', 'need'].includes(choice.mode)) return null
  const own = choice.own && typeof choice.own.name === 'string' && finite(choice.own.lat) && finite(choice.own.lng)
    ? { name: choice.own.name.slice(0, 120), lat: choice.own.lat, lng: choice.own.lng } : null
  return { mode: choice.mode, tier: ['5-star', '4-star', '3-star', 'hostel'].includes(choice.tier) ? choice.tier : '4-star', own }
}

export function ownStay(own) {
  return { key: `custom:${own.lat.toFixed(5)},${own.lng.toFixed(5)}`, name: own.name, lat: own.lat, lng: own.lng, custom: { name: own.name, lat: own.lat, lng: own.lng }, tier: 'custom' }
}
