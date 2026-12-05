// SupplierOffer -> variant axes, each with the text that proves it.
// Authority order: the option name (what was actually picked) > the listing title > stated inclusions
// > exclusions (negative evidence). Conditional inclusions ("if selected", "optional upgrade") describe
// other options of the listing, so they never count. Descriptions are marketing copy and are not used
// for variant axes.
import { DUBAI_POIS, POI_BY_ID, poiText, type Poi } from '../../data/dubai/poi'
import { tokens } from '../text'
import type { Evidence, Fact, Features, Kind, Meal, ParsedSupplierOffer, Slot, SupplierOffer, TransferWay } from './model'

interface Src {
  field: Evidence['field']
  text: string
  low: string
}

const CONDITIONAL = /\b(if (selected|chosen|option|you|booked)|only if|if applicable|optional|upgrade|upon request|on request|at (an )?extra|additional (cost|charge)|can be added|add-on available)\b/

function sources(o: SupplierOffer): { option: Src[]; title: Src[]; inc: Src[]; exc: Src[] } {
  const mk = (field: Evidence['field'], t: string): Src => ({ field, text: t, low: poiText(t) })
  return {
    option: o.optionTitle ? [mk('option', o.optionTitle)] : [],
    title: [mk('title', o.title)],
    inc: o.inclusions.filter((t) => !CONDITIONAL.test(t.toLowerCase())).map((t) => mk('inclusions', t)),
    exc: o.exclusions.map((t) => mk('exclusions', t)),
  }
}

const fact = <T>(value: T | null, s: Src | null): Fact<T> => ({ value, evidence: s ? { field: s.field, text: s.text.slice(0, 160) } : null })
const first = (srcs: Src[], re: RegExp) => srcs.find((s) => re.test(s.low)) ?? null

// phrases that make a listing a tour even when it also says "entry" or "ticket" (a full-day tour with Burj entry)
const TOUR_STRONG = /\b(city tour|full[- ]day|half[- ]day|day tour|day trip|layover|private tour|guided tour|walking tour|sightseeing|tour of|excursion|tour package)\b/
const TOUR = /\b(tour|tours|half[- ]day|full[- ]day|day trip|sightseeing|excursion|guided|city tour)\b/
const TICKET = /\b(tickets?|admission|entry|entrance|pass|at the top|skip[- ]the[- ]line|access)\b/
const TRANSFER_ONLY = /\b(airport|hotel)\b.*\btransfers?\b|\btransfers? (from|to|between)\b/
const NEG_BEFORE = /\b(without|no|excluding|except|minus|w\/o)\s+(the\s+)?$/

/** POIs a text includes entry to: mentioned, not negated ("without Burj Khalifa"), and for attractions
 * with entry words, an entry word present (a photo stop outside is not a visit). */
function entered(s: Src): Poi[] {
  const out: { p: Poi; i: number }[] = []
  for (const p of DUBAI_POIS) {
    const m = p.aliases.exec(s.low) ?? (s.field === 'option' && p.optionAliases ? p.optionAliases.exec(s.low) : null)
    if (!m) continue
    const before = s.low.slice(Math.max(0, m.index - 14), m.index)
    if (NEG_BEFORE.test(before)) continue
    if (/\bphoto stop\b/.test(s.low) && !/\b(ticket|entry|admission)\b/.test(s.low)) continue
    // entry words must sit near the name: "cruise with Burj Khalifa views" is not a ticket
    if (p.entryWords && (s.field === 'title' || s.field === 'option')) {
      const win = s.low.slice(Math.max(0, m.index - 40), m.index + m[0].length + 40).replace(m[0], ' ')
      if (s.field === 'title' ? !p.entryWords.test(win) : /\bviews?\b|photo|backdrop|dinner|lunch|cruise|yacht|fireworks?|new year|\bnye\b/.test(win) && !p.entryWords.test(win)) continue
    }
    out.push({ p, i: m.index })
  }
  return out.sort((a, b) => a.i - b.i).map((x) => x.p)
}

/** Apply an extractor to the option alone, then the title, then the rest: the option is what was bought. */
function byAuthority<T>(srcs: Src[], fn: (s: Src[]) => Fact<T>): Fact<T> {
  for (const field of ['option', 'title'] as const) {
    const r = fn(srcs.filter((s) => s.field === field))
    if (r.value !== null) return r
  }
  return fn(srcs.filter((s) => s.field !== 'option' && s.field !== 'title'))
}

