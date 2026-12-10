// Pair scoring. Two questions, answered separately:
//   1. Same product?  Rules first (same listing, operator veto), then a logistic score over cheap
//      features (weights fitted on labelled pairs) for different listings of one operator or of an
//      unknown operator. The uncertain middle band goes to the LLM arbiter.
//   2. Same variant?  Never guessed pairwise: inside a product, offers share a variant only when their
//      fingerprints (every axis value, "not stated" kept as its own value) are identical.
import { jaccard } from '../text'
import { normOperator, unknownOperator } from './block'
import type { ParsedSupplierOffer, PairDecision, PairLabel } from './model'

export const AXES = ['level', 'slot', 'transfer', 'transferMode', 'meal', 'fastTrack', 'privateTour', 'durationBucket', 'addOns', 'extras', 'area'] as const
export type Axis = (typeof AXES)[number]

export const AXIS_LABEL: Record<Axis, string> = {
  level: 'Access level',
  slot: 'Time slot',
  transfer: 'Transfer',
  transferMode: 'Transfer type',
  meal: 'Meal',
  fastTrack: 'Fast track',
  privateTour: 'Private',
  durationBucket: 'Duration',
  addOns: 'Extra attractions',
  extras: 'Activities included',
  area: 'Area',
}

/** Axis value used for variant identity, with the defaults a listing implies when it says nothing. */
export function axisValue(p: ParsedSupplierOffer, a: Axis): string | null {
  const f = p.f
  const ticket = f.kind.value === 'ticket'
  switch (a) {
    case 'addOns':
      return f.addOns.join('+')
    case 'extras':
      return (f.extras.value ?? []).join('+')
    case 'area':
      return f.area.value
    case 'fastTrack':
    case 'privateTour':
      return String(f[a].value ?? false) // standard entry unless stated
    case 'meal': {
      const v = f.meal.value === 'drinks' ? 'none' : f.meal.value // water or a soft drink is not a variant
      return v ?? (ticket ? 'none' : null)
    }
    case 'level':
      return f.level.value ?? (ticket ? null : 'standard') // "VIP safari" vs a plain one; Burj levels stay explicit
    case 'durationBucket':
      return ticket ? null : f.durationBucket.value // ticket "durations" are visit estimates, not inclusions
    case 'transferMode':
      return f.transfer.value && f.transfer.value !== 'none' ? f.transferMode.value : null
    default:
      return f[a].value as string | null
  }
}

export function show(p: ParsedSupplierOffer, a: Axis): string {
  const v = axisValue(p, a)
  return v === null || v === '' ? (a === 'addOns' || a === 'extras' ? 'none' : 'not stated') : v
}

/** feature vector for the product-level model; index 0 is the bias */
export const FEATURE_NAMES = ['bias', 'nameJaccard', 'nameContain', 'sameOperator', 'duration', 'price', 'axisConflicts', 'optionMenu', 'sameOption'] as const
export type Weights = number[]
// hand-set starting weights; scripts/eval/match.ts refits them on the labelled training split
export let WEIGHTS: Weights = [-7, 3, 2.5, 1, 1, 0.8, -1.2, 4, 1.5]
export const setWeights = (w: Weights) => {
  WEIGHTS = w
}

export interface PairFeatures {
  x: number[]
  sameListing: boolean
  operator: 'same' | 'different' | 'unknown'
  nameJaccard: number
  agreed: Axis[]
  differed: Axis[]
  oneSided: Axis[]
}

function durOverlap(a: ParsedSupplierOffer['offer'], b: ParsedSupplierOffer['offer']): number {
  if (a.durationMin === null || b.durationMin === null) return 0.5
  const aMax = a.durationMax ?? a.durationMin
  const bMax = b.durationMax ?? b.durationMin
  const inter = Math.min(aMax, bMax) - Math.max(a.durationMin, b.durationMin)
  const union = Math.max(aMax, bMax) - Math.min(a.durationMin, b.durationMin)
  if (union <= 0) return 1
  return inter >= 0 ? Math.max(inter / union, Math.abs(a.durationMin - b.durationMin) <= 30 ? 0.8 : 0) : 0
}

// operator identity is a per-offer regex job: cache it so a million pair checks don't redo it
const opCache = new WeakMap<ParsedSupplierOffer, string | null>()
export function operatorKey(p: ParsedSupplierOffer): string | null {
  let k = opCache.get(p)
  if (k === undefined) {
    k = unknownOperator(p.offer.supplier) ? null : normOperator(p.offer.supplier)
    opCache.set(p, k)
  }
  return k
}
export function operatorRelation(a: ParsedSupplierOffer, b: ParsedSupplierOffer): PairFeatures['operator'] {
  const oa = operatorKey(a)
  const ob = operatorKey(b)
  return oa === null || ob === null ? 'unknown' : oa === ob ? 'same' : 'different'
}

