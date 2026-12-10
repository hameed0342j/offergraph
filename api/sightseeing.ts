// Vercel Function: the Dubai sightseeing catalog (canonical products -> variants -> offers) and live
// price rechecks.
//
//   GET /api/sightseeing                         -> attractions, catalog statistics, build id
//   GET /api/sightseeing?poi=burj-khalifa        -> product summaries for one attraction
//   GET /api/sightseeing?product=<id>            -> one product: variants, offers, grouping evidence
//   GET /api/sightseeing?product=<id>&variant=<vid>&live=1
//                                                -> current prices for that variant's offers
//
// Freshness follows the data: the catalog (what a product is and includes) is rebuilt offline and
// served from Redis + CDN for minutes; prices are rechecked live only when a traveller opens a variant,
// cached 10 minutes per listing, coalesced across concurrent requests and capped by the supplier budget.
// Every response says what it cost: x-og-supplier-calls, x-og-cache, server-timing.
import { timingSafeEqual } from 'node:crypto'
import { cached, meter, take, type Meter } from './_lib/budget.js'
import { redis } from './_lib/redis.js'
import { BudgetExhausted, SupplierError, type LivePrice, type SupplierAdapter } from './_lib/suppliers/types.js'
import { viator } from './_lib/suppliers/viator.js'
import { tbo } from './_lib/suppliers/tbo.js'

const NS = 'og:cat:v1:dubai'
const ADAPTERS: Record<string, SupplierAdapter> = { viator, tbo }
const MAX_LIVE_LISTINGS = 12
const PRICE_TTL = 600

let pointer: { build: string; at: number } | null = null
async function currentBuild(): Promise<string | null> {
  if (pointer && Date.now() - pointer.at < 60_000) return pointer.build
  const build = await redis()?.get<string>(`${NS}:current`)
  if (build) pointer = { build, at: Date.now() }
  return build ?? null
}

const parse = <T>(v: unknown): T | null => (v === null || v === undefined ? null : typeof v === 'string' ? (JSON.parse(v) as T) : (v as T))

/** benchmarks may bypass caches; only with the team code, so the public can't spend the supplier budget */
function benchmark(request: Request): boolean {
  const want = process.env.LABEL_CODE ?? ''
  const got = request.headers.get('x-label-code') ?? ''
  return !!want && got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want))
}

interface Offer {
  id: string
  channel: string
  operator: string
  price: number | null
  currency: string
  listPrice: { amount: number; currency: string } | null
  priceBasis: 'person' | 'group'
}
interface Product {
  id: string
  variants: { id: string; name: string; offers: Offer[] }[]
}
interface Meta {
  fx?: { date: string; perUsd: Record<string, number> }
}

function respond(body: unknown, m: Meter, t0: number, cache: string, extra: Record<string, string> = {}) {
  return Response.json(body, {
    headers: {
      'cache-control': cache,
      'x-og-supplier-calls': String(m.supplierCalls),
      'x-og-cache': `hits=${m.cacheHits};coalesced=${m.coalesced};denied=${m.denied}`,
      'server-timing': `total;dur=${(performance.now() - t0).toFixed(1)}`,
      ...extra,
    },
  })
}

const CATALOG_CACHE = 'public, s-maxage=300, stale-while-revalidate=86400'

export async function GET(request: Request): Promise<Response> {
  const t0 = performance.now()
  const m = meter()
  const db = redis()
  if (!db) return Response.json({ configured: false })
  const build = await currentBuild()
  if (!build) return Response.json({ configured: true, built: false })
  const url = new URL(request.url)
  const poi = url.searchParams.get('poi')
  const productId = url.searchParams.get('product')

  if (productId && url.searchParams.get('live') === '1') return live(request, build, productId, url.searchParams.get('variant'), m, t0)

  if (productId) {
    const raw = await db.hget(`${build}:prod`, productId)
    if (!raw) return Response.json({ error: 'No such product' }, { status: 404 })
    return respond(parse(raw), m, t0, CATALOG_CACHE, { 'x-og-build': build })
  }
  if (poi) {
    if (!/^[a-z0-9-]{2,40}$/.test(poi)) return Response.json({ error: 'Bad attraction id' }, { status: 400 })
    const idx = parse<unknown>(await db.get(`${build}:idx:${poi}`))
    const body = Array.isArray(idx) ? { products: idx, related: [] } : ((idx as object | null) ?? { products: [], related: [] })
    return respond({ build, poi, ...body }, m, t0, CATALOG_CACHE, { 'x-og-build': build })
  }
  const meta = parse<Record<string, unknown>>(await db.get(`${build}:meta`))
  return respond({ build, ...meta }, m, t0, CATALOG_CACHE, { 'x-og-build': build })
}