function level(srcs: Src[], primary: string | null): Fact<string> {
  return byAuthority(srcs, (s) => levelIn(s, primary))
}

function levelIn(srcs: Src[], primary: string | null): Fact<string> {
  if (primary === 'burj-khalifa') {
    // the highest level named decides the tier: "124+125+148" is a 148 ticket
    const s152 = first(srcs, /\b15[234](th)?\b|sky lounge|\blounge\b/)
    if (s152) return fact('L152-154', s152)
    const s148 = first(srcs, /\b148(th)?\b|at the top sky\b|\bsky\b.*\bburj\b/)
    if (s148) return fact('L148', s148)
    const s124 = first(srcs, /\b12[45](th)?\b|at the top\b|observation deck/)
    if (s124) return fact('L124-125', s124)
    return fact<string>(null, null)
  }
  const generic: [string, RegExp][] = [
    ['edge-walk', /edge ?walk/],
    ['sky-slide', /sky ?slide|glass? (slide|ride)/],
    ['with-drink', /\bcheers?\b|champagne|sparkling|bubbly|\bmocktail/],
    ['private-cabin', /private cabin|private pod/],
    ['vip', /\bvip\b|premium|platinum|gold\b/],
  ]
  for (const [v, re] of generic) {
    const s = first(srcs, re)
    if (s) return fact(v, s)
  }
  return fact<string>(null, null)
}

function slot(srcs: Src[]): Fact<Slot> {
  return byAuthority(srcs, slotIn)
}

function slotIn(srcs: Src[]): Fact<Slot> {
  const order: [Slot, RegExp][] = [
    ['standard', /non[- ]?(prime|peak)|normal (hours?|time)|off[- ]?peak|standard (time|hours?)|regular (time|hours?)|general admission/],
    ['sunrise', /sunrise/],
    ['sunset', /sunset/],
    ['prime', /\bprime\b|\bpeak hours?\b/],
    ['morning', /\bmorning\b|\bam\b/],
    ['evening', /\bevening\b/],
    ['night', /\bnight\b|overnight|\bpm\b/],
  ]
  for (const [v, re] of order) {
    const s = first(srcs, re)
    if (s) return fact(v, s)
  }
  return fact<Slot>(null, null)
}

function transfer(o: SupplierOffer, way: Src[], all: Src[], exc: Src[], kind: Kind | null): { way: Fact<TransferWay>; mode: Fact<'shared' | 'private'> } {
  const NONE = /\bwithout (hotel )?(transfers?|transport\w*|pick ?-?ups?)|\bno (hotel )?(transfers?|pick ?-?ups?)\b|(transfers?|transport\w*|pick ?-?ups?) (is |are )?not included|ticket only|tickets only|entry only|admission only|self[- ]transfer/
  const RT = /\b(0?2|two)[- ]?ways?\b|round[- ]?trip|return transfers?|pick ?-?up (and|&) drop ?-?off|both ways/
  const OW = /\b(0?1|one)[- ]?way\b|drop[- ]?off only|pick ?-?up only/
  const ANY = /\btransfers?\b|\btransport(ation)?\b|pick ?-?ups?\b|drop ?-?offs?\b|chauffeur|\bdriver\b/
  // "Tickets with Transfer Option": the listing sells transfer as one option among others, so the title
  // says nothing about this option; only the option text decides, and silence there means no transfer
  const OPTIONAL = /\b(transfers?|transport\w*|pick ?-?ups?)\s*(options?|optional)\b|\boptional\s+(hotel\s+)?(transfers?|transport\w*|pick ?-?ups?|pickup)|\b(with|and) (transfer|transport|pick ?-?up)s? options?\b/
  const titleOptional = way.find((s) => s.field === 'title' && OPTIONAL.test(s.low))
  if (titleOptional) {
    way = way.filter((s) => s.field !== 'title')
    if (way.length && !way.some((s) => ANY.test(s.low) || NONE.test(s.low)))
      return { way: fact('none', titleOptional), mode: fact<'shared' | 'private'>(null, null) }
  }
  let w: Fact<TransferWay> = fact<TransferWay>(null, null)
  const none = first(way, NONE)
  if (none) w = fact('none', none)
  else {
    const rt = first(way, RT)
    const ow = first(way, OW)
    const any = first(way, ANY)
    if (rt && ANY.test(rt.low)) w = fact('round-trip', rt)
    else if (ow && ANY.test(ow.low)) w = fact('one-way', ow)
    else if (any) w = fact('round-trip', any)
    else {
      const ex = first(exc, ANY)
      if (ex) w = fact('none', ex)
      else if (o.pickup === 'everyone') w = { value: 'round-trip', evidence: { field: 'pickup', text: 'Pickup offered to every traveller' } }
      else if (o.pickup === 'meet') w = { value: 'none', evidence: { field: 'pickup', text: 'Meet at the start point' } }
      else if (kind === 'ticket') {
        const t = way.find((s) => s.field === 'title' && TICKET.test(s.low))
        if (t) w = fact('none', t) // a ticket that never mentions transport is a ticket only (weaker)
      }
    }
  }
  let m: Fact<'shared' | 'private'> = fact<'shared' | 'private'>(null, null)
  if (w.value && w.value !== 'none') {
    const pvt = first(all, /(private|pvt\.?) (round[- ]trip )?(transfers?|car|vehicle|transport\w*|pick ?-?up|chauffeur)|\bchauffeur\b|\bsuv\b|luxury (car|transfers?|vehicle)/)
    const shr = first(all, /shared (transfers?|transport\w*|pick ?-?up|shuttle)|\bsic\b|seat[- ]in[- ]coach|\bshuttle\b/)
    if (pvt) m = fact('private', pvt)
    else if (shr) m = fact('shared', shr)
  }
  return { way: w, mode: m }
}

