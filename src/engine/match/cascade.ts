// The matching cascade: extract -> block -> rules -> LLM (uncertain band only) -> human review.
// Products come from union-find over "same product" decisions; variants are exact fingerprints inside a
// product, so two offers share a variant only when every axis matches (unstated stays unstated).
import { forEachCandidate, type BlockStats } from './block'
import { annotateListings, parseOffer, poiName } from './extract'
import type { PairDecision, PairLabel, ParsedSupplierOffer, Product, SupplierOffer, Variant } from './model'
import { AXES, AXIS_LABEL, axisValue, decide, HIGH, LOW, WEIGHTS, type Axis, type Weights } from './score'

export interface ArbiterItem {
  id: string
  a: ParsedSupplierOffer
  b: ParsedSupplierOffer
  reason: string
}
export interface ArbiterAnswer {
  id: string
  label: PairLabel | 'unsure'
  reason: string
}
export interface LlmUsage {
  model: string
  calls: number
  pairs: number
  inputTokens: number
  outputTokens: number
  cached: number
  ms: number
}
export type Arbiter = (items: ArbiterItem[]) => Promise<{ answers: ArbiterAnswer[]; usage: LlmUsage }>

export interface PipelineOptions {
  arbiter?: Arbiter | null
  weights?: Weights
  high?: number
  low?: number
  keepDecisions?: boolean // false for the 1M benchmark: count, don't store
  maxLlmPairs?: number // budget guard: beyond this, uncertain pairs go to review
}

export interface PipelineResult {
  parsed: ParsedSupplierOffer[]
  products: Product[]
  decisions: PairDecision[]
  review: PairDecision[]
  block: BlockStats
  stages: Record<PairDecision['stage'], number>
  llm: LlmUsage | null
  ms: { extract: number; block: number; score: number; llm: number; group: number; total: number }
}

class DSU {
  p: Int32Array
  constructor(n: number) {
    this.p = new Int32Array(n)
    for (let i = 0; i < n; i++) this.p[i] = i
  }
  find(x: number): number {
    while (this.p[x] !== x) x = this.p[x] = this.p[this.p[x]]
    return x
  }
  union(a: number, b: number) {
    const ra = this.find(a)
    const rb = this.find(b)
    if (ra !== rb) this.p[ra] = rb
  }
}

export async function runPipeline(offers: SupplierOffer[] | ParsedSupplierOffer[], opt: PipelineOptions = {}): Promise<PipelineResult> {
  const T = performance.now()
  const parsed = (offers[0] && 'f' in offers[0] ? offers : (offers as SupplierOffer[]).map(parseOffer)) as ParsedSupplierOffer[]
  annotateListings(parsed)
  const tExtract = performance.now()
  const w = opt.weights ?? WEIGHTS
  const high = opt.high ?? HIGH
  const low = opt.low ?? LOW
  const keep = opt.keepDecisions ?? true
  const dsu = new DSU(parsed.length)
  const decisions: PairDecision[] = []
  const stages: Record<PairDecision['stage'], number> = { veto: 0, 'auto-same': 0, 'auto-different': 0, llm: 0, review: 0 }
  const uncertain: { i: number; j: number; d: PairDecision }[] = []
  const review: PairDecision[] = []
  let scoreMs = 0
  const block = forEachCandidate(
    parsed,
    (i, j) => {
      const t = performance.now()
      const { pf: _pf, ...d } = decide(parsed[i], parsed[j], w, high, low)
      void _pf
      scoreMs += performance.now() - t
      if (d.stage === 'llm') uncertain.push({ i, j, d })
      else {
        stages[d.stage]++
        if (d.label === 'same-variant' || d.label === 'same-product') dsu.union(i, j)
        if (d.stage === 'review') review.push(d)
        if (keep) decisions.push(d)
      }
    },
    // R1: every ticket for one attraction is the same product; variants come from fingerprints
    (members) => {
      for (let k = 1; k < members.length; k++) dsu.union(members[0], members[k])
    },
  )
  block.ms -= scoreMs

  // LLM arbiter for the uncertain band, within budget; the rest goes to human review
  const tLlm = performance.now()
  let llm: LlmUsage | null = null
  const budget = opt.maxLlmPairs ?? Infinity
  const toLlm = opt.arbiter ? uncertain.slice(0, budget) : []
  const overflow = opt.arbiter ? uncertain.slice(budget) : uncertain
  if (toLlm.length && opt.arbiter) {
    const { answers, usage } = await opt.arbiter(toLlm.map((u, k) => ({ id: String(k), a: parsed[u.i], b: parsed[u.j], reason: u.d.reason })))
    llm = usage
    const byId = new Map(answers.map((a) => [a.id, a]))
    toLlm.forEach((u, k) => {
      const ans = byId.get(String(k))
      if (!ans || ans.label === 'unsure') {
        const d = { ...u.d, stage: 'review' as const, label: 'unsure' as const, reason: ans ? `LLM unsure: ${ans.reason}` : u.d.reason }
        stages.review++
        review.push(d)
        if (keep) decisions.push(d)
        return
      }
      stages.llm++
      // the LLM may not overrule a stated conflict: a differing axis can never be "same variant"
      const label: PairLabel = ans.label === 'same-variant' && u.d.differed.length ? 'same-product' : ans.label
      if (label !== 'different') dsu.union(u.i, u.j)
      if (keep) decisions.push({ ...u.d, stage: 'llm', label, reason: ans.reason })
    })
  }
  for (const u of overflow) {
    const d = { ...u.d, stage: 'review' as const }
    stages.review++
    review.push(d)
    if (keep) decisions.push(d)
  }
  const tGroup = performance.now()
  const products = group(parsed, dsu)
  const end = performance.now()
  return {
    parsed,
    products,
    decisions,
    review,
    block,
    stages,
    llm,
    ms: { extract: tExtract - T, block: block.ms, score: scoreMs, llm: tGroup - tLlm, group: end - tGroup, total: end - T },
  }
}

