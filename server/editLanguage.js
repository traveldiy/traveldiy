import { keralaTripDestination } from '../src/destinations.js'
import { ApiError } from './stays.js'

const words = { one: 1, first: 1, two: 2, second: 2, three: 3, third: 3, four: 4, fourth: 4, five: 5, fifth: 5, six: 6, sixth: 6, seven: 7, seventh: 7, eight: 8, eighth: 8, nine: 9, ninth: 9, ten: 10, tenth: 10, eleven: 11, eleventh: 11, twelve: 12, twelfth: 12, thirteen: 13, thirteenth: 13, fourteen: 14, fourteenth: 14 }
const dayWord = '(?:\\d{1,2}(?:st|nd|rd|th)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|last)'

function dayNumber(text, total) {
  const raw = text.toLowerCase()
  const word = raw.replace(/(?:st|nd|rd|th)$/, '')
  const day = raw === 'last' ? total : words[raw] ?? Number(word)
  if (!Number.isInteger(day) || day < 1 || day > total) throw new ApiError(422, `Day ${text} is not part of this itinerary.`)
  return day
}

function mentionedDays(text, total) {
  const pattern = new RegExp(`\\b(?:day\\s+(${dayWord})|(${dayWord})\\s+day)\\b`, 'gi')
  const days = [...text.matchAll(pattern)].map((match) => dayNumber(match[1] || match[2], total))
  const pair = new RegExp(`\\bdays?\\s+(${dayWord})\\s+(?:and|&)\\s+(${dayWord})\\b`, 'i').exec(text)
  return pair ? [dayNumber(pair[1], total), dayNumber(pair[2], total)] : days
}

function clockTime(text) {
  const found = [...text.matchAll(/\b(?:at|around|by)\s+(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?\b/gi)]
  if (found.some((match) => !match[2] && !match[3])) {
    throw new ApiError(422, 'Please include AM or PM, or use a 24-hour time such as 14:30.')
  }
  const matches = found
  if (matches.length > 1) throw new ApiError(422, 'Please give one time for this change.')
  if (!matches.length) {
    if (/\b\d{1,2}(?::\d{2}|\s*(?:am|pm))\b/i.test(text)) {
      throw new ApiError(422, 'Please specify the time with “at”, for example “at 11 AM”.')
    }
    return ''
  }
  let hour = Number(matches[0][1])
  const minute = Number(matches[0][2] || 0)
  const meridiem = matches[0][3]?.toLowerCase().replaceAll('.', '')
  if (!meridiem && /\b(?:morning|afternoon|evening|night)\b/i.test(text)) {
    throw new ApiError(422, 'Please specify AM or PM for the time.')
  }
  if (minute > 59 || (meridiem ? hour < 1 || hour > 12 : hour > 23)) {
    throw new ApiError(422, 'Please enter a valid time, such as 11:00 AM or 14:30.')
  }
  if (meridiem) hour = hour % 12 + (meridiem === 'pm' ? 12 : 0)
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

function normalized(value) {
  return value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
}

function placeNames(place) {
  return [place.name, ...(place.aliases || [])].map(normalized)
}

function mentionedPlaces(text) {
  const input = ` ${normalized(text)} `
  const matches = keralaTripDestination.places.filter((place) => placeNames(place).some((name) => {
    const tokens = name.split(' ')
    return input.includes(` ${name} `) || (tokens.length > 3 && input.includes(` ${tokens.slice(0, 3).join(' ')} `))
  }))
  return matches.filter((place) => !matches.some((other) =>
    other.id !== place.id && normalized(other.name).length > normalized(place.name).length &&
    ` ${normalized(other.name)} `.includes(` ${normalized(place.name)} `)))
}

function onePlace(places) {
  if (places.length !== 1) throw new ApiError(422, places.length
    ? 'Please name one place for this change.'
    : 'Please include the full name of the place shown in your itinerary.')
  return places[0].id
}

function arrivalQuery(text) {
  const match = /\b(?:arriv(?:e|es|ed|ing|al)|land(?:s|ed|ing)?|reach(?:es|ed|ing)?|start(?:s|ed|ing)?|begin(?:s|ning)?)\b[\s\S]*?\b(?:at|from|in)\s+(.+)/i.exec(text)
  if (!match) return ''
  return match[1]
    .replace(/^\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)?\s+(?:at|in|from)\s+/i, '')
    .replace(new RegExp(`\\s+(?:on|for|by|during)\\s+(?:the\\s+)?(?:day\\s+${dayWord}|${dayWord}\\s+day)\\b.*$`, 'i'), '')
    .replace(/\s+(?:at|around|by)\s+\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)?\b.*$/i, '')
    .replace(/[,.!?]+$/, '').trim()
}

