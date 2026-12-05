// Build the Dubai sightseeing catalog from the crawled corpus: run the cascade (LLM answers come from
// the disk cache filled by scripts/eval/arbitrate.ts), shape products -> variants -> offers with
// evidence, and publish per-attraction payloads to Redis (supplier content stays out of git).
// Aggregate statistics (no supplier content) go to public/bench/catalog.json for the deck and site.
// Usage: npx tsx scripts/build/catalog.ts [--dry] [--live-llm]
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Redis } from '@upstash/redis'
import { loadEnv, APP_DIR } from '../lib/env'
import { loadOffers } from '../lib/corpus'
import { loadFx } from '../lib/fx'
import { callGemini, diskCache, GEMINI_MODEL } from '../lib/llm'
import { runPipeline } from '../../src/engine/match/cascade'
import { makeArbiter, type CallResult } from '../../src/engine/match/arbiter'
import { buildProduct, summarize, type CatalogProduct } from '../../src/engine/match/catalog'
import { POI_BY_ID, TARGET_POIS } from '../../src/data/dubai/poi'

loadEnv()
const DRY = process.argv.includes('--dry')
const LIVE = process.argv.includes('--live-llm')
const VERSION = 'v1'
const PER_POI = 400

// cache-only by default: an uncached uncertain pair goes to review instead of costing a call
const offline = async (): Promise<CallResult> => ({ text: '{"answers":[]}', inputTokens: 0, outputTokens: 0 })
const arbiter = makeArbiter({ model: GEMINI_MODEL, call: LIVE ? callGemini : offline, cache: diskCache(), batchSize: 20, concurrency: 3 })

const offers = loadOffers()
const t0 = performance.now()
const r = await runPipeline(offers, { arbiter })
console.log(`pipeline ${Math.round(performance.now() - t0)} ms`, r.stages, r.llm)

const products = r.products.map((p) => buildProduct(p, r.decisions))
const byPoi = new Map<string, CatalogProduct[]>()
for (const p of products) byPoi.set(p.primary, [...(byPoi.get(p.primary) ?? []), p])
for (const list of byPoi.values()) list.sort((a, b) => b.reviews - a.reviews || b.listings - a.listings)

// --- statistics: price dispersion inside identical variants (the like-for-like comparison)
const multi = products.flatMap((p) => p.variants).filter((v) => v.suppliers > 1 && v.min && v.max)
const spreads = multi.map((v) => v.max! / v.min! - 1).sort((a, b) => a - b)
const q = (xs: number[], p: number) => (xs.length ? xs[Math.min(xs.length - 1, Math.floor(p * xs.length))] : null)
const termsDiffer = multi.filter((v) => new Set(v.offers.map((o) => o.cancellation)).size > 1).length
// pairwise, as TourTruth measured it: every pair of offers from different sellers inside one identical variant
let pairs = 0, pairs10 = 0, pairsTerms = 0
const pairGaps: number[] = []
const savings: number[] = [] // cheapest identical offer vs the variant's median offer
for (const v of multi) {
  const os = v.offers.filter((o) => o.price !== null)
  for (let i = 0; i < os.length; i++)
    for (let j = i + 1; j < os.length; j++) {
      if (os[i].operator === os[j].operator) continue
      const lo = Math.min(os[i].price!, os[j].price!), hi = Math.max(os[i].price!, os[j].price!)
      pairs++
      pairGaps.push(hi / lo - 1)
      if (hi / lo - 1 >= 0.1) pairs10++
      if (os[i].cancellation !== os[j].cancellation) pairsTerms++
    }
  const ps = os.map((o) => o.price!).sort((a, b) => a - b)
  const med = ps[Math.floor(ps.length / 2)]
  if (med > 0) savings.push(1 - ps[0] / med)
}
pairGaps.sort((a, b) => a - b)
savings.sort((a, b) => a - b)
const listingsByPoi = new Map<string, Set<string>>()
for (const p of products) for (const v of p.variants) for (const o of v.offers) listingsByPoi.set(p.primary, (listingsByPoi.get(p.primary) ?? new Set()).add(o.id.split(':')[1]))

const pois = [...byPoi.entries()]
  .filter(([id]) => POI_BY_ID.has(id))
  .map(([id, list]) => ({
    id,
    name: POI_BY_ID.get(id)!.name,
    kind: POI_BY_ID.get(id)!.kind,
    target: TARGET_POIS.includes(id),
    listings: listingsByPoi.get(id)?.size ?? 0,
    offers: list.reduce((s, p) => s + p.variants.reduce((t, v) => t + v.offers.length, 0), 0),
    products: list.length,
    variants: list.reduce((s, p) => s + p.variants.length, 0),
    multiSupplierVariants: list.flatMap((p) => p.variants).filter((v) => v.suppliers > 1).length,
  }))
  .sort((a, b) => Number(b.target) - Number(a.target) || b.listings - a.listings)

