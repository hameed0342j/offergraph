// Round 2 sightseeing model: Attraction/Experience -> Product -> Variant -> Offer.
//
// Two relations, kept apart on purpose:
//   same product  = the same bookable thing. An attraction ticket (Burj Khalifa, Dubai Frame) is the same
//                   product whichever reseller sells it; an operator-run experience (a desert safari, a city
//                   tour) is the same product only when the same operator runs it.
//   same variant  = same product AND identical inclusions (level, time slot, transfer, meal, add-ons, ...).
// Offers in one variant can be compared like-for-like on price and terms; offers in different variants
// can't, however similar their titles look.

export type Channel = 'viator' | 'hotelbeds' | 'tbo' | 'synthetic'

/** One bookable option from one supplier listing, as normalised from a feed. */
export interface SupplierOffer {
  id: string // `${channel}:${productCode}:${optionCode}`
  channel: Channel
  supplier: string // the operator or reseller selling it
  supplierRef: string | null
  productCode: string
  optionCode: string
  title: string // listing title
  optionTitle: string | null // option (variant) name inside the listing
  description: string
  inclusions: string[]
  exclusions: string[]
  durationMin: number | null
  durationMax: number | null
  price: number | null // adult price in `currency`, or the group price when priceBasis is 'group'
  priceBasis: 'person' | 'group'
  /** the supplier's own price and currency when `price` was converted */
  listPrice?: { amount: number; currency: string } | null
  groupSize: number | null // most travellers one group price covers
  currency: string
  cancellation: Cancellation
  pickup: 'everyone' | 'optional' | 'meet' | null
  confirmation: 'instant' | 'manual' | null
  private: boolean | null
  rating: number | null
  reviews: number
  image: string | null
  url: string | null
  checkedAt: number // epoch ms of the supplier response
}

export interface Cancellation {
  kind: 'free' | 'partial' | 'none' | 'unknown'
  hours: number | null // free cancellation until this many hours before the start
  text: string
}

export interface Evidence {
  field: 'title' | 'option' | 'inclusions' | 'exclusions' | 'description' | 'flags' | 'duration' | 'pickup'
  text: string
}

export interface Fact<T> {
  value: T | null // null = the listing does not state it
  evidence: Evidence | null
}

export type Kind = 'ticket' | 'tour' | 'experience' | 'transfer'
export type Slot = 'standard' | 'prime' | 'sunrise' | 'sunset' | 'morning' | 'evening' | 'night'
export type TransferWay = 'none' | 'one-way' | 'round-trip'
export type Meal = 'none' | 'drinks' | 'meal'

/** What a traveller actually gets: the variant axes. Cancellation and price are offer terms, not axes. */
export interface Features {
  primary: Fact<string> // main attraction or experience type (POI id)
  pois: string[] // every attraction the offer includes entry to (sorted)
  kind: Fact<Kind>
  level: Fact<string> // access level or area, e.g. 'L124-125', 'L148', 'L152-154'
  slot: Fact<Slot>
  transfer: Fact<TransferWay>
  transferMode: Fact<'shared' | 'private'>
  meal: Fact<Meal>
  fastTrack: Fact<boolean>
  privateTour: Fact<boolean>
  durationBucket: Fact<string>
  addOns: string[] // attractions beyond the primary one (combos)
  extras: Fact<string[]> // activities bundled into an experience: quad bike, dune buggy, falconry, alcohol package...
  area: Fact<string> // where it runs, when that changes the product: Marina vs Creek cruise, Lehbab vs Al Badayer dunes
  nameTokens: string[] // title tokens without inclusion words, for fuzzy comparison inside a block
}

export interface ParsedSupplierOffer {
  offer: SupplierOffer
  f: Features
  /** normalised option names of every option in this offer's listing (set by annotateListings) */
  siblings?: string[]
  /** this offer's own normalised option name ('' when the listing has a single unnamed option) */
  optionKey?: string
}

export type PairLabel = 'same-variant' | 'same-product' | 'different'

export interface PairDecision {
  a: string
  b: string
  score: number // probability the two offers are the same product
  stage: 'veto' | 'auto-same' | 'auto-different' | 'llm' | 'review'
  label: PairLabel | 'unsure'
  agreed: string[] // axes both state and agree on
  differed: string[] // axes both state and disagree on
  reason: string
}

export interface Variant {
  id: string
  name: string
  fingerprint: string
  offers: ParsedSupplierOffer[]
}

export interface Product {
  id: string
  name: string
  primary: string
  kind: Kind
  operator: string | null // set for operator-run experiences
  variants: Variant[]
  suppliers: string[]
  listings: number
}
