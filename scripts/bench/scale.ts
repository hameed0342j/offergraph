// Scale benchmark: 10k -> 1M sightseeing records built from the real Dubai corpus.
// Each synthetic city draws real listings as templates and re-lists some of them through other channels,
// perturbed the way resellers rewrite listings (titles reworded, prices moved, inclusions dropped,
// operator names respelled). The generator knows the true product of every record, so accuracy at scale
// is measured against that truth (B-cubed precision/recall over product clusters).
// Records are processed in shards by city, the natural partition: no blocking key crosses a city.
// Usage: npx tsx scripts/bench/scale.ts [--sizes 10000,100000,1000000]
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { APP_DIR } from '../lib/env'
import { loadOffers } from '../lib/corpus'
import { parseOffer } from '../../src/engine/match/extract'
import { runPipeline } from '../../src/engine/match/cascade'
import type { SupplierOffer } from '../../src/engine/match/model'

const arg = process.argv.indexOf('--sizes')
const SIZES = arg > 0 ? process.argv[arg + 1].split(',').map(Number) : [10_000, 100_000, 1_000_000]

let seed = 7
const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const pick = <T>(xs: T[]) => xs[Math.floor(rnd() * xs.length)]

// templates: real listings with their options, and each listing's true-product key inside a city
const real = loadOffers()
const listings = new Map<string, SupplierOffer[]>()
for (const o of real) listings.set(o.productCode, [...(listings.get(o.productCode) ?? []), o])
const templates = [...listings.values()]
const truthKey = new Map<string, string>() // productCode -> product key within a city
for (const [code, opts] of listings) {
  const f = parseOffer(opts[0]).f
  truthKey.set(code, f.kind.value === 'ticket' && f.primary.value ? `ticket:${f.primary.value}` : `listing:${code}`)
}

const PREFIX = ['', '', '', 'Dubai: ', 'Best of ', 'Skip the line: ', 'From Dubai: ', '[Instant] ']
const SUFFIX = ['', '', '', ' - Best Price', ' (Instant Ticket)', ' with Hotel Pickup', ' | Top Rated', ' Tour']
const LEGAL = [' LLC', ' L.L.C', ' Tourism', ' Tours', ' FZE', '']

function perturbTitle(t: string): string {
  const w = t.split(' ')
  if (w.length > 4 && rnd() < 0.3) w.splice(1 + Math.floor(rnd() * (w.length - 2)), 1) // drop a word
  if (w.length > 3 && rnd() < 0.2) {
    const i = Math.floor(rnd() * (w.length - 1))
    ;[w[i], w[i + 1]] = [w[i + 1], w[i]] // swap neighbours
  }
  let s = w.join(' ')
  if (rnd() < 0.15) {
    const i = Math.floor(rnd() * s.length)
    s = s.slice(0, i) + s.slice(i + 1) // typo
  }
  if (rnd() < 0.2) s = s.toUpperCase() === s ? s : rnd() < 0.5 ? s.toLowerCase() : s.replace(/\b\w/g, (c) => c.toUpperCase())
  return pick(PREFIX) + s + pick(SUFFIX)
}
const respell = (op: string) => op.replace(/\s+(LLC|L\.L\.C\.?|Tourism|Tours|FZE)\.?$/i, '') + pick(LEGAL)

interface Rec {
  offer: SupplierOffer
  truth: string
}

function city(c: number, size: number): Rec[] {
  const out: Rec[] = []
  let k = 0
  while (out.length < size) {
    const t = pick(templates)
    const truth = `${c}|${truthKey.get(t[0].productCode)}`
    const copies = 1 + (rnd() < 0.35 ? 1 + Math.floor(rnd() * 3) : 0) // 35% of products are listed 2-4 times
    for (let cp = 0; cp < copies && out.length < size; cp++) {
      const code = `c${c}-${k++}-${t[0].productCode}`
      const op = cp === 0 ? t[0].supplier : respell(t[0].supplier)
      const title = cp === 0 ? t[0].title : perturbTitle(t[0].title)
      for (const o of t) {
        if (out.length >= size) break
        out.push({
          truth,
          offer: {
            ...o,
            id: `${code}:${o.optionCode}`,
            channel: 'synthetic',
            productCode: code,
            supplier: op,
            title,
            price: o.price === null ? null : Math.round(o.price * (cp === 0 ? 1 : 0.88 + rnd() * 0.24) * 100) / 100,
            inclusions: cp === 0 ? o.inclusions : o.inclusions.filter(() => rnd() > 0.25),
            exclusions: cp === 0 ? o.exclusions : o.exclusions.filter(() => rnd() > 0.25),
          },
        })
      }
    }
  }
  return out
}