const EXTRAS: [string, RegExp][] = [
  ['quad bike', /\b(quad ?bik\w*|atv|quad)\b/],
  ['dune buggy', /\b(dune )?buggy|buggies|polaris|can[- ]am\b/],
  ['falconry', /\bfalcon\w*/],
  ['hummer', /\bhummer\b/],
  ['alcohol', /\balcohol\w*|unlimited (beer|wine|drinks)|open bar\b/],
  ['upper deck', /\bupper deck|vip deck|top deck\b/],
  ['horse ride', /\bhorse ?(back )?rid\w*/],
]
const OPTIONALLY = /\b(optional|without|no|excluding|except|add[- ]?on|extra cost|at extra)\W+(\w+\W+){0,2}$/

/** activities bundled in: stated in the option or title, not marked optional or negated */
function extras(axis: Src[]): Fact<string[]> {
  const found = new Map<string, Src>()
  for (const s of axis)
    for (const [name, re] of EXTRAS) {
      const m = re.exec(s.low)
      if (!m || found.has(name)) continue
      if (OPTIONALLY.test(s.low.slice(Math.max(0, m.index - 30), m.index))) continue
      if (/^\W*(optional|at extra|extra cost)/.test(s.low.slice(m.index + m[0].length, m.index + m[0].length + 14))) continue
      found.set(name, s)
    }
  const names = [...found.keys()].sort()
  return names.length ? { value: names, evidence: { field: found.get(names[0])!.field, text: found.get(names[0])!.text.slice(0, 160) } } : { value: [], evidence: null }
}

// "3 combo tour", "Combo Tickets": a bundle whose parts we could not name is not comparable with anything
const COMBO = /\bcombo\b|\b[2-9] ?(in ?1|parks?|attractions?|tickets? combo)\b/
function withCombo(x: Fact<string[]>, axis: Src[], named: number): Fact<string[]> {
  if (named >= 2) return x
  const s = first(axis, COMBO)
  if (!s) return x
  return { value: [...(x.value ?? []), 'unnamed combo parts'].sort(), evidence: x.evidence ?? { field: s.field, text: s.text.slice(0, 160) } }
}

const AREAS: [string, RegExp][] = [
  ['Marina', /\bmarina\b/],
  ['Creek', /\bcreek\b/],
  ['Canal', /\bcanal\b/],
  ['Lehbab', /\blehbab\b/],
  ['Al Badayer', /\bbadayer\b/],
  ['Al Awir', /\b(al )?awir\b/],
  ['Hatta', /\bhatta\b/],
  ['Fossil Rock', /\bfossil rock\b/],
]
function area(axis: Src[]): Fact<string> {
  for (const [name, re] of AREAS) {
    const s = first(axis, re)
    if (s) return fact(name, s)
  }
  return fact<string>(null, null)
}

