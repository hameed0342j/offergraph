// Evaluate sightseeing matching against human labels on real Dubai offer pairs.
//   1. pull answers from Redis -> data/labels/labels-v1.json (slot ids A1, B1, C1, D1; never names)
//   2. gold = the majority answer of everyone who labelled a pair ("can't tell" and "other" don't vote;
//      ties are disputed). Pairs labelled by one person count with that person's answer, so partial work
//      from any slot is used. Disputed, "other" and all-"can't tell" pairs go to data/labels/review-v1.json
//      for the team to settle together.
//   3. agreement: Krippendorff's alpha across all labellers (handles 2-4 people and missing answers),
//      plus Cohen's kappa for every pair of labellers with at least 10 pairs in common
//   4. fit the product-score weights on half the pairs; report every system on the other half
//   5. systems: rules only, LLM on every pair, cascade (rules + LLM on the uncertain band)
// Writes public/bench/match.json. Usage: npx tsx scripts/eval/match.ts [--offline] [--no-llm]
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Redis } from '@upstash/redis'
import { loadEnv, APP_DIR } from '../lib/env'
import { loadOffers } from '../lib/corpus'
import { callGemini, diskCache, GEMINI_MODEL } from '../lib/llm'
import { parseOffer } from '../../src/engine/match/extract'
import { fingerprint, runPipeline, type Arbiter } from '../../src/engine/match/cascade'
import { makeArbiter } from '../../src/engine/match/arbiter'
import { fitWeights, FEATURE_NAMES, HIGH, LOW, operatorRelation, pairFeatures, WEIGHTS, type Weights } from '../../src/engine/match/score'
import type { PairLabel, ParsedSupplierOffer, Product } from '../../src/engine/match/model'

loadEnv()
const OFFLINE = process.argv.includes('--offline')
const NO_LLM = process.argv.includes('--no-llm')
const LABEL_DIR = join(APP_DIR, 'data', 'labels')
const MIN_GOLD = 150
type Answer = PairLabel | 'cant-tell' | 'other'
interface PairRef {
  id: string
  stratum: string
  a: string
  b: string
}
interface LabelRow {
  pair: string
  labeller: string
  label: Answer
  ms: number | null
  note?: string
}

const set = JSON.parse(readFileSync(join(LABEL_DIR, 'pairs-v1.json'), 'utf8')) as { overlap: number; pairs: PairRef[] }

// ---- 1. answers
async function pullLabels(): Promise<LabelRow[]> {
  const file = join(LABEL_DIR, 'labels-v1.json')
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN
  if (OFFLINE || !url || !token) return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).labels : []
  const db = new Redis({ url, token })
  const names = ((await db.smembers('og:label:v1:labellers')) as string[]).sort()
  const rows: LabelRow[] = []
  const perSlot: Record<string, number> = {}
  for (const name of names) {
    const h = (await db.hgetall<Record<string, unknown>>(`og:label:v1:ans:${name}`)) ?? {}
    const entries = Object.entries(h).map(([pair, v]) => [pair, typeof v === 'string' ? JSON.parse(v) : v] as [string, { label: Answer; slot: string; ms: number | null; note?: string }])
    if (!entries.length) continue
    // the slot most of this person's answers were given under
    const count: Record<string, number> = {}
    for (const [, v] of entries) count[v.slot] = (count[v.slot] ?? 0) + 1
    const slot = Object.entries(count).sort((x, y) => y[1] - x[1])[0][0]
    const id = `${slot}${(perSlot[slot] = (perSlot[slot] ?? 0) + 1)}`
    for (const [pair, v] of entries) rows.push({ pair, labeller: id, label: v.label, ms: v.ms, ...(v.note ? { note: v.note } : {}) })
  }
  if (rows.length) writeFileSync(file, JSON.stringify({ version: 'v1', pulledAt: new Date().toISOString(), labels: rows.sort((x, y) => x.pair.localeCompare(y.pair) || x.labeller.localeCompare(y.labeller)) }, null, 1))
  return rows
}

