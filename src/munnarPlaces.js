import { munnarPhotos } from './munnarPhotos.js'

const town = 'Munnar Town & Rajamalai'
const mattupetty = 'Mattupetty - Kundala Circuit'
const devikulam = 'Devikulam Region'
const chinnakanal = 'Chinnakanal'
const vattavada = 'Vattavada'
const suryanelli = 'Anayirangal - Suryanelli Circuit'
const marayoor = 'Kanthallur - Marayoor'

export const munnarPlaces = [
  {
    id: 'munnar-tea-country', group: town, name: 'Munnar tea country', category: 'Scenic landscape',
    duration: '2–3 hours', lat: 10.0889, lng: 77.0595, interests: ['scenic', 'nature'],
    description: 'Take in the tea-covered hills and plan time for viewpoint stops along the route.',
  },
  {
    id: 'eravikulam-national-park', group: town, name: 'Eravikulam National Park (Rajamalai)', category: 'National park',
    duration: '2–4 hours', lat: 10.1697, lng: 77.0597, interests: ['scenic', 'nature'],
    description: 'Kerala’s first national park protects high-altitude grasslands and the endangered Nilgiri tahr. The park also includes Anamudi, South India’s highest peak.',
    tip: 'Check seasonal closures, tickets and visitor transport before travelling.',
    video: '0kcPj5xaixg',
  },
  {
    id: 'munnar-tea-museum', group: town, name: 'Tea Museum', category: 'Museum',
    duration: '1–2 hours', lat: 10.0942253, lng: 77.0506535, interests: ['culture'],
    description: 'Explore the history of tea in Munnar through memorabilia, antique machinery and exhibits about tea cultivation and processing.',
    video: 'RxtMH8nQv5k',
  },
  {
    id: 'munnar-photo-point', group: town, name: 'Photo Point', category: 'Scenic viewpoint',
    duration: '30–60 min', lat: 10.0923553, lng: 77.089065, interests: ['scenic', 'nature'],
    description: 'Pause for photographs of rolling hills and tea plantations on the Mattupetty road.',
    video: 'VfVNUwnUkX4',
  },
  {
    id: 'carmelagiri-elephant-park', group: town, name: 'Carmelagiri Elephant Park', category: 'Wildlife experience',
    duration: '1–2 hours (estimate)', lat: 10.0951603, lng: 77.0993156, interests: ['nature'],
    mapsUrl: 'https://maps.app.goo.gl/Fw1HEAPMpU6cczQE7',
    description: 'An elephant experience near Munnar, where visitors can observe elephants and elephant rides are offered.',
    tip: 'Visit duration is an estimate; check current visitor arrangements before travelling.',
    video: 'XsLjilEYxVY',
  },
  {
    id: 'kfdc-floriculture-centre', group: town, name: 'KFDC Floriculture Centre', category: 'Garden',
    duration: '1–2 hours', lat: 10.0856937, lng: 77.0760202, interests: ['nature'],
    description: 'A garden for flower enthusiasts, with orchids, ornamental plants, herbs and medicinal species.',
    video: 'cfC5SK-W_y8',
  },
  {
    id: 'mattupetty-dam', group: mattupetty, name: 'Mattupetty Dam', category: 'Scenic landscape',
    duration: '1–2 hours', lat: 10.1044, lng: 77.1230, interests: ['scenic', 'nature'],
    description: 'Enjoy the reservoir, surrounding hills and tea plantations; check local boating availability.',
    video: 'F6bzwvFUsys',
  },
  {
    id: 'munnar-echo-point', group: mattupetty, name: 'Echo Point', category: 'Scenic viewpoint',
    duration: '30–60 min', lat: 10.1207524, lng: 77.1517388, interests: ['scenic', 'nature'],
    description: 'A lakeside stop known for its natural echo and views of the surrounding hills.',
    video: 'mT_C5MOyLkw',
  },
  {
    id: 'kundala-lake', group: mattupetty, name: 'Kundala Lake', category: 'Lake',
    locationPending: true, interests: ['scenic', 'nature'],
    description: 'A peaceful reservoir surrounded by hills and tea plantations; check locally for boating.',
    video: 'mgZsd6yBASY',
  },
  {
    id: 'kundala-dam', group: mattupetty, name: 'Kundala Dam', category: 'Dam',
    duration: '30–60 min', lat: 10.1437384, lng: 77.1989692, interests: ['scenic', 'nature'],
    description: 'A dam overlooking Kundala Lake and the surrounding greenery.',
    video: 'kteJwafiuTs',
  },
  {
    id: 'top-station', group: mattupetty, name: 'Top Station viewpoint', category: 'Scenic viewpoint',
    duration: '1–2 hours', lat: 10.1310, lng: 77.2480, interests: ['scenic', 'nature'],
    description: 'Visit for wide mountain views when visibility and road conditions are suitable.',
  },
  {
    id: 'lockhart-gap-viewpoint', group: devikulam, name: 'Lockhart Gap Viewpoint', category: 'Scenic viewpoint',
    duration: '15–30 min', lat: 10.0358636, lng: 77.136773, interests: ['scenic', 'nature'],
    mapsUrl: 'https://maps.app.goo.gl/XTL7FJMnDs4Yj3367',
    description: 'A viewpoint along Gap Road overlooking mountains, valleys and tea plantations.',
    cost: 'Free entry; confirm current conditions locally.',
    tip: 'Early morning or late afternoon can be good times for the views.',
    video: 'dJQvKOBk46I',
  },
  {
    id: 'seetha-devi-lake', group: devikulam, name: 'Seetha Devi Lake', category: 'Lake',
    duration: '1–2 hours', lat: 10.0452032, lng: 77.1550938, interests: ['scenic', 'nature', 'culture'],
    manualSelectionOnly: true,
    description: 'Restricted access: prior permission from Tata Tea is required. The lake is surrounded by greenery and tea estates, and local legend associates it with Sita.',
    tip: 'Obtain prior permission from Tata Tea and confirm access before visiting.',
    video: 't7xdxwQuxV4',
  },
  {
    id: 'chinnakanal-viewpoint', group: chinnakanal, name: 'Chinnakanal Viewpoint', category: 'Scenic viewpoint',
    locationPending: true, interests: ['scenic', 'nature'],
    description: 'A viewpoint for mountain, valley and tea plantation scenery.',
    video: '6DDFCoEMdUk',
  },
  {
    id: 'chinnakanal-waterfalls', group: chinnakanal, name: 'Chinnakanal Waterfalls', category: 'Waterfall',
    duration: '15–30 min', lat: 10.0376356, lng: 77.1549136, interests: ['scenic', 'nature'],
    mapsUrl: 'https://maps.app.goo.gl/RXKHLZV1FHNfTcm88',
    description: 'Also known as Power House Falls, this roadside waterfall is surrounded by tea plantations and hills.',
    cost: 'Free entry; confirm current conditions locally.',
    tip: 'The monsoon and post-monsoon months, June to November, can be a good time to visit; check road and weather conditions.',
    video: 'h55T4VE1hIk',
  },
  {
    id: 'periyakanal-falls', group: chinnakanal, name: 'Periyakanal Falls', category: 'Waterfall',
    locationPending: true, interests: ['scenic', 'nature'],
    description: 'A separate waterfall stop in the Chinnakanal region.',
  },
  {
    id: 'vattavada-strawberry-farm', group: vattavada, name: 'Shijon Strawberry Farm', category: 'Farm',
    aliases: ['Strawberry Farm'],
    duration: '1–2 hours (estimate)', lat: 10.1736345, lng: 77.2418301, interests: ['nature', 'food'],
    mapsUrl: 'https://maps.app.goo.gl/jgKzx8V5BVbuB9i66',
    description: 'Discover strawberry farming and local produce in the hills of Vattavada.',
    tip: 'Visit duration is an estimate; farm access and strawberry availability depend on the season and the farm’s permission.',
    video: 'Qp1mjHSMjbw',
    additionalVideos: ['RdDC3h55l9Q'],
  },
  {
    id: 'vattavada-beauty-viewpoint', group: vattavada, name: 'Vattavada Beauty Viewpoint', category: 'Scenic viewpoint',
    duration: '30–60 min (estimate)', lat: 10.1815664, lng: 77.2580517, interests: ['scenic', 'nature'],
    mapsUrl: 'https://maps.app.goo.gl/BR3ejuhm3Wrj1BrS7',
    description: 'A viewpoint over terraced farms, green valleys and misty mountains.',
    tip: 'Visit duration is an estimate; check local access before travelling.',
  },
  {
    id: 'pampadum-shola-national-park', group: vattavada, name: 'Pampadum Shola National Park', category: 'National park',
    locationPending: true, interests: ['scenic', 'nature'],
    description: 'A national park known for misty forests, biodiversity and guided nature experiences.',
    tip: 'Guided activities are subject to forest department regulations; confirm access in advance.',
  },
  {
    id: 'vattavada-viewpoint', group: vattavada, name: 'Vattavada Viewpoint', category: 'Scenic viewpoint',
    locationPending: true, interests: ['scenic', 'nature'],
    description: 'A viewpoint overlooking Vattavada village, hills and agricultural landscapes.',
  },
  {
    id: 'anayirangal-dam', group: suryanelli, name: 'Anayirangal Dam', category: 'Dam',
    duration: '1–2 hours', lat: 10.0094462, lng: 77.2073808, interests: ['scenic', 'nature'],
    description: 'Visit the dam and reservoir landscape; confirm visitor access locally.',
  },
  {
    id: 'anayirangal-elephant-viewpoint', group: suryanelli, name: 'Elephant View Point', category: 'Scenic viewpoint',
    locationPending: true, interests: ['scenic', 'nature'],
    description: 'A viewpoint in the Anayirangal - Suryanelli circuit.',
  },
  {
    id: 'kolukkumalai-jeep-point', group: suryanelli, name: 'Kolukkumalai Jeep Safari Ticket Counter', category: 'Jeep safari',
    aliases: ['Kolukkumalai Jeep Safari'],
    duration: '4–5 hours', lat: 10.050538, lng: 77.1976404, interests: ['scenic', 'nature'],
    mapsUrl: 'https://maps.app.goo.gl/y1DSWoJZr9FZmkWM7',
    description: 'Arrange an off-road jeep trip to Kolukkumalai for mountain views and tea plantation scenery.',
    cost: 'Approximately ₹3,195–₹3,500 per jeep for up to six people; confirm current prices.',
    tip: 'Sunrise trips may leave around 4:00 AM; confirm the operator, booking and boarding point, and adjust your start time if needed.',
    video: 'VnvMixAYxRk',
  },
  {
    id: 'meesapulimala-trek', group: suryanelli, name: 'Meesapulimala Trek', category: 'Trek',
    locationPending: true, interests: ['scenic', 'nature'],
    description: 'A trek in the Meesapulimala hills. Confirm the starting point, permissions and guide arrangements before booking.',
  },
  {
    id: 'marayoor-sandalwood-reserve', group: marayoor, name: 'Marayoor Natural Sandal Reserve', category: 'Forest',
    locationPending: true, interests: ['nature'],
    description: 'Explore the sandalwood landscape around Marayoor; confirm permitted access locally.',
  },
  {
    id: 'muniyara-dolmens', group: marayoor, name: 'Muniyara Dolmens (Anakottapara Park)', category: 'Historic site',
    aliases: ['Muniyara Dolmens'],
    duration: '30–60 min', lat: 10.2478693, lng: 77.17509, interests: ['culture'],
    mapsUrl: 'https://maps.app.goo.gl/dZK1ttuMuyge2Qek8',
    description: 'Explore prehistoric stone burial chambers near Marayoor, with views of the surrounding hills and valleys.',
    cost: 'Approximately ₹20 per person; confirm current entry fees.',
    tip: 'Morning or late afternoon can be a pleasant time to visit.',
    video: '7gqXvxncktM',
  },
  {
    id: 'chinnar-wildlife-sanctuary', group: marayoor, name: 'Chinnar Wildlife Sanctuary', category: 'Wildlife sanctuary',
    locationPending: true, interests: ['scenic', 'nature'],
    description: 'A protected wildlife area near Marayoor. Confirm the visitor entrance and permitted activities before travelling.',
  },
  {
    id: 'marayoor-sharkara-factory', group: marayoor, name: 'Marayoor Sharkara Factory', category: 'Local culture',
    locationPending: true, interests: ['culture', 'food'],
    description: 'Learn about traditional jaggery production in the Marayoor area; check factory visits locally.',
  },
  {
    id: 'bhramaram-viewpoint', group: marayoor, name: 'Bhramaram Viewpoint, Kanthalloor', category: 'Scenic viewpoint',
    duration: '30–45 min', lat: 10.217868, lng: 77.183171, interests: ['scenic', 'nature'],
    mapsUrl: 'https://maps.app.goo.gl/F6MCyA5Ew7ScCzhz9',
    description: 'A hilltop viewpoint overlooking mountains, valleys and villages, with rustic treehouses. It is known as a filming location for the Malayalam film Bhramaram.',
    cost: 'Approximately ₹20 per person; confirm current entry fees.',
    tip: 'The approach road is narrow and rough; check whether a local jeep is needed. Early morning or late afternoon can be good for views.',
    video: 'vpOp2sUzmYg',
  },
].map((place) => ({
  ...place,
  ...munnarPhotos[place.id],
  regionId: 'munnar',
  circuitId: place.group,
  curatedPhotosOnly: true,
  details: {
    description: place.description,
    ...(place.duration ? { duration: place.duration } : {}),
    ...(place.cost ? { cost: place.cost } : {}),
    ...(place.tip ? { tip: place.tip } : {}),
    ...(place.video ? { video: place.video } : {}),
    ...(place.additionalVideos ? { additionalVideos: place.additionalVideos } : {}),
  },
}))

