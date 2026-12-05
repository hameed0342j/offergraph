// Client for /api/sightseeing: the Dubai catalog (canonical products -> variants -> offers) and live
// price rechecks. Catalog reads are memoised for the session; live checks never are.
import type { CatalogProduct, CatalogSummary } from '../engine/match/catalog'

export interface PoiStat {
  id: string
  name: string
  kind: 'attraction' | 'experience'
  target: boolean
  listings: number
  offers: number
  products: number
  variants: number
  multiSupplierVariants: number
}

export interface CatalogMeta {
  configured?: boolean
  built?: boolean
  build: string
  builtAt: string
  source: string
  offers: number
  listings: number
  operators: number
  products: number
  variants: number
  stages: Record<string, number>
  likeForLike: {
    variantsWithSeveralSuppliers: number
    sellerPairs: number
    pairShareGapAtLeast10pct: number | null
    pairMedianGap: number | null
    pairShareTermsDiffer: number | null
    medianSavingCheapestVsMedianOffer: number | null
    method: string
  }
  pois: PoiStat[]
  fx: { date: string; source: string }
}

export interface LiveOffer {
  price: number | null
  listPrice: { amount: number; currency: string } | null
  basis: string
  checkedAt: number | null
  source: string
  changed: boolean
}
export interface LiveCheck {
  product: string
  variant: string
  checked: number
  listings: number
  offers: Record<string, LiveOffer>
  supplierCalls: number
  ms: number
  at: number
}

const memo = new Map<string, Promise<unknown>>()

function get<T>(q: string): Promise<T> {
  let p = memo.get(q) as Promise<T> | undefined
  if (!p) {
    p = fetch(`/api/sightseeing${q}`).then(async (r) => {
      if (!r.ok) throw new Error((await r.json().catch(() => ({})))?.error ?? `HTTP ${r.status}`)
      return r.json() as Promise<T>
    })
    p.catch(() => memo.delete(q))
    memo.set(q, p)
  }
  return p
}

export const fetchMeta = () => get<CatalogMeta>('')
export const fetchPoi = (poi: string) => get<{ build: string; poi: string; products: CatalogSummary[]; related: CatalogSummary[] }>(`?poi=${encodeURIComponent(poi)}`)
export const fetchProduct = (id: string) => get<CatalogProduct>(`?product=${encodeURIComponent(id)}`)

export async function checkLive(product: string, variant: string): Promise<LiveCheck> {
  const t0 = performance.now()
  const r = await fetch(`/api/sightseeing?product=${encodeURIComponent(product)}&variant=${encodeURIComponent(variant)}&live=1`)
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  const body = (await r.json()) as Omit<LiveCheck, 'supplierCalls' | 'ms' | 'at'>
  return { ...body, supplierCalls: Number(r.headers.get('x-og-supplier-calls') ?? 0), ms: Math.round(performance.now() - t0), at: Date.now() }
}

/** '?' means no seller stated it: compatible variants differ only there (possibly the same, never merged) */
export function compatible(a: string, b: string): boolean {
  if (a === b) return false
  const x = a.split('|')
  const y = b.split('|')
  if (x.length !== y.length) return false
  return x.every((v, i) => v === y[i] || v === '?' || y[i] === '?')
}