// ---- 2. gold labels and 3. agreement
const decides = (l: Answer): l is PairLabel => l !== 'cant-tell' && l !== 'other'

function goldOf(rows: LabelRow[]) {
  const by = new Map<string, LabelRow[]>()
  for (const r of rows) by.set(r.pair, [...(by.get(r.pair) ?? []), r])
  const gold = new Map<string, PairLabel>()
  const review: { pair: string; stratum: string | null; why: string; votes: Record<string, Answer>; notes: Record<string, string> }[] = []
  let disputed = 0
  let cantTell = 0
  let multi = 0
  for (const [pair, rs] of by) {
    if (new Set(rs.map((r) => r.labeller)).size > 1) multi++
    const decided = rs.filter((r) => decides(r.label))
    const tally: Record<string, number> = {}
    for (const r of decided) tally[r.label] = (tally[r.label] ?? 0) + 1
    const [top, votes] = Object.entries(tally).sort((x, y) => y[1] - x[1])[0] ?? [null, 0]
    let why: string | null = null
    if (!decided.length) {
      cantTell++
      why = rs.some((r) => r.label === 'other') ? 'other' : 'cant-tell'
    } else if (votes * 2 <= decided.length) {
      disputed++
      why = 'disputed'
    } else {
      gold.set(pair, top as PairLabel)
      if (decided.length < rs.length && rs.some((r) => r.label === 'other')) why = 'other'
      else if (Object.keys(tally).length > 1) why = 'majority'
    }
    if (why)
      review.push({
        pair,
        stratum: set.pairs.find((p) => p.id === pair)?.stratum ?? null,
        why,
        votes: Object.fromEntries(rs.map((r) => [r.labeller, r.label])),
        notes: Object.fromEntries(rs.filter((r) => r.note).map((r) => [r.labeller, r.note!])),
      })
  }
  return { gold, disputed, cantTell, multi, answered: by.size, review }
}

/** Cohen's kappa between two labellers on the pairs both decided */
function kappa(rows: LabelRow[], x: string, y: string, collapse: (l: PairLabel) => string) {
  const a = new Map<string, string>()
  const b = new Map<string, string>()
  for (const r of rows) if (decides(r.label)) (r.labeller === x ? a : r.labeller === y ? b : new Map()).set(r.pair, collapse(r.label))
  const both = [...a.keys()].filter((k) => b.has(k))
  if (both.length < 10) return null
  const cats = [...new Set([...both.map((k) => a.get(k)!), ...both.map((k) => b.get(k)!)])]
  const po = both.filter((k) => a.get(k) === b.get(k)).length / both.length
  const pe = cats.reduce((s, c) => s + (both.filter((k) => a.get(k) === c).length / both.length) * (both.filter((k) => b.get(k) === c).length / both.length), 0)
  return { n: both.length, agreement: po, kappa: pe === 1 ? 1 : (po - pe) / (1 - pe) }
}

/** Krippendorff's alpha, nominal: any number of labellers, missing answers allowed; units need 2+ values */
function alpha(rows: LabelRow[], collapse: (l: PairLabel) => string): { units: number; alpha: number } | null {
  const by = new Map<string, string[]>()
  for (const r of rows) if (decides(r.label)) by.set(r.pair, [...(by.get(r.pair) ?? []), collapse(r.label)])
  const units = [...by.values()].filter((v) => v.length >= 2)
  if (units.length < 10) return null
  const o = new Map<string, number>() // coincidence matrix, keyed "c|k"
  for (const v of units)
    for (let i = 0; i < v.length; i++)
      for (let j = 0; j < v.length; j++) if (i !== j) o.set(`${v[i]}|${v[j]}`, (o.get(`${v[i]}|${v[j]}`) ?? 0) + 1 / (v.length - 1))
  const nc = new Map<string, number>()
  for (const [key, val] of o) nc.set(key.split('|')[0], (nc.get(key.split('|')[0]) ?? 0) + val)
  const n = [...nc.values()].reduce((s, x) => s + x, 0)
  const observed = [...o].filter(([key]) => key.split('|')[0] !== key.split('|')[1]).reduce((s, [, v]) => s + v, 0)
  const cats = [...nc.keys()]
  let expected = 0
  for (const c of cats) for (const k of cats) if (c !== k) expected += (nc.get(c)! * nc.get(k)!) / (n - 1)
  return { units: units.length, alpha: expected === 0 ? 1 : 1 - observed / expected }
}