/** city sizes: a few Dubai-sized cities and a long tail (Zipf-like), summing to n */
function citySizes(n: number): number[] {
  const sizes: number[] = []
  let left = n
  for (let r = 1; left > 0; r++) {
    const s = Math.min(left, Math.max(200, Math.round(6000 / Math.sqrt(r))))
    sizes.push(s)
    left -= s
  }
  return sizes
}

function bcubed(recs: Rec[], cluster: Map<string, number>) {
  // B-cubed: per record, precision = share of its predicted cluster with its true product; recall = share of its true product inside its predicted cluster
  const byPred = new Map<number, Rec[]>()
  const byTrue = new Map<string, number>()
  for (const r of recs) {
    const p = cluster.get(r.offer.id)!
    byPred.set(p, [...(byPred.get(p) ?? []), r])
    byTrue.set(r.truth, (byTrue.get(r.truth) ?? 0) + 1)
  }
  let P = 0
  let R = 0
  for (const members of byPred.values()) {
    const count = new Map<string, number>()
    for (const m of members) count.set(m.truth, (count.get(m.truth) ?? 0) + 1)
    for (const m of members) {
      const same = count.get(m.truth)!
      P += same / members.length
      R += same / byTrue.get(m.truth)!
    }
  }
  return { precision: P / recs.length, recall: R / recs.length }
}

const results = []
for (const n of SIZES) {
  if (global.gc) global.gc()
  const sizes = citySizes(n)
  const t0 = performance.now()
  const agg = { records: 0, naivePairs: 0, naivePairsPerCity: 0, candidatePairs: 0, keyResolvedPairs: 0, uncertain: 0, products: 0, variants: 0, extract: 0, block: 0, score: 0, group: 0, gen: 0, P: 0, R: 0, peakRss: 0, largestBlock: 0 }
  for (let c = 0; c < sizes.length; c++) {
    const g0 = performance.now()
    const recs = city(c, sizes[c])
    agg.gen += performance.now() - g0
    const r = await runPipeline(
      recs.map((x) => x.offer),
      { arbiter: null, keepDecisions: false },
    )
    const cluster = new Map<string, number>()
    r.products.forEach((p, k) => p.variants.forEach((v) => v.offers.forEach((o) => cluster.set(o.offer.id, k))))
    const b = bcubed(recs, cluster)
    agg.records += recs.length
    agg.naivePairsPerCity += r.block.naivePairs
    agg.candidatePairs += r.block.candidatePairs
    agg.keyResolvedPairs += r.block.keyResolvedPairs
    agg.uncertain += r.stages.review
    agg.products += r.products.length
    agg.variants += r.products.reduce((s, p) => s + p.variants.length, 0)
    agg.extract += r.ms.extract
    agg.block += r.ms.block
    agg.score += r.ms.score
    agg.group += r.ms.group
    agg.largestBlock = Math.max(agg.largestBlock, r.block.largestBlock)
    agg.P += b.precision * recs.length
    agg.R += b.recall * recs.length
    agg.peakRss = Math.max(agg.peakRss, process.memoryUsage().rss)
  }
  const total = performance.now() - t0
  const P = agg.P / agg.records
  const R = agg.R / agg.records
  const res = {
    records: agg.records,
    cities: sizes.length,
    largestCity: sizes[0],
    naivePairs: (agg.records * (agg.records - 1)) / 2,
    candidatePairs: agg.candidatePairs,
    keyResolvedPairs: agg.keyResolvedPairs,
    pairsPerRecord: +(agg.candidatePairs / agg.records).toFixed(1),
    largestBlock: agg.largestBlock,
    uncertainPairs: agg.uncertain,
    uncertainPer1000: +((agg.uncertain / agg.records) * 1000).toFixed(1),
    products: agg.products,
    variants: agg.variants,
    ms: { generate: Math.round(agg.gen), extract: Math.round(agg.extract), block: Math.round(agg.block), score: Math.round(agg.score), group: Math.round(agg.group), matchTotal: Math.round(total - agg.gen) },
    recordsPerSecond: Math.round(agg.records / ((total - agg.gen) / 1000)),
    peakRssMB: Math.round(agg.peakRss / 1048576),
    bcubed: { precision: +P.toFixed(4), recall: +R.toFixed(4), f1: +((2 * P * R) / (P + R)).toFixed(4) },
  }
  results.push(res)
  console.log(JSON.stringify(res))
}

writeFileSync(
  join(APP_DIR, 'public', 'bench', 'scale.json'),
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      machine: `${process.platform} ${process.arch}, Node ${process.version}, single thread`,
      method:
        'Real Viator Dubai listings used as templates across synthetic cities (Zipf-sized, largest about Dubai). 35% of products are re-listed 2-4 times with reworded titles, prices moved ±12%, a quarter of inclusions dropped and operator names respelled. Accuracy is B-cubed against the generator truth; LLM off (uncertain pairs counted, not sent).',
      templates: { listings: templates.length, offers: real.length },
      results,
    },
    null,
    1,
  ),
)
