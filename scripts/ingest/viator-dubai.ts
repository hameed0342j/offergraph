// Crawl Viator's Dubai catalog for the Round 2 corpus.
//   stage 1: every Dubai product summary (/products/search, 50 per page)
//   stage 2: details + per-option prices for products tied to the target attractions
// Everything is cached under data/raw/viator (gitignored), so re-runs make no supplier calls.
// Usage: npx tsx scripts/ingest/viator-dubai.ts [--max-pages N] [--max-details N]
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { RAW_DIR, stats, viator } from '../lib/viator'
import { TARGET_POIS, poisIn } from '../../src/data/dubai/poi'

const DUBAI = '828'
const arg = (name: string, dflt: number) => {
  const i = process.argv.indexOf(name)
  return i > 0 ? Number(process.argv[i + 1]) : dflt
}
const MAX_PAGES = arg('--max-pages', 1000)
const MAX_DETAILS = arg('--max-details', 100000)

interface Summary {
  productCode: string
  title: string
  description?: string
  duration?: { fixedDurationInMinutes?: number; variableDurationFromMinutes?: number; variableDurationToMinutes?: number }
  pricing?: { summary?: { fromPrice?: number; fromPriceBeforeDiscount?: number }; currency?: string }
  reviews?: { totalReviews?: number; combinedAverageRating?: number }
  flags?: string[]
  productUrl?: string
  destinations?: { ref: string; primary: boolean }[]
  images?: unknown[]
  confirmationType?: string
  itineraryType?: string
}
interface SearchPage {
  totalCount: number
  products: Summary[]
}

async function pool<T>(items: T[], n: number, fn: (x: T, i: number) => Promise<void>) {
  let next = 0
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (next < items.length) {
        const i = next++
        await fn(items[i], i)
      }
    }),
  )
}

const t0 = Date.now()
// stage 1: summaries
const first = await viator<SearchPage>('search', 'dubai-p1', '/products/search', { filtering: { destination: DUBAI }, sorting: { sort: 'DEFAULT' }, pagination: { start: 1, count: 50 }, currency: 'USD' })
if (!first) throw new Error('no search response')
const pages = Math.min(MAX_PAGES, Math.ceil(first.totalCount / 50))
const summaries = new Map<string, Summary>()
for (const p of first.products) summaries.set(p.productCode, p)
await pool(
  Array.from({ length: pages - 1 }, (_, i) => i + 2),
  4,
  async (page) => {
    const r = await viator<SearchPage>('search', `dubai-p${page}`, '/products/search', { filtering: { destination: DUBAI }, sorting: { sort: 'DEFAULT' }, pagination: { start: (page - 1) * 50 + 1, count: 50 }, currency: 'USD' })
    for (const p of r?.products ?? []) summaries.set(p.productCode, p)
    if (page % 20 === 0) console.log(`  search page ${page}/${pages} (${summaries.size} products)`)
  },
)
console.log(`stage 1: ${summaries.size} of ${first.totalCount} Dubai products in ${pages} pages`)

// stage 2: details + schedules for products tied to the target attractions
const targets = [...summaries.values()].filter((s) => poisIn(`${s.title}`).some((p) => TARGET_POIS.includes(p.id))).slice(0, MAX_DETAILS)
const byPoi: Record<string, number> = {}
for (const s of targets) for (const p of poisIn(s.title)) if (TARGET_POIS.includes(p.id)) byPoi[p.id] = (byPoi[p.id] ?? 0) + 1
console.log(`stage 2: ${targets.length} products mention a target attraction in the title`, byPoi)
let done = 0
await pool(targets, 6, async (s) => {
  await viator('products', s.productCode, `/products/${s.productCode}`)
  await viator('schedules', s.productCode, `/availability/schedules/${s.productCode}`)
  if (++done % 100 === 0) console.log(`  details ${done}/${targets.length}`)
})

writeFileSync(
  join(RAW_DIR, 'dubai-index.json'),
  JSON.stringify({ crawledAt: new Date().toISOString(), destination: DUBAI, totalCount: first.totalCount, summaries: [...summaries.keys()], detailed: targets.map((t) => t.productCode), byPoi }),
)
console.log(`done in ${((Date.now() - t0) / 1000).toFixed(1)} s`, stats)
