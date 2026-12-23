function commonsPhoto(path, alt, author, license, caption) {
  const filename = path.slice(path.lastIndexOf('/') + 1)
  const licensePath = license.toLowerCase().replace('cc ', '').replace(' ', '/')
  return {
    image: `https://upload.wikimedia.org/wikipedia/commons/thumb/${path}/960px-${filename}`,
    imageAlt: alt,
    imageCredit: {
      author,
      source: `https://commons.wikimedia.org/wiki/File:${filename}`,
      license,
      licenseUrl: `https://creativecommons.org/licenses/${licensePath}/`,
      ...(caption ? { caption } : {}),
    },
  }
}

export const munnarPhotos = {
  'munnar-tea-country': commonsPhoto('4/4e/Photo_point%2C_Munnar.jpg', 'Tea plantations near Munnar', 'Shanmugamp7', 'CC BY-SA 3.0'),
  'eravikulam-national-park': commonsPhoto('6/60/Eravikulam_National_Park_%2849444006652%29.jpg', 'Eravikulam National Park', 'Mike Prince', 'CC BY 2.0'),
  'munnar-tea-museum': commonsPhoto('3/39/Stepwise_processing_of_tea_in_Tea_Museum_%2C_Munnar_12.jpg', 'Exhibit at the Tea Museum in Munnar', 'Harvinder Chandigarh', 'CC BY-SA 4.0'),
  'munnar-photo-point': commonsPhoto('4/4e/Photo_point%2C_Munnar.jpg', 'Tea plantations at Photo Point, Munnar', 'Shanmugamp7', 'CC BY-SA 3.0'),
  'carmelagiri-elephant-park': commonsPhoto('f/fe/Elephant_Ride_In_Carmelagiri_Elephant_Park-1.jpg', 'Elephant at Carmelagiri Elephant Park', 'Kaitha Poo Manam', 'CC BY-SA 4.0'),
  'mattupetty-dam': commonsPhoto('f/fa/Mattupetty_Dam.jpg', 'Mattupetty Dam near Munnar', 'DdraconiandevilL', 'CC BY-SA 3.0'),
  'munnar-echo-point': commonsPhoto('7/75/Echo_Point_in_Munnar.jpg', 'Echo Point in Munnar', 'Ruben Joseph', 'CC BY-SA 3.0'),
  'kundala-lake': commonsPhoto('8/8f/Kundala_Dam_and_Lake.JPG', 'Kundala Dam and Lake', 'Ranjithsiji', 'CC BY-SA 3.0'),
  'kundala-dam': commonsPhoto('8/8f/Kundala_Dam_and_Lake.JPG', 'Kundala Dam and Lake', 'Ranjithsiji', 'CC BY-SA 3.0'),
  'top-station': commonsPhoto('8/8e/Pampadumshola.jpg', 'View from Top Station', 'Varkey Parakkal', 'CC BY-SA 4.0'),
  'lockhart-gap-viewpoint': commonsPhoto('a/a3/Lockhart_Estate_near_Munnar.jpg', 'Lockhart tea estate near Munnar', 'Kondephy', 'CC BY-SA 4.0', 'Nearby Lockhart tea estate'),
  'chinnakanal-waterfalls': commonsPhoto('e/eb/Chinnakanal_Waterfalls_-_panoramio.jpg', 'Chinnakanal Waterfalls', 'www.eatoutzone.com', 'CC BY 3.0'),
  'vattavada-strawberry-farm': commonsPhoto('5/52/Chikku_walk-vattavada.jpg', 'Agricultural landscape in Vattavada', 'CHIKKU', 'CC BY-SA 4.0', 'Vattavada area, not the farm'),
  'vattavada-beauty-viewpoint': commonsPhoto('c/ca/Vattavada_Views%2C_Idukki_-_panoramio.jpg', 'Scenery in Vattavada', 'Jaseem Hamza', 'CC BY 3.0', 'Vattavada area, not necessarily this viewpoint'),
  'pampadum-shola-national-park': commonsPhoto('c/cf/Shola_forest_%40_Pambadum_Shola_National_Park_-_panoramio.jpg', 'Shola forest in Pampadum Shola National Park', 'Jaseem Hamza', 'CC BY 3.0'),
  'anayirangal-dam': commonsPhoto('c/c7/Anayirankal-1.jpg', 'Anayirangal Dam', 'Kerala State Electricity Board', 'CC BY-SA 2.5'),
  'kolukkumalai-jeep-point': commonsPhoto('c/c4/The_Beautiful_landscape_view_from_the_Kolukkumalai_Peak%2C_Munnar.jpg', 'View from Kolukkumalai Peak', 'Jan J George', 'CC BY-SA 4.0', 'Kolukkumalai peak, not the ticket counter'),
  'meesapulimala-trek': commonsPhoto('b/bc/Meesapulimala_treking.jpg', 'Trekking at Meesapulimala', 'Sivakumar1605', 'CC BY-SA 4.0'),
  'muniyara-dolmens': commonsPhoto('1/16/Muniyara_Dolmens_Kerala_01.jpg', 'Muniyara dolmens in Marayoor', 'Sanu N', 'CC BY-SA 4.0'),
  'chinnar-wildlife-sanctuary': commonsPhoto('5/5c/Chinnar_Wildlife_Sanctuary.jpg', 'View from Chinnar Wildlife Sanctuary', 'Matthieu Aubry', 'CC BY-SA 3.0'),
  'marayoor-sharkara-factory': commonsPhoto('5/5a/A_Snap_from_Jaggery_preparation_from_Marayoor_6391.JPG', 'Jaggery preparation in Marayoor', 'Rameshng', 'CC BY-SA 3.0'),
  'bhramaram-viewpoint': commonsPhoto('2/20/Bhramaram_view_Point%2C_Kanthaloor_ksrtmun2k24_%282%29.jpg', 'Bhramaram Viewpoint in Kanthalloor', 'Vinayaraj', 'CC BY-SA 4.0'),
}
