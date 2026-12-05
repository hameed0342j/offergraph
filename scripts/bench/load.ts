// Load benchmark for /api/sightseeing on a deployed URL: latency (p50/p95, client-measured, network
// included), supplier calls per request (from the x-og-supplier-calls header) and cache hit rate, with
// the price cache on and off. Cache-off runs need the team code (LABEL_CODE) and stay small, because
// each one spends real supplier calls.
// Usage: npx tsx scripts/bench/load.ts [baseUrl]
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { APP_DIR, loadEnv } from '../lib/env'

loadEnv()
const base = process.argv[2] ?? 'https://offergraph-ecru.vercel.app'
const code = process.env.LABEL_CODE ?? ''

interface Sample {
  ms: number
  status: number
  calls: number
  hits: number
  coalesced: number
  denied: number
  cdn: string | null
}

async function hit(path: string, bench = false): Promise<Sample> {
  const t0 = performance.now()
  const r = await fetch(`${base}/api/sightseeing${path}`, { headers: bench ? { 'x-label-code': code } : {} })
  await r.arrayBuffer()
  const ms = performance.now() - t0
  const c = Object.fromEntries((r.headers.get('x-og-cache') ?? '').split(';').map((kv) => kv.split('=')).filter((x) => x.length === 2)) as Record<string, string>
  return { ms, status: r.status, calls: Number(r.headers.get('x-og-supplier-calls') ?? 0), hits: Number(c.hits ?? 0), coalesced: Number(c.coalesced ?? 0), denied: Number(c.denied ?? 0), cdn: r.headers.get('x-vercel-cache') }
}

async function pool<T>(items: T[], concurrency: number, fn: (x: T) => Promise<Sample>): Promise<Sample[]> {
  const out: Sample[] = []
  let k = 0
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (k < items.length) {
        const x = items[k++]
        out.push(await fn(x))
      }
    }),
  )
  return out
}

const q = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(p * xs.length))]
function summarise(id: string, label: string, s: Sample[]) {
  const ok = s.filter((x) => x.status === 200)
  const lookups = ok.reduce((t, x) => t + x.calls + x.hits + x.coalesced + x.denied, 0)
  const cdnHits = ok.filter((x) => x.cdn === 'HIT' || x.cdn === 'STALE').length
  const row = {
    id,
    label,
    requests: s.length,
    errors: s.length - ok.length,
    p50: Math.round(q(ok.map((x) => x.ms), 0.5)),
    p95: Math.round(q(ok.map((x) => x.ms), 0.95)),
    supplierCallsPerRequest: Math.round((ok.reduce((t, x) => t + x.calls, 0) / ok.length) * 100) / 100,
    // price lookups answered without a supplier call; for catalog reads, the CDN hit rate
    cacheHitRate: lookups ? (ok.reduce((t, x) => t + x.hits + x.coalesced, 0) / lookups) : ok.length ? cdnHits / ok.length : null,
    denied: ok.reduce((t, x) => t + x.denied, 0),
  }
  console.log(row)
  return row
}

// Zipf-ish popularity: a few attractions and variants get most traffic, as in real search logs
const zipf = <T>(xs: T[], n: number) => Array.from({ length: n }, () => xs[Math.min(xs.length - 1, Math.floor(xs.length * Math.random() ** 2.2))])

const meta = (await (await fetch(`${base}/api/sightseeing`)).json()) as { pois: { id: string; listings: number }[] }
const pois = meta.pois.filter((p) => p.listings >= 10).map((p) => p.id)
const products: string[] = []
const variants: { product: string; variant: string }[] = []
for (const poi of pois.slice(0, 8)) {
  const idx = (await (await fetch(`${base}/api/sightseeing?poi=${poi}`)).json()) as { products: { id: string }[] }
  for (const p of idx.products.slice(0, 3)) {
    products.push(p.id)
    const d = (await (await fetch(`${base}/api/sightseeing?product=${encodeURIComponent(p.id)}`)).json()) as { variants: { id: string; suppliers: number }[] }
    for (const v of d.variants.filter((x) => x.suppliers > 1).slice(0, 2)) variants.push({ product: p.id, variant: v.id })
  }
}
console.log(`${pois.length} attractions, ${products.length} products, ${variants.length} multi-seller variants`)

const scenarios = []
scenarios.push(summarise('search', 'Search: attraction listing', await pool(zipf(pois, 120), 8, (p) => hit(`?poi=${p}`))))
scenarios.push(summarise('product', 'Product page', await pool(zipf(products, 120), 8, (p) => hit(`?product=${encodeURIComponent(p)}`))))
const live = (v: { product: string; variant: string }, nocache = false) => `?product=${encodeURIComponent(v.product)}&variant=${encodeURIComponent(v.variant)}&live=1${nocache ? '&nocache=1' : ''}`
scenarios.push(summarise('price-cache', 'Price check, cache on', await pool(zipf(variants, 120), 8, (v) => hit(live(v)))))
if (code) {
  scenarios.push(summarise('price-nocache', 'Price check, cache off', await pool(zipf(variants.slice(0, 6), 18), 3, (v) => hit(live(v, true), true))))
  // ten identical requests at once, cache off: single-flight should make one set of supplier calls
  const v = variants[0]
  scenarios.push(summarise('burst', '10 identical at once, cache off', await pool(Array(10).fill(v), 10, (x) => hit(live(x, true), true))))
} else console.log('LABEL_CODE not set: cache-off scenarios skipped')

const out = {
  generatedAt: new Date().toISOString(),
  base,
  client: 'single client in India (same region as the bom1 functions); latency includes the network round trip',
  scenarios,
}
writeFileSync(join(APP_DIR, 'public', 'bench', 'load.json'), JSON.stringify(out, null, 1))