/** Recheck current prices for the offers of one variant: one supplier call per listing, at most
 * MAX_LIVE_LISTINGS, cheapest first. Anything the budget refuses keeps its catalog price, marked stale. */
async function live(request: Request, build: string, productId: string, variantId: string | null, m: Meter, t0: number): Promise<Response> {
  const db = redis()!
  const [raw, metaRaw] = await Promise.all([db.hget(`${build}:prod`, productId), db.get(`${build}:meta`)])
  const product = parse<Product>(raw)
  if (!product) return Response.json({ error: 'No such product' }, { status: 404 })
  const variant = product.variants.find((v) => v.id === variantId) ?? product.variants[0]
  const fx = parse<Meta>(metaRaw)?.fx?.perUsd ?? { USD: 1, AED: 3.6725 }
  const bypass = benchmark(request) && new URL(request.url).searchParams.get('nocache') === '1'
  const on = new Date().toISOString().slice(0, 10)

  // listing code -> its offers in this variant
  const listings = new Map<string, Offer[]>()
  for (const o of [...variant.offers].sort((a, b) => (a.price ?? 1e9) - (b.price ?? 1e9))) {
    const [channel, code] = o.id.split(':')
    const key = `${channel}:${code}`
    listings.set(key, [...(listings.get(key) ?? []), o])
  }
  const picked = [...listings.keys()].slice(0, MAX_LIVE_LISTINGS)

  const results = await Promise.all(
    picked.map(async (key) => {
      const [channel, code] = key.split(':')
      const adapter = ADAPTERS[channel]
      if (!adapter?.configured()) return { key, prices: null as LivePrice[] | null, source: 'unavailable', checkedAt: null as number | null }
      try {
        const r = await cached(
          `og:price:v1:${channel}:${code}:${on}`,
          PRICE_TTL,
          async () => {
            if (!(await take(channel))) {
              m.denied++
              throw new BudgetExhausted(channel)
            }
            m.supplierCalls++
            return { prices: await adapter.prices(code, on), checkedAt: Date.now() }
          },
          m,
          bypass,
        )
        return { key, prices: r.value.prices, source: r.source, checkedAt: r.value.checkedAt }
      } catch (error) {
        const source = error instanceof BudgetExhausted ? 'budget' : error instanceof SupplierError ? `error-${error.status}` : 'error'
        return { key, prices: null, source, checkedAt: null }
      }
    }),
  )

  const usd = (amount: number | null, cur: string) => (amount === null || !fx[cur] ? null : Math.round((amount / fx[cur]) * 100) / 100)
  const offers: Record<string, { price: number | null; listPrice: { amount: number; currency: string } | null; basis: string; checkedAt: number | null; source: string; changed: boolean }> = {}
  for (const r of results) {
    for (const o of listings.get(r.key) ?? []) {
      const option = o.id.split(':').slice(2).join(':')
      const lp = r.prices?.find((p) => p.optionCode === option)
      if (lp && lp.price !== null && lp.basis === o.priceBasis) {
        const price = usd(lp.price, lp.currency)
        offers[o.id] = { price, listPrice: lp.currency === 'USD' ? null : { amount: lp.price, currency: lp.currency }, basis: lp.basis, checkedAt: r.checkedAt, source: r.source, changed: price !== o.price }
      } else {
        // no live answer (budget, supplier error, option gone): keep the catalog price, say so
        offers[o.id] = { price: o.price, listPrice: o.listPrice, basis: o.priceBasis, checkedAt: null, source: lp ? 'basis-changed' : r.prices ? 'option-missing' : r.source, changed: false }
      }
    }
  }
  return respond(
    { product: product.id, variant: variant.id, checked: picked.length, listings: listings.size, offers },
    m,
    t0,
    'private, no-store',
  )
}
