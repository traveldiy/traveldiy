// Curated stays. Coordinates come from OpenStreetMap (Nominatim). Star classes are as listed
// by Booking.com / the hotel; they are not an official rating. `website` is null where we have
// not verified an official site. Where `approxNightlyPriceUsd` is missing, `typicalNightlyUsd`
// (a rough planning allowance for that stay type, not a quote) is used instead.
// To add a stay, append an entry with coordinates, then restart the API server.
const maps = (name, city) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} ${city}`)}`

export const typicalNightlyUsd = {
  'kochi:Fort Kochi:5-star': { low: 150, high: 400 },
  'kochi:Fort Kochi:4-star': { low: 90, high: 250 },
  'kochi:Fort Kochi:3-star': { low: 35, high: 100 },
  'kochi:Fort Kochi:hostel': { low: 7, high: 30 },
  'bali:Ubud:5-star': { low: 200, high: 700 },
  'bali:Ubud:4-star': { low: 60, high: 200 },
  'bali:Ubud:3-star': { low: 25, high: 80 },
  'bali:Ubud:hostel': { low: 8, high: 40 },
  'bali:Uluwatu:5-star': { low: 400, high: 1200 },
  'bali:Uluwatu:hostel': { low: 14, high: 35 },
}

export const hotels = [
  {
    id: 'taj-malabar-resort-spa', name: 'Taj Malabar Resort & Spa', destination: 'kochi', area: 'Fort Kochi', tier: '5-star',
    lat: 9.9689, lng: 76.258013, website: 'https://www.tajhotels.com/en-in/hotels/taj-malabar-cochin/', mapsUrl: maps('Taj Malabar Resort & Spa', 'Kochi'),
    approxNightlyPriceUsd: { low: 356, high: 537 }, priceSource: 'https://experiencemyindia.com/stay/hotels/hotels-in-kochi/taj-malabar-resort-and-spa/',
    oneLine: 'Taj resort on the Kochi waterfront near Mattancherry and Fort Kochi.',
  },
  {
    id: 'forte-kochi', name: 'Forte Kochi', destination: 'kochi', area: 'Fort Kochi', tier: '5-star',
    lat: 9.9668273, lng: 76.2426211, website: 'https://fortekochi.in/', mapsUrl: maps('Forte Kochi', 'Kochi'),
    oneLine: '27-room heritage boutique hotel on Princess Street, steps from the main sights.',
  },
  {
    id: 'old-harbour-hotel', name: 'Old Harbour Hotel', destination: 'kochi', area: 'Fort Kochi', tier: '4-star',
    lat: 9.967342, lng: 76.2424837, website: 'http://oldharbourhotel.com/', mapsUrl: maps('Old Harbour Hotel', 'Kochi'),
    approxNightlyPriceUsd: { low: 141, high: 353 }, priceSource: 'http://oldharbourhotel.com/',
    oneLine: 'Restored heritage hotel in Fort Kochi with garden-view rooms, cottages and suites.',
  },
  {
    id: 'malabar-house', name: 'Malabar House', destination: 'kochi', area: 'Fort Kochi', tier: '4-star',
    lat: 9.9644369, lng: 76.2394884, website: 'https://www.malabarhouse.com/', mapsUrl: maps('Malabar House', 'Fort Kochi'),
    oneLine: 'Historic boutique hotel on Parade Road with a pool and restaurant.',
  },
  {
    id: 'rossitta-wood-castle', name: 'Rossitta Wood Castle', destination: 'kochi', area: 'Fort Kochi', tier: '3-star',
    lat: 9.9667244, lng: 76.2418101, website: null, mapsUrl: maps('Rossitta Wood Castle', 'Fort Kochi'),
    oneLine: 'Historic Rose Street hotel a short walk from Fort Kochi Beach.',
  },
  {
    id: 'hotel-arches', name: 'Hotel Arches', destination: 'kochi', area: 'Fort Kochi', tier: '3-star',
    lat: 9.96617, lng: 76.24155, website: null, mapsUrl: maps('Hotel Arches', 'Fort Kochi'),
    oneLine: 'Hotel on Rose Street in the heart of Fort Kochi.',
  },
  {
    id: 'zostel-fort-kochi', name: 'Zostel Kochi (Fort Kochi)', destination: 'kochi', area: 'Fort Kochi', tier: 'hostel',
    lat: 9.9624551, lng: 76.2416515, website: 'https://www.zostel.com/destination/kochi/stay/zostel-kochi-fort-kochi-kchh080', mapsUrl: maps('Zostel', 'Fort Kochi'),
    approxNightlyPriceUsd: { low: 7, high: 9 }, priceSource: 'https://www.zostel.com/destination/kochi/stay/zostel-kochi-fort-kochi-kchh080',
    oneLine: 'Backpacker hostel in Fort Kochi with dorms and private rooms. Rates shown are per bed.',
  },
  {
    id: 'zostel-kochi-ernakulam', name: 'Zostel Kochi (Ernakulam)', destination: 'kochi', area: 'Ernakulam', tier: 'hostel',
    lat: 9.978122, lng: 76.300397, website: 'https://www.zostel.com/destination/TWDXK/stay/RNKH238', mapsUrl: maps('Zostel', 'Elamkulam Ernakulam'),
    approxNightlyPriceUsd: { low: 11, high: 35 }, priceSource: 'https://www.zostel.com/destination/TWDXK/stay/RNKH238',
    oneLine: 'Backpacker hostel in Ernakulam, a drive from Fort Kochi. Rates shown are per bed.',
  },
  {
    id: 'alaya-resort-ubud', name: 'Alaya Resort Ubud', destination: 'bali', area: 'Ubud', tier: '5-star',
    lat: -8.5185229, lng: 115.2636592, website: 'https://alayahotels.com/alaya-resort-ubud/', mapsUrl: maps('Alaya Resort Ubud', 'Bali'),
    approxNightlyPriceUsd: { low: 130, high: 222 }, priceSource: 'https://alayahotels.com/alaya-resort-ubud/',
    oneLine: 'Resort with a spa, about 800 m from the Ubud Monkey Forest.',
  },
  {
    id: 'komaneka-at-bisma', name: 'Komaneka at Bisma', destination: 'bali', area: 'Ubud', tier: '5-star',
    lat: -8.5128983, lng: 115.2567426, website: 'https://www.komaneka.com/', mapsUrl: maps('Komaneka at Bisma', 'Ubud Bali'),
    oneLine: 'Luxury resort on Jalan Bisma, close to the Monkey Forest and Ubud centre.',
  },
  {
    id: 'four-seasons-sayan', name: 'Four Seasons Resort Bali at Sayan', destination: 'bali', area: 'Ubud', tier: '5-star',
    lat: -8.50167, lng: 115.24279, website: 'https://www.fourseasons.com/sayan/', mapsUrl: maps('Four Seasons Resort Bali at Sayan', 'Bali'),
    oneLine: 'Resort above the Ayung River in Sayan, about 10 minutes from Ubud Palace.',
  },
  {
    id: 'green-field-resort-ubud', name: 'Green Field Resort Ubud', destination: 'bali', area: 'Ubud', tier: '4-star',
    lat: -8.52754, lng: 115.26576, website: null, mapsUrl: maps('Green Field Resort Ubud', 'Bali'),
    oneLine: 'Resort in Pengosekan with a pool, under 1 km from the Monkey Forest.',
  },
  {
    id: 'padma-resort-ubud', name: 'Padma Resort Ubud', destination: 'bali', area: 'Ubud', tier: '4-star',
    lat: -8.38318, lng: 115.27456, website: 'https://www.padmahotels.com/', mapsUrl: maps('Padma Resort Ubud', 'Bali'),
    approxNightlyPriceUsd: { low: 214, high: 357 }, priceSource: 'https://padmaresortubud.reserve-online.net/?room=PRM',
    oneLine: 'Resort in Payangan, north-west of central Ubud (a longer drive to town).',
  },
  {
    id: 'meruhdani-boutique-hotel', name: 'Meruhdani Boutique Hotel Ubud', destination: 'bali', area: 'Ubud', tier: '3-star',
    lat: -8.5061573, lng: 115.2587003, website: null, mapsUrl: maps('Meruhdani Boutique Hotel', 'Ubud Bali'),
    oneLine: 'Boutique hotel on Jalan Bisma, walkable to central Ubud.',
  },
  {
    id: 'alamdini-resort-ubud', name: 'Alamdini Resort Ubud', destination: 'bali', area: 'Ubud', tier: '3-star',
    lat: -8.5105268, lng: 115.2576633, website: null, mapsUrl: maps('Alamdini Resort', 'Ubud Bali'),
    oneLine: 'Resort-style stay on Jalan Bisma near the Monkey Forest.',
  },
  {
    id: 'puri-garden-hotel-hostel', name: 'Puri Garden Hotel & Hostel', destination: 'bali', area: 'Ubud', tier: 'hostel',
    lat: -8.5209303, lng: 115.2630869, website: null, mapsUrl: maps('Puri Garden Hotel & Hostel', 'Ubud Bali'),
    approxNightlyPriceUsd: { low: 25, high: 40 }, priceSource: 'https://www.hostelworld.com/hostels/asia/indonesia/ubud/',
    oneLine: 'Boutique hostel and hotel in Pengosekan. Dorm bed rates shown are per bed.',
  },
  {
    id: 'kuna-bali', name: 'Kuna Bali', destination: 'bali', area: 'Ubud', tier: 'hostel',
    lat: -8.5218135, lng: 115.2569316, website: null, mapsUrl: maps('Kuna Bali', 'Ubud Bali'),
    approxNightlyPriceUsd: { low: 8, high: 12 }, priceSource: 'https://www.hostelworld.com/hostels/asia/indonesia/ubud/',
    oneLine: 'Hostel near the Monkey Forest. Dorm bed rates shown are per bed.',
  },
  {
    id: 'alila-villas-uluwatu', name: 'Alila Villas Uluwatu', destination: 'bali', area: 'Uluwatu', tier: '5-star',
    lat: -8.8441965, lng: 115.135889, website: 'https://www.hyatt.com/alila-hotels-and-resorts/en-US/dpsav-alila-villas-uluwatu', mapsUrl: maps('Alila Villas Uluwatu', 'Bali'),
    oneLine: 'Cliff-top luxury villa resort in Pecatu, Uluwatu.',
  },
  {
    id: 'six-senses-uluwatu', name: 'Six Senses Uluwatu', destination: 'bali', area: 'Uluwatu', tier: '5-star',
    lat: -8.8440542, lng: 115.1293426, website: null, mapsUrl: maps('Six Senses Uluwatu', 'Bali'),
    oneLine: 'Clifftop wellness resort in Pecatu on the Bukit peninsula.',
  },
  {
    id: 'anantara-uluwatu', name: 'Anantara Uluwatu Bali Resort', destination: 'bali', area: 'Uluwatu', tier: '5-star',
    lat: -8.8088718, lng: 115.1085807, website: null, mapsUrl: maps('Anantara Uluwatu Bali Resort', 'Bali'),
    oneLine: 'Cliff-top resort in Pecatu, close to Uluwatu Temple.',
  },
  {
    id: 'karma-backpacker', name: 'Karma Backpacker', destination: 'bali', area: 'Uluwatu', tier: 'hostel',
    lat: -8.80862, lng: 115.11294, website: null, mapsUrl: maps('Karma Backpacker', 'Uluwatu Bali'),
    approxNightlyPriceUsd: { low: 15, high: 22 }, priceSource: 'https://www.hostelworld.com/hostels/asia/indonesia/uluwatu/',
    oneLine: 'Backpacker hostel in Pecatu, Uluwatu. Dorm bed rates shown are per bed.',
  },
  {
    id: 'lay-day-hostel-uluwatu', name: 'Lay Day Surf & Party Hostel', destination: 'bali', area: 'Uluwatu', tier: 'hostel',
    lat: -8.81522, lng: 115.11257, website: null, mapsUrl: maps('Lay Day Surf & Party Hostel', 'Uluwatu Bali'),
    approxNightlyPriceUsd: { low: 21, high: 30 }, priceSource: 'https://www.hostelworld.com/hostels/asia/indonesia/uluwatu/',
    oneLine: 'Surf hostel on Jalan Pantai Bingin, Uluwatu. Dorm bed rates shown are per bed.',
  },
]