// ---- metrics
type Pred = PairLabel
function metrics(ids: string[], gold: Map<string, PairLabel>, pred: (id: string) => Pred | null) {
  const cls: PairLabel[] = ['same-variant', 'same-product', 'different']
  const confusion = cls.map(() => cls.map(() => 0))
  let tp = 0, fp = 0, fn = 0, tn = 0, vtp = 0, vfp = 0, vfn = 0, correct = 0, n = 0
  for (const id of ids) {
    const g = gold.get(id)
    const p = pred(id)
    if (!g || !p) continue
    n++
    confusion[cls.indexOf(g)][cls.indexOf(p)]++
    if (g === p) correct++
    const gs = g !== 'different'
    const ps = p !== 'different'
    if (gs && ps) tp++
    else if (!gs && ps) fp++
    else if (gs && !ps) fn++
    else tn++
    const gv = g === 'same-variant'
    const pv = p === 'same-variant'
    if (gv && pv) vtp++
    else if (!gv && pv) vfp++
    else if (gv && !pv) vfn++
  }
  const div = (x: number, y: number) => (y ? x / y : null)
  const f1 = (p: number | null, r: number | null) => (p !== null && r !== null && p + r ? (2 * p * r) / (p + r) : null)
  const pp = div(tp, tp + fp)
  const pr = div(tp, tp + fn)
  const vp = div(vtp, vtp + vfp)
  const vr = div(vtp, vtp + vfn)
  return {
    n,
    accuracy: div(correct, n),
    product: { precision: pp, recall: pr, f1: f1(pp, pr), falseMergeRate: div(fp, fp + tn), tp, fp, fn, tn },
    variant: { precision: vp, recall: vr, f1: f1(vp, vr) },
    confusion: { classes: cls, rows: confusion },
  }
}

// ---- predictions from a pipeline run: same component -> same product; equal fingerprint -> same variant
function predictor(parsed: ParsedSupplierOffer[], products: Product[]) {
  const where = new Map<string, number>()
  products.forEach((p, k) => p.variants.forEach((v) => v.offers.forEach((o) => where.set(o.offer.id, k))))
  const fp = new Map(parsed.map((p) => [p.offer.id, fingerprint(p)]))
  return (a: string, b: string): Pred | null => {
    if (!where.has(a) || !where.has(b)) return null
    if (where.get(a) !== where.get(b)) return 'different'
    return fp.get(a) === fp.get(b) ? 'same-variant' : 'same-product'
  }
}

const hashHalf = (id: string) => {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619) >>> 0
  return h % 2 === 0 ? 'train' : 'test'
}

// ---- run
const rows = await pullLabels()
const { gold, disputed, cantTell, multi, answered, review } = goldOf(rows)
writeFileSync(join(LABEL_DIR, 'review-v1.json'), JSON.stringify({ version: 'v1', generatedAt: new Date().toISOString(), note: 'pairs for the team to settle together: disputed (no majority), other (has a comment), cant-tell (nobody could decide), majority (decided, but someone disagreed)', pairs: review.sort((x, y) => x.why.localeCompare(y.why) || x.pair.localeCompare(y.pair)) }, null, 1))
const parsed = loadOffers().map(parseOffer)
const byId = new Map(parsed.map((p) => [p.offer.id, p]))
const usable = set.pairs.filter((p) => byId.has(p.a) && byId.has(p.b))
const pairById = new Map(usable.map((p) => [p.id, p]))
const train = usable.filter((p) => hashHalf(p.id) === 'train').map((p) => p.id)
const test = usable.filter((p) => hashHalf(p.id) === 'test').map((p) => p.id)
console.log(`labels: ${rows.length} answers on ${answered} pairs (${multi} by 2+ people) from ${new Set(rows.map((r) => r.labeller)).size} labellers; gold ${gold.size}, disputed ${disputed}, can't tell / other ${cantTell}; ${review.length} pairs in review-v1.json`)

