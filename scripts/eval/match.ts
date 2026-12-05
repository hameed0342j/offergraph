// Evaluate sightseeing matching against human labels on real Dubai offer pairs.
//   1. pull answers from Redis -> data/labels/labels-v1.json (slot ids A1/B1, never names)
//   2. gold = labellers' agreed answer (disputed and "can't tell" pairs are excluded and counted)
//   3. agreement between labellers on the shared pairs (Cohen's kappa)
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
type Answer = PairLabel | 'cant-tell'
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
    const entries = Object.entries(h).map(([pair, v]) => [pair, typeof v === 'string' ? JSON.parse(v) : v] as [string, { label: Answer; slot: string; ms: number | null }])
    if (!entries.length) continue
    const slot = entries[0][1].slot === 'B' ? 'B' : 'A'
    const id = `${slot}${(perSlot[slot] = (perSlot[slot] ?? 0) + 1)}`
    for (const [pair, v] of entries) rows.push({ pair, labeller: id, label: v.label, ms: v.ms })
  }
  if (rows.length) writeFileSync(file, JSON.stringify({ version: 'v1', pulledAt: new Date().toISOString(), labels: rows.sort((x, y) => x.pair.localeCompare(y.pair) || x.labeller.localeCompare(y.labeller)) }, null, 1))
  return rows
}

// ---- 2. gold labels and 3. agreement
function goldOf(rows: LabelRow[]) {
  const by = new Map<string, LabelRow[]>()
  for (const r of rows) by.set(r.pair, [...(by.get(r.pair) ?? []), r])
  const gold = new Map<string, PairLabel>()
  let disputed = 0
  let cantTell = 0
  for (const [pair, rs] of by) {
    const decided = rs.filter((r) => r.label !== 'cant-tell')
    if (!decided.length) {
      cantTell++
      continue
    }
    const labels = new Set(decided.map((r) => r.label))
    if (labels.size > 1) {
      disputed++
      continue
    }
    gold.set(pair, decided[0].label as PairLabel)
  }
  return { gold, disputed, cantTell, answered: by.size }
}

function kappa(rows: LabelRow[], collapse: (l: Answer) => string) {
  const a = new Map<string, string>()
  const b = new Map<string, string>()
  for (const r of rows) (r.labeller.startsWith('A') ? a : b).set(r.pair, collapse(r.label))
  const both = [...a.keys()].filter((k) => b.has(k))
  if (both.length < 10) return null
  const cats = [...new Set([...both.map((k) => a.get(k)!), ...both.map((k) => b.get(k)!)])]
  const po = both.filter((k) => a.get(k) === b.get(k)).length / both.length
  const pe = cats.reduce((s, c) => s + (both.filter((k) => a.get(k) === c).length / both.length) * (both.filter((k) => b.get(k) === c).length / both.length), 0)
  return { n: both.length, agreement: po, kappa: pe === 1 ? 1 : (po - pe) / (1 - pe) }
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
const { gold, disputed, cantTell, answered } = goldOf(rows)
const parsed = loadOffers().map(parseOffer)
const byId = new Map(parsed.map((p) => [p.offer.id, p]))
const usable = set.pairs.filter((p) => byId.has(p.a) && byId.has(p.b))
const pairById = new Map(usable.map((p) => [p.id, p]))
const train = usable.filter((p) => hashHalf(p.id) === 'train').map((p) => p.id)
const test = usable.filter((p) => hashHalf(p.id) === 'test').map((p) => p.id)
console.log(`labels: ${rows.length} answers on ${answered} pairs from ${new Set(rows.map((r) => r.labeller)).size} labellers; gold ${gold.size}, disputed ${disputed}, can't tell ${cantTell}`)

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
  status: gold.size ? 'ok' : 'awaiting-labels',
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
    labellers: [...new Set(rows.map((r) => r.labeller))],
    gold: gold.size,
    disputed,
    cantTell,
    medianSecondsPerPair: ms.length ? Math.round(ms[Math.floor(ms.length / 2)] / 100) / 10 : null,
    agreement: {
      threeClass: kappa(rows.filter((r) => r.label !== 'cant-tell'), (l) => l),
      sameProduct: kappa(rows.filter((r) => r.label !== 'cant-tell'), (l) => (l === 'different' ? 'different' : 'same')),
    },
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