function meal(axis: Src[], inc: Src[], exc: Src[]): Fact<Meal> {
  const MEAL = /\b(dinner|lunch|breakfast|brunch|bbq|barbe?cue|buffet|meal|high tea|afternoon tea|royal tea)\b/
  const s = first(axis, MEAL) ?? first(inc, MEAL)
  if (s && !/\bnot included|excluded|own expense|purchase\b/.test(s.low)) return fact('meal', s)
  const d = first(inc, /\b(drinks?|beverages?|refreshments?|soft drinks?|water|coffee|tea|juice)\b/)
  if (d) return fact('drinks', d)
  const ex = first(exc, /\b(food|meals?|dinner|lunch|drinks?)\b/)
  if (ex) return fact('none', ex)
  return fact<Meal>(null, null)
}

export function durationBucket(min: number | null, max: number | null): string | null {
  const m = max ?? min
  if (m === null) return null
  if (m <= 120) return '≤2h'
  if (m <= 300) return '2–5h'
  if (m <= 600) return 'half/full day'
  if (m < 1440) return 'full day+'
  return 'multi-day'
}

const INCLUSION_WORDS = new Set(
  tokens(
    'ticket tickets admission entry entrance pass access with without and or plus incl including transfer transfers transport pickup pick up drop off ' +
      'private shared hotel round trip one two way ways 1 2 option options multiple level floor floors th prime non normal hour hours time sunrise sunset ' +
      'morning evening night vip premium skip line fast track express dinner lunch breakfast bbq buffet meal drinks combo tour tours day half full ' +
      'guided guide experience dubai uae best top rated instant confirmation e ticket mobile',
  ),
)

export function extract(o: SupplierOffer): Features {
  const s = sources(o)
  const axis = [...s.option, ...s.title] // what this option is
  const titlePois = entered(s.title[0])
  const optPois = s.option.length ? entered(s.option[0]) : []
  const optNeg = s.option.length ? DUBAI_POIS.filter((p) => p.aliases.test(s.option[0].low) && !optPois.includes(p)) : []
  // The option is what the traveller buys. When it names attractions, those are the entries, whatever
  // the listing title promises ("Miracle Garden & Global Village" listing, option "Global Village Ticket
  // Only"). "Tour only" / "transfer only" options include no entries. Negated mentions are removed.
  const optAttractions = optPois.filter((p) => p.kind === 'attraction')
  const noEntries =
    s.option.length > 0 &&
    !optAttractions.length &&
    /\b(tour|transfers?|ride|cruise|drive|transport) only\b|\bwithout (the )?(entry |entrance |admission )?tickets?\b|\bno (entry )?tickets?\b|\btickets? not included\b/.test(s.option[0].low)
  const titleAttractions = titlePois.filter((p) => p.kind === 'attraction')
  // the option may name only part of a combo by its level ("Level 148 & Sky Views" on a Burj listing)
  const hinted = s.option.length ? titleAttractions.filter((p) => !optAttractions.includes(p) && p.optionHints?.test(s.option[0].low)) : []
  const attractions = noEntries ? [] : optAttractions.length ? [...optAttractions, ...hinted] : titleAttractions
  const poiSet = new Map<string, Poi>()
  for (const p of [...titlePois.filter((p) => p.kind === 'experience'), ...optPois.filter((p) => p.kind === 'experience'), ...attractions]) if (!optNeg.includes(p)) poiSet.set(p.id, p)
  const pois = [...poiSet.values()]
  const tourWords = first(axis, TOUR)
  const experience = pois.find((p) => p.kind === 'experience')
  const attraction = pois.find((p) => p.kind === 'attraction')

  let kind: Fact<Kind>
  if (TRANSFER_ONLY.test(s.title[0].low) && !attraction && !experience) kind = fact('transfer', s.title[0])
  else if (experience && (experience.id !== 'city-tour' || !attraction || tourWords)) kind = fact(experience.id === 'city-tour' ? 'tour' : 'experience', s.title[0])
  else if (TOUR_STRONG.test(s.title[0].low)) kind = fact('tour', s.title[0])
  else if (tourWords && !TICKET.test(s.title[0].low)) kind = fact('tour', tourWords)
  else if (attraction) kind = fact('ticket', first(axis, TICKET) ?? s.title[0])
  else if (tourWords) kind = fact('tour', tourWords)
  else kind = fact<Kind>(null, null)

  // a sightseeing tour with no named experience type is a city tour, whatever it stops at
  const primaryPoi =
    kind.value === 'tour' ? experience ?? POI_BY_ID.get('city-tour')! : kind.value === 'experience' ? experience ?? attraction ?? null : attraction ?? experience ?? null
  const primary = primaryPoi ? fact(primaryPoi.id, s.title[0]) : fact<string>(null, null)
  const entryPois = pois.filter((p) => p.kind === 'attraction').map((p) => p.id)
  const addOns = entryPois.filter((id) => id !== primaryPoi?.id).sort()
  const tr = transfer(o, axis, [...axis, ...s.inc], s.exc, kind.value)
  const fast = first(axis, /x ?press|fast[- ]?track|skip[- ](the[- ])?(ticket[- ])?lines?|priority (access|entry|lane)|\bexpress\b/)
  const pvtText = first(axis, /\b(private|pvt\.?)(?! (transfers?|car|vehicle|transport\w*|pick ?-?up|chauffeur))\b/)
  const privateTour: Fact<boolean> = pvtText ? fact(true, pvtText) : o.private !== null ? { value: o.private, evidence: { field: 'flags', text: o.private ? 'Supplier flag: private tour' : 'Supplier flag: shared' } } : fact<boolean>(null, null)
  const db = durationBucket(o.durationMin, o.durationMax)
  return {
    primary,
    pois: entryPois.sort(),
    kind,
    level: level(axis, entryPois.includes('burj-khalifa') ? 'burj-khalifa' : primaryPoi?.id ?? null),
    slot: slot(axis),
    transfer: tr.way,
    transferMode: tr.mode,
    meal: meal(axis, s.inc, s.exc),
    fastTrack: fast ? fact(true, fast) : fact<boolean>(null, null),
    privateTour,
    durationBucket: db ? { value: db, evidence: { field: 'duration', text: `${o.durationMin ?? '?'}–${o.durationMax ?? '?'} min` } } : fact<string>(null, null),
    addOns,
    extras: withCombo(kind.value === 'ticket' ? { value: [], evidence: null } : extras(axis), axis, entryPois.length),
    area: kind.value === 'ticket' ? fact<string>(null, null) : area(axis),
    nameTokens: [...new Set(tokens(o.title).filter((t) => !INCLUSION_WORDS.has(t) && !/^\d+$/.test(t)))],
  }
}