const arbiter: Arbiter | null = NO_LLM ? null : makeArbiter({ model: GEMINI_MODEL, call: callGemini, cache: diskCache(), batchSize: 20, concurrency: 3 })

// weights fitted on the training half: only pairs the score actually decides (one operator or unknown, different listings, not tickets)
const scored = (p: PairRef) => {
  const a = byId.get(p.a)!
  const b = byId.get(p.b)!
  return a.f.kind.value !== 'ticket' && a.f.kind.value === b.f.kind.value && a.f.primary.value === b.f.primary.value && a.offer.productCode !== b.offer.productCode && operatorRelation(a, b) !== 'different'
}
const fitSet = train.map((id) => pairById.get(id)!).filter((p) => gold.has(p.id) && scored(p))
let fitted: Weights | null = null
if (fitSet.length >= 30) {
  fitted = fitWeights(
    fitSet.map((p) => pairFeatures(byId.get(p.a)!, byId.get(p.b)!).x),
    fitSet.map((p) => (gold.get(p.id) === 'different' ? 0 : 1)),
  )
  console.log('fitted weights', Object.fromEntries(FEATURE_NAMES.map((n, i) => [n, +fitted![i].toFixed(2)])))
} else console.log(`only ${fitSet.length} labelled training pairs the score decides: keeping hand weights`)

const w = fitted ?? WEIGHTS
const runs = {
  rules: await runPipeline(parsed, { weights: w, arbiter: null, keepDecisions: false }),
  cascade: arbiter ? await runPipeline(parsed, { weights: w, arbiter, keepDecisions: false }) : null,
}
const predRules = predictor(parsed, runs.rules.products)
const predCascade = runs.cascade ? predictor(parsed, runs.cascade.products) : null

// LLM on every labelled pair, pairwise (the expensive baseline the cascade avoids)
let llmPairs: Map<string, Pred> | null = null
let llmUsage = null
if (arbiter) {
  const items = usable.map((p) => ({ id: p.id, a: byId.get(p.a)!, b: byId.get(p.b)!, reason: '' }))
  const { answers, usage } = await arbiter(items)
  llmUsage = usage
  llmPairs = new Map(answers.filter((a) => a.label !== 'unsure').map((a) => [a.id, a.label as Pred]))
}

const evalIds = fitted ? test : usable.map((p) => p.id)
const ref = (pred: (a: string, b: string) => Pred | null) => (id: string) => {
  const p = pairById.get(id)!
  return pred(p.a, p.b)
}
const systems = [
  { id: 'rules', name: 'Rules only (blocking, vetoes, score; uncertain pairs not merged)', m: metrics(evalIds, gold, ref(predRules)) },
  ...(llmPairs ? [{ id: 'llm-every-pair', name: `LLM on every pair (${GEMINI_MODEL})`, m: metrics(evalIds, gold, (id) => llmPairs!.get(id) ?? null) }] : []),
  ...(predCascade ? [{ id: 'cascade', name: 'Cascade: rules, then LLM on the uncertain band only', m: metrics(evalIds, gold, ref(predCascade)) }] : []),
]

