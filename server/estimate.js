const TRAFFIC_LOW = 1
const TRAFFIC_HIGH = 1.4
const TIMELINE_TRAFFIC = 1.2
const MILEAGE_KMPL = { low: 10, high: 15 }
const CLUSTER_KM = 25
const FAR_FROM_STAY = { km: 40, minutes: 60 }

export function parseVisitMinutes(text) {
  const match = String(text).match(/(\d+(?:\.\d+)?)(?:\s*[–-]\s*(\d+(?:\.\d+)?))?\s*(min|hour)/i)
  if (!match) return { low: 60, high: 60 }
  const unit = match[3].toLowerCase() === 'hour' ? 60 : 1
  const low = Number(match[1]) * unit
  return { low, high: match[2] ? Number(match[2]) * unit : low }
}

export function formatClock(totalMinutes) {
  const minutes = Math.round(totalMinutes) % (24 * 60)
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

const round = (value, digits = 0) => Number(value.toFixed(digits))

export function roomsFor(stay, travelers) {
  return stay.tier === 'hostel' ? travelers : Math.ceil(travelers / 2)
}

function nightsPerStay(nightStays) {
  const counts = new Map()
  for (const stay of nightStays) counts.set(stay.key, (counts.get(stay.key) || 0) + 1)
  return counts
}

// `route(a, b)` returns { km, minutes } for any two keyed points (stays or places).
export function estimateTrip({ days, nightStays, placesById, startTime, travelers, fuel, route }) {
  const [startHour, startMinute] = startTime.split(':').map(Number)
  const lastNight = nightStays.length - 1
  const result = { days: [], totals: {} }
  let totalKm = 0
  let totalDriveMinutes = 0

  days.forEach((placeIds, dayIndex) => {
    const start = nightStays[Math.min(Math.max(dayIndex - 1, 0), lastNight)]
    const end = nightStays[Math.min(dayIndex, lastNight)]
    const stops = placeIds.map((id) => placesById.get(id))
    const sequence = [start, ...stops, end]

    let clock = startHour * 60 + startMinute
    let dayKm = 0
    let dayDrive = 0
    const timeline = [{ type: 'start', name: start.name, time: formatClock(clock) }]

    for (let index = 1; index < sequence.length; index += 1) {
      const leg = route(sequence[index - 1], sequence[index])
      dayKm += leg.km
      dayDrive += leg.minutes
      clock += leg.minutes * TIMELINE_TRAFFIC
      const isEnd = index === sequence.length - 1
      if (isEnd) {
        timeline.push({ type: 'end', name: end.name, arrive: formatClock(clock), km: round(leg.km, 1), driveMinutes: Math.round(leg.minutes * TIMELINE_TRAFFIC) })
      } else {
        const visit = parseVisitMinutes(sequence[index].duration)
        const arrive = clock
        clock += (visit.low + visit.high) / 2
        timeline.push({
          type: 'stop',
          placeId: sequence[index].id,
          name: sequence[index].name,
          arrive: formatClock(arrive),
          depart: formatClock(clock),
          km: round(leg.km, 1),
          driveMinutes: Math.round(leg.minutes * TIMELINE_TRAFFIC),
          visit: sequence[index].duration,
        })
      }
    }

    const firstLeg = stops.length ? route(start, stops[0]) : null
    totalKm += dayKm
    totalDriveMinutes += dayDrive
    result.days.push({
      dayIndex,
      startStay: start.name,
      endStay: end.name,
      timeline,
      km: round(dayKm, 1),
      driveHours: { low: round((dayDrive * TRAFFIC_LOW) / 60, 1), high: round((dayDrive * TRAFFIC_HIGH) / 60, 1) },
      finishTime: timeline.at(-1).arrive,
      farFromStay: Boolean(firstLeg && (firstLeg.km > FAR_FROM_STAY.km || firstLeg.minutes > FAR_FROM_STAY.minutes)),
    })
  })

  const driving = fuel && fuel.mode === 'DRIVE'
  const fuelCost = driving
    ? {
      currency: fuel.currency,
      low: Math.round((totalKm / MILEAGE_KMPL.high) * fuel.pricePerLitre),
      high: Math.round((totalKm / MILEAGE_KMPL.low) * fuel.pricePerLitre),
      litres: { low: round(totalKm / MILEAGE_KMPL.high, 1), high: round(totalKm / MILEAGE_KMPL.low, 1) },
      mileage: MILEAGE_KMPL,
    }
    : null

  const staySummaries = []
  let stayLow = 0
  let stayHigh = 0
  let stayPriced = true
  for (const [key, nights] of nightsPerStay(nightStays)) {
    const stay = nightStays.find((item) => item.key === key)
    const rooms = roomsFor(stay, travelers)
    const priced = Boolean(stay.nightly)
    if (priced) {
      stayLow += stay.nightly.low * rooms * nights
      stayHigh += stay.nightly.high * rooms * nights
    } else {
      stayPriced = false
    }
    staySummaries.push({ name: stay.name, nights, rooms, unit: stay.tier === 'hostel' ? 'beds' : 'rooms', priced, typical: stay.priceBasis === 'typical' })
  }

  result.totals = {
    km: round(totalKm, 1),
    driveHours: { low: round((totalDriveMinutes * TRAFFIC_LOW) / 60, 1), high: round((totalDriveMinutes * TRAFFIC_HIGH) / 60, 1) },
    fuel: fuelCost,
    stays: staySummaries,
    stayCost: stayPriced || stayHigh ? { low: Math.round(stayLow), high: Math.round(stayHigh), complete: stayPriced } : null,
  }
  return result
}

// Groups places whose road distance is below the threshold (single linkage).
export function clusterPlaces(places, route) {
  const groups = places.map((place) => [place])
  for (let merged = true; merged;) {
    merged = false
    outer: for (let a = 0; a < groups.length; a += 1) {
      for (let b = a + 1; b < groups.length; b += 1) {
        if (groups[a].some((first) => groups[b].some((second) => route(first, second).km <= CLUSTER_KM))) {
          groups[a].push(...groups.splice(b, 1)[0])
          merged = true
          break outer
        }
      }
    }
  }
  return groups
}

export function stayAdvice({ places, days, nightStays, route }) {
  const clusters = clusterPlaces(places, route)
  const distinctStays = new Set(nightStays.map((stay) => stay.key)).size
  const clusterOf = (id) => clusters.findIndex((group) => group.some((place) => place.id === id))
  const label = (group) => group.length > 1 ? `${group[0].name} and ${group.length - 1} more` : group[0].name

  const dayAreas = days.map((placeIds, index) => ({ day: index + 1, cluster: placeIds.length ? clusterOf(placeIds[0]) : -1 }))
  const mixedDays = days
    .map((placeIds, index) => ({ day: index + 1, areas: new Set(placeIds.map(clusterOf)) }))
    .filter((entry) => entry.areas.size > 1)
    .map((entry) => entry.day)

  const advice = { clusters: clusters.map((group) => ({ placeIds: group.map((place) => place.id), label: label(group) })), dayAreas, mixedDays, messages: [] }

  if (clusters.length > 1 && distinctStays === 1) {
    const [first, second] = [clusters[0], clusters[1]]
    const gap = route(first[0], second[0])
    advice.messages.push(
      `Your places are in ${clusters.length} separate areas (for example ${label(first)} and ${label(second)} are about ${round(gap.km)} km / ${Math.round(gap.minutes)} min apart). Staying in one place means a long drive on some days—consider a second stay near each area.`,
    )
  }
  if (clusters.length > 1 && mixedDays.length) {
    advice.messages.push(`Day${mixedDays.length > 1 ? 's' : ''} ${mixedDays.join(', ')} mix places from different areas. Grouping each day by area would cut driving time.`)
  }
  return advice
}