const stats = {
  builtAt: new Date().toISOString(),
  source: 'Viator Partner API, Dubai (destination 828); listings mentioning a major attraction or experience in the title, all options priced',
  offers: offers.length,
  listings: new Set(offers.map((o) => o.productCode)).size,
  operators: new Set(offers.map((o) => o.supplier)).size,
  products: products.length,
  variants: products.reduce((s, p) => s + p.variants.length, 0),
  stages: r.stages,
  block: { naivePairs: r.block.naivePairs, candidatePairs: r.block.candidatePairs, keyResolvedPairs: r.block.keyResolvedPairs, ms: Math.round(r.block.ms) },
  pipelineMs: Math.round(r.ms.total),
  llm: r.llm,
  likeForLike: {
    variantsWithSeveralSuppliers: multi.length,
    medianSpread: q(spreads, 0.5),
    p75Spread: q(spreads, 0.75),
    shareSpreadAtLeast10pct: multi.length ? spreads.filter((s) => s >= 0.1).length / multi.length : null,
    shareCancellationTermsDiffer: multi.length ? termsDiffer / multi.length : null,
    sellerPairs: pairs,
    pairShareGapAtLeast10pct: pairs ? pairs10 / pairs : null,
    pairMedianGap: q(pairGaps, 0.5),
    pairShareTermsDiffer: pairs ? pairsTerms / pairs : null,
    medianSavingCheapestVsMedianOffer: q(savings, 0.5),
    method: 'Offers grouped by identical fingerprint (same attraction, level, slot, transfer, meal, add-ons, extras); prices converted to USD (ECB rates, AED peg); group (per-vehicle) prices kept apart.',
  },
  pois,
  fx: await loadFx(),
}
writeFileSync(join(APP_DIR, 'public', 'bench', 'catalog.json'), JSON.stringify(stats, null, 1))
console.log(JSON.stringify({ ...stats, pois: pois.slice(0, 16) }, null, 1))

// --- publish
const payloadSizes: number[] = []
const index: Record<string, string> = {}
const details: Record<string, string> = {}
// products whose offers include an attraction they are not built around: tours and combos with its ticket
const related = new Map<string, CatalogProduct[]>()
for (const p of products) for (const poi of p.includes) if (poi !== p.primary) related.set(poi, [...(related.get(poi) ?? []), p])
const publish = (p: CatalogProduct) => {
  if (details[p.id]) return
  const s = JSON.stringify(p)
  payloadSizes.push(s.length)
  details[p.id] = s
}
for (const poi of new Set([...byPoi.keys(), ...related.keys()])) {
  if (!POI_BY_ID.has(poi)) continue
  const top = (byPoi.get(poi) ?? []).slice(0, PER_POI)
  const rel = (related.get(poi) ?? []).sort((a, b) => b.reviews - a.reviews).slice(0, 60)
  index[poi] = JSON.stringify({ products: top.map(summarize), related: rel.map(summarize) })
  top.forEach(publish)
  rel.forEach(publish)
}
payloadSizes.sort((a, b) => b - a)
console.log('largest product payloads (KB):', payloadSizes.slice(0, 5).map((s) => Math.round(s / 1024)), 'index sizes (KB):', Object.fromEntries(Object.entries(index).map(([k, v]) => [k, Math.round(v.length / 1024)]).filter(([, v]) => (v as number) > 50)))
if (DRY) process.exit(0)

const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL
const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN
if (!url || !token) throw new Error('No Redis credentials in .env.local')
const db = new Redis({ url, token })
const ns = `og:cat:${VERSION}:dubai`
// write the new version beside the old, then switch the pointer, so readers never see a half-built catalog
const build = `${ns}:${Date.now().toString(36)}`
for (const [poi, v] of Object.entries(index)) await db.set(`${build}:idx:${poi}`, v)
const ids = Object.keys(details)
for (let k = 0; k < ids.length; k += 20) await db.hset(`${build}:prod`, Object.fromEntries(ids.slice(k, k + 20).map((id) => [id, details[id]])))
await db.set(`${build}:meta`, JSON.stringify(stats))
const previous = await db.get<string>(`${ns}:current`)
await db.set(`${ns}:current`, build)
if (previous && previous !== build) {
  const old = await db.keys(`${previous}:*`)
  if (old.length) await db.del(...old)
}
console.log(`published ${ids.length} products in ${Object.keys(index).length} attractions as ${build}`)