export function pairFeatures(a: ParsedSupplierOffer, b: ParsedSupplierOffer): PairFeatures {
  const operator = operatorRelation(a, b)
  const sameListing = a.offer.channel === b.offer.channel && a.offer.productCode === b.offer.productCode
  const ta = a.f.nameTokens
  const tb = b.f.nameTokens
  const nameJaccard = jaccard(ta, tb)
  const sb = new Set(tb)
  const shared = ta.filter((t) => sb.has(t)).length
  const contain = ta.length && tb.length ? shared / Math.min(ta.length, tb.length) : 0
  const pa = a.offer.price
  const pb = b.offer.price
  const price = pa && pb ? Math.min(pa, pb) / Math.max(pa, pb) : 0.5
  const agreed: Axis[] = []
  const differed: Axis[] = []
  const oneSided: Axis[] = []
  for (const ax of AXES) {
    const va = axisValue(a, ax)
    const vb = axisValue(b, ax)
    if (va === null && vb === null) continue
    if (va === null || vb === null) oneSided.push(ax)
    else if (va === vb) agreed.push(ax)
    else differed.push(ax)
  }
  // option menus: identical menus are the strongest sign of one product listed twice; unknown when unnamed
  const ma = a.siblings ?? []
  const mb = b.siblings ?? []
  const menu = ma.length && mb.length ? jaccard(ma, mb) : 0.5
  const sameOption = a.optionKey && b.optionKey ? (a.optionKey === b.optionKey ? 1 : 0) : 0.5
  return {
    x: [1, nameJaccard, contain, operator === 'same' ? 1 : 0, durOverlap(a.offer, b.offer), price, differed.length, menu, sameOption],
    sameListing,
    operator,
    nameJaccard,
    agreed,
    differed,
    oneSided,
  }
}

export const sigmoid = (z: number) => 1 / (1 + Math.exp(-z))
export const productScore = (x: number[], w: Weights = WEIGHTS) => sigmoid(x.reduce((s, xi, i) => s + xi * (w[i] ?? 0), 0))

export const HIGH = 0.92
export const LOW = 0.3

/** variant label for a pair already judged the same product */
const variantLabel = (pf: PairFeatures): PairLabel => (pf.differed.length || pf.oneSided.length ? 'same-product' : 'same-variant')

/**
 * Decision for one candidate pair. Stage 'llm' means the cascade should ask the arbiter; 'review' goes
 * straight to a person.
 */
export function decide(a: ParsedSupplierOffer, b: ParsedSupplierOffer, w: Weights = WEIGHTS, high = HIGH, low = LOW): PairDecision & { pf: PairFeatures | null } {
  const ka = a.f.kind.value
  const kb = b.f.kind.value
  const ids = { a: a.offer.id, b: b.offer.id }
  if (a.f.primary.value !== b.f.primary.value || ka !== kb) return { ...ids, score: 0, agreed: [], differed: [], pf: null, stage: 'veto', label: 'different', reason: 'Different attraction or product type' }
  const sameListing = a.offer.channel === b.offer.channel && a.offer.productCode === b.offer.productCode
  // fast path: an operator-run experience from a different operator is a different product (the veto),
  // unless title and price are near-identical, which looks like one tour resold: a person decides that
  if (!sameListing && ka !== 'ticket' && operatorRelation(a, b) === 'different') {
    const j = jaccard(a.f.nameTokens, b.f.nameTokens)
    const pa = a.offer.price
    const pb = b.offer.price
    const base = { ...ids, score: 0, agreed: [], differed: [], pf: null }
    if (j >= 0.85 && pa && pb && Math.abs(pa - pb) / Math.max(pa, pb) <= 0.03)
      return { ...base, score: j, stage: 'review', label: 'unsure', reason: `Near-identical title and price from two operators (${a.offer.supplier} / ${b.offer.supplier}): possible resale of one tour` }
    return { ...base, stage: 'veto', label: 'different', reason: `Different operators run these (${a.offer.supplier} vs ${b.offer.supplier})` }
  }
  const pf = pairFeatures(a, b)
  const score = sameListing ? 1 : productScore(pf.x, w)
  const base = { ...ids, score, agreed: pf.agreed, differed: pf.differed, pf }
  if (sameListing) return { ...base, stage: 'auto-same', label: variantLabel(pf), reason: 'Options of one listing' }
  if (ka === 'ticket') return { ...base, stage: 'auto-same', label: variantLabel(pf), reason: `Both are tickets for ${a.f.primary.value}` }
  if (score >= high) return { ...base, stage: 'auto-same', label: variantLabel(pf), reason: `Score ${score.toFixed(2)} ≥ ${high}` }
  if (score <= low) return { ...base, stage: 'auto-different', label: 'different', reason: `Score ${score.toFixed(2)} ≤ ${low}` }
  return { ...base, stage: 'llm', label: 'unsure', reason: `Score ${score.toFixed(2)} between ${low} and ${high}` }
}

/** Logistic regression by gradient descent (small, dependency-free, deterministic). */
export function fitWeights(xs: number[][], ys: number[], init: Weights = WEIGHTS, epochs = 4000, lr = 0.5, l2 = 0.001): Weights {
  const w = [...init]
  const n = xs.length
  if (!n) return w
  for (let e = 0; e < epochs; e++) {
    const g = new Array(w.length).fill(0)
    for (let k = 0; k < n; k++) {
      const err = productScore(xs[k], w) - ys[k]
      for (let i = 0; i < w.length; i++) g[i] += err * xs[k][i]
    }
    for (let i = 0; i < w.length; i++) w[i] -= lr * (g[i] / n + (i ? l2 * w[i] : 0))
  }
  return w
}