// threshold sweep on the rules-only system (auto-same threshold)
const sweep = []
for (const t of [0.5, 0.6, 0.7, 0.8, 0.85, 0.9, 0.92, 0.95, 0.98]) {
  const r = await runPipeline(parsed, { weights: w, arbiter: null, high: t, low: Math.min(LOW, t - 0.01), keepDecisions: false })
  const m = metrics(evalIds, gold, ref(predictor(parsed, r.products)))
  sweep.push({ threshold: t, ...m.product })
}

// per stratum, best system
const best = predCascade ?? predRules
const strata: Record<string, { n: number; accuracy: number | null; productAccuracy: number | null }> = {}
for (const s of [...new Set(usable.map((p) => p.stratum))]) {
  const ids = usable.filter((p) => p.stratum === s).map((p) => p.id)
  const m = metrics(ids, gold, ref(best))
  strata[s] = { n: m.n, accuracy: m.accuracy, productAccuracy: m.n ? (m.product.tp + m.product.tn) / m.n : null }
}

const ms = rows.map((r) => r.ms).filter((x): x is number => typeof x === 'number' && x > 0 && x < 600_000).sort((a, b) => a - b)
const out = {
  generatedAt: new Date().toISOString(),
  // metrics on a handful of pairs would mislead: publish them once enough pairs are settled
  status: gold.size >= MIN_GOLD ? 'ok' : 'awaiting-labels',
  corpus: {
    source: 'Viator Partner API, destination Dubai (828)',
    offers: parsed.length,
    listings: new Set(parsed.map((p) => p.offer.productCode)).size,
    operators: new Set(parsed.map((p) => p.offer.supplier)).size,
  },
  labels: {
    pairs: set.pairs.length,
    usable: usable.length,
    answered,
    answers: rows.length,
    labellers: [...new Set(rows.map((r) => r.labeller))].sort(),
    gold: gold.size,
    disputed,
    cantTell,
    labelledByTwoOrMore: multi,
    forTeamReview: review.filter((r) => r.why !== 'majority').length,
    medianSecondsPerPair: ms.length ? Math.round(ms[Math.floor(ms.length / 2)] / 100) / 10 : null,
    agreement: (() => {
      const three = alpha(rows, (l) => l)
      const two = alpha(rows, (l) => (l === 'different' ? 'different' : 'same'))
      const ids = [...new Set(rows.map((r) => r.labeller))].sort()
      const pairwise = ids.flatMap((x, i) =>
        ids.slice(i + 1).flatMap((y) => {
          const k3 = kappa(rows, x, y, (l) => l)
          const k2 = kappa(rows, x, y, (l) => (l === 'different' ? 'different' : 'same'))
          return k3 ? [{ a: x, b: y, n: k3.n, agreement: k3.agreement, kappa: k3.kappa, sameProductKappa: k2?.kappa ?? null }] : []
        }),
      )
      return { method: "Krippendorff's alpha (nominal), all labellers", threeClass: three?.alpha ?? null, sameProduct: two?.alpha ?? null, units: three?.units ?? 0, pairwise }
    })(),
  },
  evaluatedOn: fitted ? `held-out half (${evalIds.filter((id) => gold.has(id)).length} gold pairs); weights fitted on the other half (${fitSet.length} pairs)` : `all ${evalIds.filter((id) => gold.has(id)).length} gold pairs, hand-set weights`,
  thresholds: { high: HIGH, low: LOW },
  weights: { names: FEATURE_NAMES, hand: WEIGHTS, fitted },
  systems,
  sweep,
  strata,
  llm: { model: GEMINI_MODEL, everyPairBaseline: llmUsage, cascadeOnCorpus: runs.cascade?.llm ?? null, cascadeStages: runs.cascade?.stages ?? null },
}
writeFileSync(join(APP_DIR, 'public', 'bench', 'match.json'), JSON.stringify(out, null, 1))
console.log(JSON.stringify({ status: out.status, labels: out.labels, systems: systems.map((s) => ({ id: s.id, n: s.m.n, acc: s.m.accuracy, product: s.m.product, variant: s.m.variant })) }, null, 1))
