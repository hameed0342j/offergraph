// Dubai points of interest and experience types: the blocking keys for sightseeing matching.
// Names, aliases and approximate coordinates of public places; no supplier data here.

export type PoiKind = 'attraction' | 'experience'

export interface Poi {
  id: string
  name: string
  kind: PoiKind // attraction = one physical place with its own ticket; experience = a product type many operators run
  category: 'viewpoint' | 'museum' | 'aquarium' | 'theme park' | 'water park' | 'garden' | 'market' | 'desert' | 'cruise' | 'landmark' | 'adventure' | 'tour'
  aliases: RegExp // matched against lower-cased title + option text
  lat: number
  lon: number
  /** a tour that merely stops outside is not a visit: these words must appear to count it as entry */
  entryWords?: RegExp
  /** short names ("Global", "MG", "Burj") that only identify the attraction inside an option title */
  optionAliases?: RegExp
  /** option words that imply this attraction when the listing title names it ("Level 148" on a Burj listing) */
  optionHints?: RegExp
}

const re = (s: string) => new RegExp(`\\b(?:${s})\\b`, 'i')

export const DUBAI_POIS: Poi[] = [
  { id: 'burj-khalifa', name: 'Burj Khalifa At The Top', kind: 'attraction', category: 'viewpoint', aliases: re('burj khalifa|at the top|burj kalifa|burj khalifah'), lat: 25.1972, lon: 55.2744, entryWords: re('ticket|tickets|entry|admission|at the top|floors?|levels?|observation|deck|lounge|12[45](th)?|148(th)?|15[234](th)?|sky'), optionAliases: re('burj(?!\\s*(al\\s*arab|lake|park|plaza|views?))|bk'), optionHints: re('(level|floor|l) ?(12[45]|148|15[234])(th)?|(12[45]|148|15[234])(th)?( floor| level)?|sky lounge|at the top') },
  { id: 'dubai-frame', name: 'Dubai Frame', kind: 'attraction', category: 'viewpoint', aliases: re('dubai frame'), lat: 25.2354, lon: 55.3003, entryWords: re('ticket|tickets|entry|admission|inside'), optionAliases: re('frame') },
  { id: 'museum-of-the-future', name: 'Museum of the Future', kind: 'attraction', category: 'museum', aliases: re('museum of the future|motf'), lat: 25.2195, lon: 55.2819, entryWords: re('ticket|tickets|entry|admission|inside'), optionAliases: re('museum of future|future museum') },
  { id: 'dubai-aquarium', name: 'Dubai Aquarium & Underwater Zoo', kind: 'attraction', category: 'aquarium', aliases: re('dubai aquarium|underwater zoo|dubai mall aquarium'), lat: 25.1975, lon: 55.279, optionAliases: re('(?<!chambers |atlantis )aquarium') },
  { id: 'ain-dubai', name: 'Ain Dubai', kind: 'attraction', category: 'viewpoint', aliases: re('ain dubai'), lat: 25.0806, lon: 55.1206 },
  { id: 'the-view-palm', name: 'The View at The Palm', kind: 'attraction', category: 'viewpoint', aliases: re('the view at the palm|view at the palm|the view palm'), lat: 25.1126, lon: 55.139, optionAliases: re('view at (the )?palm|palm view|the view palm') },
  { id: 'sky-views', name: 'Sky Views Dubai', kind: 'attraction', category: 'viewpoint', aliases: re('sky views?(?: dubai)?|edge walk'), lat: 25.201, lon: 55.277 },
  { id: 'aquaventure', name: 'Aquaventure Waterpark', kind: 'attraction', category: 'water park', aliases: re('aqua ?venture'), lat: 25.1323, lon: 55.1173 },
  { id: 'lost-chambers', name: 'The Lost Chambers Aquarium', kind: 'attraction', category: 'aquarium', aliases: re('lost chambers?'), lat: 25.131, lon: 55.1171, optionAliases: re('lost chamber') },
  { id: 'global-village', name: 'Global Village', kind: 'attraction', category: 'market', aliases: re('global village'), lat: 25.071, lon: 55.308, optionAliases: re('global|g\\.?v') },
  { id: 'miracle-garden', name: 'Dubai Miracle Garden', kind: 'attraction', category: 'garden', aliases: re('miracle garden'), lat: 25.0598, lon: 55.2441, optionAliases: re('miracle|m\\.?g') },
  { id: 'butterfly-garden', name: 'Dubai Butterfly Garden', kind: 'attraction', category: 'garden', aliases: re('butterfly garden'), lat: 25.0585, lon: 55.2457, optionAliases: re('butterfly') },
  { id: 'img-worlds', name: 'IMG Worlds of Adventure', kind: 'attraction', category: 'theme park', aliases: re('img worlds?(?: of adventure)?|img world'), lat: 25.0827, lon: 55.3122, optionAliases: re('img') },
  { id: 'ski-dubai', name: 'Ski Dubai', kind: 'attraction', category: 'adventure', aliases: re('ski dubai|snow park'), lat: 25.1181, lon: 55.2006 },
  { id: 'dubai-parks', name: 'Dubai Parks and Resorts', kind: 'attraction', category: 'theme park', aliases: re('dubai parks|motiongate|legoland|real madrid world|bollywood parks'), lat: 24.92, lon: 55.005 },
  { id: 'green-planet', name: 'The Green Planet', kind: 'attraction', category: 'aquarium', aliases: re('green planet'), lat: 25.2112, lon: 55.2532 },
  { id: 'dubai-dolphinarium', name: 'Dubai Dolphinarium', kind: 'attraction', category: 'aquarium', aliases: re('dolphinarium'), lat: 25.2353, lon: 55.3313 },
  { id: 'dubai-fountain', name: 'Dubai Fountain lake ride', kind: 'attraction', category: 'landmark', aliases: re('dubai fountains?|fountain show|burj lake|burj khalifa lake|lake ride'), lat: 25.1953, lon: 55.2747 },
  { id: 'sheikh-zayed-mosque', name: 'Sheikh Zayed Grand Mosque', kind: 'attraction', category: 'landmark', aliases: re('sheikh zayed(?: grand)? mosque|grand mosque'), lat: 24.4129, lon: 54.475 },
  { id: 'ferrari-world', name: 'Ferrari World Abu Dhabi', kind: 'attraction', category: 'theme park', aliases: re('ferrari world'), lat: 24.4838, lon: 54.6071 },
  { id: 'louvre-abu-dhabi', name: 'Louvre Abu Dhabi', kind: 'attraction', category: 'museum', aliases: re('louvre'), lat: 24.5338, lon: 54.3982 },
  // attractions that mostly appear as combo add-ons: listed so a combo's extra entries are seen
  { id: 'aya-universe', name: 'AYA Universe', kind: 'attraction', category: 'museum', aliases: re('aya universe|aya dubai|\\baya\\b'), lat: 25.2093, lon: 55.2542 },
  { id: 'glow-garden', name: 'Dubai Garden Glow', kind: 'attraction', category: 'garden', aliases: re('garden glow|glow garden|glow park'), lat: 25.2245, lon: 55.2967 },
  { id: 'house-of-hype', name: 'House of Hype', kind: 'attraction', category: 'museum', aliases: re('house of hype'), lat: 25.1985, lon: 55.2796 },
  { id: 'arte-museum', name: 'ARTE Museum', kind: 'attraction', category: 'museum', aliases: re('arte mus[eu]+m'), lat: 25.2, lon: 55.27 },
  { id: 'dubai-safari-park', name: 'Dubai Safari Park', kind: 'attraction', category: 'theme park', aliases: re('safari park'), lat: 25.1767, lon: 55.4615 },
  { id: 'crocodile-park', name: 'Dubai Crocodile Park', kind: 'attraction', category: 'theme park', aliases: re('crocodile park'), lat: 25.1793, lon: 55.3478 },
  { id: 'museum-of-illusions', name: 'Museum of Illusions', kind: 'attraction', category: 'museum', aliases: re('museum of illusions?'), lat: 25.2367, lon: 55.3048 },
  { id: 'madame-tussauds', name: 'Madame Tussauds Dubai', kind: 'attraction', category: 'museum', aliases: re('madame tussauds?'), lat: 25.0786, lon: 55.1205 },
  { id: 'la-perle', name: 'La Perle', kind: 'attraction', category: 'landmark', aliases: re('la perle'), lat: 25.2005, lon: 55.2735 },
  { id: 'wild-wadi', name: 'Wild Wadi Waterpark', kind: 'attraction', category: 'water park', aliases: re('wild wadi'), lat: 25.1399, lon: 55.1888 },
  { id: 'laguna-waterpark', name: 'Laguna Waterpark', kind: 'attraction', category: 'water park', aliases: re('laguna water ?park'), lat: 25.2312, lon: 55.2604 },
  { id: 'atlantis-aquarium', name: 'Atlantis Aquarium', kind: 'attraction', category: 'aquarium', aliases: re('atlantis aquarium'), lat: 25.131, lon: 55.1171 },
  // experience types: many operators run their own version, so identity needs the operator too
  { id: 'desert-safari', name: 'Desert safari', kind: 'experience', category: 'desert', aliases: re('desert safari|dune bashing|red dunes?|dune buggy|quad bike|bedouin camp|desert camp|sand ?board\\w*|camel ride'), lat: 24.95, lon: 55.6 },
  { id: 'dhow-cruise', name: 'Dhow and dinner cruise', kind: 'experience', category: 'cruise', aliases: re('dhow|dinner cruise|cruise party|boat party|marina cruise|creek cruise'), lat: 25.0805, lon: 55.1403 },
  { id: 'burj-dining', name: 'Dining at Burj Khalifa', kind: 'experience', category: 'landmark', aliases: re('atmosphere|high tea|burj khalifa restaurants?|dinner at (the )?burj'), lat: 25.1972, lon: 55.2744 },
  { id: 'hot-air-balloon', name: 'Hot air balloon', kind: 'experience', category: 'adventure', aliases: re('hot air balloon|balloon ride'), lat: 24.95, lon: 55.55 },
  { id: 'helicopter', name: 'Helicopter tour', kind: 'experience', category: 'adventure', aliases: re('helicopter'), lat: 25.25, lon: 55.33 },
  { id: 'yacht', name: 'Yacht cruise', kind: 'experience', category: 'cruise', aliases: re('yacht'), lat: 25.08, lon: 55.14 },
  { id: 'water-sports', name: 'Water sports', kind: 'experience', category: 'adventure', aliases: re('jet ?ski\\w*|jetski\\w*|flyboard\\w*|parasail\\w*|seabob|kayak\\w*|paddle ?board\\w*|banana boat|donut ride'), lat: 25.08, lon: 55.13 },
  { id: 'photoshoot', name: 'Photoshoot', kind: 'experience', category: 'tour', aliases: re('photo ?shoot|photo session|photography|photographer|videography|flying (dress|gown)|instagram tour'), lat: 25.2, lon: 55.27 },
  { id: 'food-tour', name: 'Food tour', kind: 'experience', category: 'tour', aliases: re('food tour|food walk|street food|culinary tour|tasting tour'), lat: 25.26, lon: 55.3 },
  { id: 'city-tour', name: 'Dubai city tour', kind: 'experience', category: 'tour', aliases: re('city tour|sightseeing tour|city sightseeing|hop-on hop-off|hop on hop off'), lat: 25.2, lon: 55.27 },
]

export const POI_BY_ID = new Map(DUBAI_POIS.map((p) => [p.id, p]))

/** "Burj Khalifa Lake" is the fountain's lake, not the tower: rewrite before matching. */
export const poiText = (text: string) => text.toLowerCase().replace(/burj khalifa lake/g, 'burj lake')

/** Attractions (and experience types) a text mentions, in order of first mention. */
export function poisIn(text: string): Poi[] {
  const t = poiText(text)
  return DUBAI_POIS.map((p) => ({ p, i: t.search(p.aliases) })).filter((x) => x.i >= 0).sort((a, b) => a.i - b.i).map((x) => x.p)
}

/** The attractions the crawler pulls details and option prices for. */
export const TARGET_POIS = ['burj-khalifa', 'dubai-frame', 'museum-of-the-future', 'dubai-aquarium', 'ain-dubai', 'the-view-palm', 'sky-views', 'aquaventure', 'global-village', 'miracle-garden', 'img-worlds', 'desert-safari', 'dhow-cruise']