/** a variant's fingerprint: every axis value, '?' where the listing doesn't say */
export function fingerprint(p: ParsedSupplierOffer): string {
  // price basis rides along: a group price and a per-person price are never compared like-for-like
  return AXES.map((a) => axisValue(p, a) ?? '?').join('|') + (p.offer.priceBasis === 'group' ? '|group' : '')
}

export const LEVEL_NAME: Record<string, string> = { 'L124-125': 'Levels 124–125', L148: 'Level 148', 'L152-154': 'Levels 152–154 lounge', 'edge-walk': 'Edge Walk', 'sky-slide': 'Sky slide', 'private-cabin': 'Private cabin', vip: 'VIP', 'with-drink': 'With a drink', standard: 'Standard' }

export function variantName(p: ParsedSupplierOffer): string {
  const f = p.f
  const parts: string[] = []
  if (f.level.value) parts.push(LEVEL_NAME[f.level.value] ?? f.level.value)
  if (f.slot.value && f.slot.value !== 'standard') parts.push(f.slot.value === 'prime' ? 'prime time' : f.slot.value)
  if (f.slot.value === 'standard') parts.push('non-prime')
  if (f.fastTrack.value) parts.push('fast track')
  if (f.privateTour.value) parts.push('private')
  if (f.meal.value === 'meal') parts.push('with meal')
  if (f.extras.value?.length) parts.push('with ' + f.extras.value.join(' + '))
  if (f.area.value) parts.push(f.area.value)
  if (f.addOns.length) parts.push('+ ' + f.addOns.map(poiName).join(' + '))
  if (f.transfer.value === 'round-trip') parts.push(f.transferMode.value === 'private' ? 'private return transfer' : 'return transfer')
  if (f.transfer.value === 'one-way') parts.push('one-way transfer')
  if (f.transfer.value === 'none') parts.push('no transfer')
  if (f.transfer.value === null) parts.push('transfer not stated')
  if (f.kind.value !== 'ticket' && f.durationBucket.value) parts.push(f.durationBucket.value)
  if (p.offer.priceBasis === 'group') parts.push(p.offer.groupSize ? `price per group of up to ${p.offer.groupSize}` : 'price per group')
  const s = parts.join(', ') || 'Standard'
  return s.charAt(0).toUpperCase() + s.slice(1)
}

function group(parsed: ParsedSupplierOffer[], dsu: DSU): Product[] {
  const byRoot = new Map<number, number[]>()
  parsed.forEach((_, i) => {
    const r = dsu.find(i)
    let g = byRoot.get(r)
    if (!g) byRoot.set(r, (g = []))
    g.push(i)
  })
  const products: Product[] = []
  for (const idx of byRoot.values()) {
    const members = idx.map((i) => parsed[i])
    const head = members[0]
    const variants = new Map<string, ParsedSupplierOffer[]>()
    for (const m of members) {
      const fp = fingerprint(m)
      let v = variants.get(fp)
      if (!v) variants.set(fp, (v = []))
      v.push(m)
    }
    const kind = head.f.kind.value ?? 'tour'
    const operators = [...new Set(members.map((m) => m.offer.supplier))]
    const vs: Variant[] = [...variants.entries()].map(([fp, offers]) => ({
      id: `${head.offer.productCode}~${hash(fp)}`,
      name: variantName(offers[0]),
      fingerprint: fp,
      offers: offers.sort((a, b) => (a.offer.price ?? Infinity) - (b.offer.price ?? Infinity)),
    }))
    vs.sort((a, b) => (a.offers[0].offer.price ?? Infinity) - (b.offers[0].offer.price ?? Infinity))
    products.push({
      id: `${head.f.primary.value ?? 'x'}:${head.offer.productCode}`,
      name: kind === 'ticket' ? poiName(head.f.primary.value) : shortestTitle(members),
      primary: head.f.primary.value ?? '?',
      kind,
      operator: kind === 'ticket' ? null : operators[0] ?? null,
      variants: vs,
      suppliers: operators,
      listings: new Set(members.map((m) => `${m.offer.channel}:${m.offer.productCode}`)).size,
    })
  }
  return products.sort((a, b) => b.listings - a.listings)
}

const shortestTitle = (m: ParsedSupplierOffer[]) => m.map((x) => x.offer.title).sort((a, b) => a.length - b.length)[0]
function hash(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0
  return h.toString(36)
}

export { AXES, AXIS_LABEL, type Axis }