function endQuery(text) {
  const match = /\b(?:end(?:s|ing)?|finish(?:es|ing)?|conclude|return(?:ing)?)\b[\s\S]*?\b(?:at|to|in)\s+(.+)/i.exec(text)
  if (!match) return ''
  return match[1]
    .replace(new RegExp(`\\s+(?:on|for|by|during)\\s+(?:the\\s+)?(?:day\\s+${dayWord}|${dayWord}\\s+day)\\b.*$`, 'i'), '')
    .replace(/\s+(?:at|around|by)\s+\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)?\b.*$/i, '')
    .replace(/\s+(?:as well|too)\s*[,.!?]*$/i, '')
    .replace(/[,.!?]+$/, '').trim()
}

function locationKind(query) {
  return /\bairport\b/i.test(query) ? 'airport' : /\b(?:railway|rail|train)\b/i.test(query) ? 'station'
    : /\bbus\b/i.test(query) ? 'bus' : /\b(?:ferry|jetty|boat)\b/i.test(query) ? 'ferry' : 'landmark'
}

export function interpretKeralaEdit(request, itinerary) {
  const text = request.trim()
  if (/\b(?:don['’]t|do not|not|never|instead of)\b/i.test(text)) {
    throw new ApiError(422, 'Please describe the change you want to make, rather than what not to change.')
  }
  if (/\b(?:then|also|after that)\b|\band\s+(?:remove|delete|move|add|swap|change|make|arrive|leave|depart|visit|see|go|travel|head|spend|stay|check|want|will|i|we)\b/i.test(text)) {
    throw new ApiError(422, 'Please request one change at a time so nothing is changed unintentionally.')
  }
  if (/\b(?:today|tomorrow|yesterday|next day|weekend|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b|\b\d{4}-\d{2}-\d{2}\b/i.test(text)) {
    throw new ApiError(422, 'Please specify the itinerary day number instead of a relative date.')
  }
  const days = mentionedDays(text, itinerary.days)
  if (!days.length && (/\bday\b/i.test(text) || /\bon\s+(?:the\s+)?\d{1,2}(?:st|nd|rd|th)\b/i.test(text))) {
    throw new ApiError(422, 'Please specify a day number, for example “day 1”.')
  }
  const places = mentionedPlaces(text)
  const arrival = /\b(?:arriv(?:e|es|ed|ing|al)|land(?:s|ed|ing)?|reach(?:es|ed|ing)?|start(?:s|ed|ing)?|begin(?:s|ning)?)\b/i.test(text) &&
    /\b(?:at|from|in)\b/i.test(text)
  const endpoint = /\b(?:end(?:s|ing)?|finish(?:es|ing)?|conclude|return(?:ing)?)\b/i.test(text) && /\b(?:at|to|in)\b/i.test(text)
  const departure = /\b(?:depart(?:ure|ing|s)?|leav(?:e|ing|es)|fly(?:ing)?\s+(?:out|home)|flight\s+(?:departs|leaves))\b/i.test(text) && /\b(?:airport|flight|fly|depart(?:ure|ing|s)?)\b/i.test(text)
  const remove = /\b(?:remove|delete|skip|omit)\b/i.test(text)
  const add = /\b(?:add|include)\b/i.test(text)
  const move = /\b(?:move|reschedule|shift)\b/i.test(text)
  const swap = /\b(?:swap|switch|exchange)\b/i.test(text)
  const clear = /\b(?:free|rest|relax|clear)\b/i.test(text) && /\bday\b/i.test(text)
  if ([arrival, endpoint, departure, remove, add, move, swap, clear].filter(Boolean).length !== 1) {
    throw new ApiError(422, 'Please describe one change, such as “move Fort Kochi Beach to day 2” or “make day 3 a free day”.')
  }
  if (!swap && places.length) {
    let remaining = ` ${normalized(text)} `
    for (const place of places) {
      for (const name of placeNames(place)) {
        const prefix = name.split(' ').slice(0, 3).join(' ')
        remaining = remaining.replace(` ${name} `, ' ').replace(` ${prefix} `, ' ')
      }
    }
    if (/\band\b/.test(remaining)) throw new ApiError(422, 'Please request one change at a time so nothing is changed unintentionally.')
  }
  if (!arrival && !endpoint && !departure && (clockTime(text) || /\b(?:morning|afternoon|evening|night|sunset)\b/i.test(text))) {
    throw new ApiError(422, 'Changing an individual stop time is not supported yet. Please request the day or place change without a time.')
  }
  if (arrival) {
    if (days.length > 1) throw new ApiError(422, 'Please specify one arrival day.')
    const query = arrivalQuery(text)
    if (!query || /^(?:the\s+)?(?:airport|station|bus station|ferry terminal)$/i.test(query)) {
      throw new ApiError(422, 'Please name your arrival point, for example “arrive at Kochi airport on day 1 at 11 AM”.')
    }
    return { type: 'arrival', day: days[0] || 1, time: clockTime(text), query: query.slice(0, 120), kind: locationKind(query) }
  }
  if (endpoint) {
    if (days.length > 1) throw new ApiError(422, 'Please specify one day for the final destination.')
    if (days.length && days[0] !== itinerary.days) throw new ApiError(422, 'The trip’s final destination must be on the last day.')
    const query = endQuery(text)
    if (!query || /^(?:the\s+)?(?:airport|station|bus station|ferry terminal)$/i.test(query)) {
      throw new ApiError(422, 'Please name the destination, for example “end the trip at Kochi airport”.')
    }
    const time = clockTime(text)
    if (time && /\b(?:flight|flying|takeoff|take-off)\b/i.test(text)) {
      throw new ApiError(422, 'If this is your flight time, say “depart from Kochi airport at 9 PM” so we can allow check-in time.')
    }
    return { type: 'endpoint', day: itinerary.days, time, query: query.slice(0, 120), kind: locationKind(query) }
  }
  if (departure) {
    if (days.length > 1) throw new ApiError(422, 'Please specify one departure day.')
    const airport = /\b(?:cochin|kochi|cok)\b/i.test(text) ? 'cochin'
      : /\b(?:trivandrum|thiruvananthapuram|trv)\b/i.test(text) ? 'trivandrum'
        : /\b(?:calicut|kozhikode|ccj)\b/i.test(text) ? 'calicut' : ''
    if (!airport) throw new ApiError(422, 'Please name the departure airport: Kochi, Trivandrum or Calicut.')
    return { type: 'airport', direction: 'departure', day: days[0] || itinerary.days, time: clockTime(text), airport }
  }
  if (clear) {
    if (days.length !== 1) throw new ApiError(422, 'Please specify which single day should be free.')
    return { type: 'clear_day', day: days[0] }
  }
  if (swap) {
    if (places.length === 2 && days.length === 0) return { type: 'swap_places', placeId: places[0].id, withPlaceId: places[1].id }
    if (!places.length && days.length === 2) return { type: 'swap_days', day: days[0], withDay: days[1] }
    throw new ApiError(422, 'Name two places or two days to swap, for example “swap day 2 and day 3”.')
  }
  if (remove) {
    if (days.length > 1) throw new ApiError(422, 'Please request one place change at a time.')
    const placeId = onePlace(places)
    if (days.length && !itinerary.schedule[days[0] - 1].stops.some((stop) => stop.placeId === placeId)) {
      throw new ApiError(422, `${places[0].name} is not on day ${days[0]}.`)
    }
    return { type: 'remove_place', placeId }
  }
  if (add || move) {
    const placeId = onePlace(places)
    if (move) {
      const source = new RegExp(`\\bfrom\\s+(?:the\\s+)?(?:day\\s+(${dayWord})|(${dayWord})\\s+day)\\b`, 'i').exec(text)
      const sourceDay = source && dayNumber(source[1] || source[2], itinerary.days)
      if (sourceDay && !itinerary.schedule[sourceDay - 1].stops.some((stop) => stop.placeId === placeId)) {
        throw new ApiError(422, `${places[0].name} is not on day ${sourceDay}.`)
      }
    }
    const target = new RegExp(`\\b(?:to|on|for)\\s+(?:the\\s+)?(?:day\\s+(${dayWord})|(${dayWord})\\s+day)\\b`, 'i').exec(text)
    if (!target || days.length > 2) throw new ApiError(422, `Please specify the target day, for example “${move ? 'move' : 'add'} ${places[0].name} to day 2”.`)
    return { type: move ? 'move_place' : 'add_place', placeId, day: dayNumber(target[1] || target[2], itinerary.days) }
  }
  throw new ApiError(422, 'Please describe a supported itinerary change.')
}

export function describeKeralaEdit(action) {
  const placeName = (id) => keralaTripDestination.places.find((place) => place.id === id)?.name || id
  switch (action.type) {
    case 'remove_place': return `Removed ${placeName(action.placeId)}.`
    case 'add_place': return `Added ${placeName(action.placeId)} to day ${action.day}.`
    case 'move_place': return `Moved ${placeName(action.placeId)} to day ${action.day}.`
    case 'swap_places': return `Swapped ${placeName(action.placeId)} and ${placeName(action.withPlaceId)}.`
    case 'swap_days': return `Swapped day ${action.day} and day ${action.withDay}.`
    case 'clear_day': return `Made day ${action.day} a free day.`
    case 'arrival': return `Set ${action.location.name} as the starting point for day ${action.day}.`
    case 'endpoint': return `Set ${action.location.name} as the final destination for day ${action.day}.`
    case 'airport': return `Added the airport ${action.direction} on day ${action.day}.`
    default: return 'Updated your itinerary.'
  }
}