export const parseOffer = (offer: SupplierOffer): ParsedSupplierOffer => ({ offer, f: extract(offer) })

/** Listing-level context: the menu of options a listing offers. A product re-listed elsewhere keeps its
 * option menu; two different products of one operator rarely share it. Idempotent. */
export function annotateListings(parsed: ParsedSupplierOffer[]): void {
  const menus = new Map<string, Set<string>>()
  const key = (p: ParsedSupplierOffer) => `${p.offer.channel}:${p.offer.productCode}`
  for (const p of parsed) {
    p.optionKey = p.offer.optionTitle ? tokens(p.offer.optionTitle).join(' ') : ''
    const k = key(p)
    let m = menus.get(k)
    if (!m) menus.set(k, (m = new Set()))
    if (p.optionKey) m.add(p.optionKey)
  }
  for (const p of parsed) p.siblings = [...menus.get(key(p))!]

  // Contrast between options: when some options of a listing name a transfer and this one doesn't, the
  // transfer is what the others add, so this option has none (the title's "with transfers" covers the
  // listing, not every option). Only applies when the value came from the title.
  const byListing = new Map<string, ParsedSupplierOffer[]>()
  for (const p of parsed) byListing.set(key(p), [...(byListing.get(key(p)) ?? []), p])
  const TRANSFER = /\btransfers?\b|\btransport\w*|pick ?-?ups?\b|drop ?-?offs?\b|\b(1|2|one|two)[- ]?ways?\b/
  for (const opts of byListing.values()) {
    if (opts.length < 2) continue
    const says = opts.map((p) => !!p.offer.optionTitle && TRANSFER.test(p.offer.optionTitle.toLowerCase()))
    if (!says.some(Boolean) || says.every(Boolean)) continue
    opts.forEach((p, k) => {
      if (says[k] || p.f.transfer.evidence?.field !== 'title' || p.f.transfer.value === 'none') return
      p.f.transfer = { value: 'none', evidence: { field: 'option', text: `Other options of this listing add a transfer; "${p.offer.optionTitle ?? 'this option'}" does not` } }
      p.f.transferMode = { value: null, evidence: null }
    })
  }
}
export const poiName = (id: string | null) => (id ? POI_BY_ID.get(id)?.name ?? id : '?')
