// Load the crawled Viator Dubai corpus from data/raw/viator into SupplierOffers.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { viatorOffers, type ViatorProduct, type ViatorSchedule } from '../../src/engine/match/adapters/viator'
import type { SupplierOffer } from '../../src/engine/match/model'
import { APP_DIR } from './env'
import { loadFx, toUsd } from './fx'

const fx = await loadFx()

const RAW = join(APP_DIR, 'data', 'raw', 'viator')
const read = <T>(f: string): T | null => (existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as T) : null)

/** Option-level offers for every product with a cached detail record. */
export function loadOffers(): SupplierOffer[] {
  const dir = join(RAW, 'products')
  if (!existsSync(dir)) throw new Error('No corpus: run npx tsx scripts/ingest/viator-dubai.ts first')
  const out: SupplierOffer[] = []
  for (const f of readdirSync(dir)) {
    const p = read<ViatorProduct>(join(dir, f))
    if (!p?.productCode) continue
    const s = read<ViatorSchedule>(join(RAW, 'schedules', f))
    // compare in one currency: suppliers price in USD, AED, EUR...; the original is kept for display
    for (const o of viatorOffers(p, s, statSync(join(dir, f)).mtimeMs))
      out.push(o.currency === 'USD' || o.price === null ? o : { ...o, listPrice: { amount: o.price, currency: o.currency }, price: toUsd(o.price, o.currency, fx), currency: 'USD' })
  }
  return out
}

interface Summary {
  productCode: string
  title: string
  description?: string
  duration?: { fixedDurationInMinutes?: number; variableDurationFromMinutes?: number; variableDurationToMinutes?: number }
  pricing?: { summary?: { fromPrice?: number }; currency?: string }
  reviews?: { totalReviews?: number; combinedAverageRating?: number }
  flags?: string[]
  productUrl?: string
}

/** Listing-level records for the whole Dubai catalog (one per product, no options or operator). */
export function loadListings(): SupplierOffer[] {
  const dir = join(RAW, 'search')
  const seen = new Map<string, SupplierOffer>()
  for (const f of readdirSync(dir)) {
    const page = read<{ products?: Summary[] }>(join(dir, f))
    for (const s of page?.products ?? []) {
      if (seen.has(s.productCode)) continue
      const d = s.duration
      seen.set(s.productCode, {
        id: `viator:${s.productCode}:LISTING`,
        channel: 'viator',
        supplier: `op-${s.productCode.split('P')[0]}`, // Viator product codes start with the supplier's id
        supplierRef: null,
        productCode: s.productCode,
        optionCode: 'LISTING',
        title: s.title,
        optionTitle: null,
        description: (s.description ?? '').slice(0, 600),
        inclusions: [],
        exclusions: [],
        durationMin: d?.fixedDurationInMinutes ?? d?.variableDurationFromMinutes ?? null,
        durationMax: d?.fixedDurationInMinutes ?? d?.variableDurationToMinutes ?? null,
        price: s.pricing?.summary?.fromPrice ?? null,
        priceBasis: 'person',
        groupSize: null,
        currency: s.pricing?.currency ?? 'USD',
        cancellation: { kind: s.flags?.includes('FREE_CANCELLATION') ? 'free' : 'unknown', hours: s.flags?.includes('FREE_CANCELLATION') ? 24 : null, text: '' },
        pickup: null,
        confirmation: null,
        private: s.flags ? s.flags.includes('PRIVATE_TOUR') : null,
        rating: s.reviews?.combinedAverageRating ?? null,
        reviews: s.reviews?.totalReviews ?? 0,
        image: null,
        url: s.productUrl ?? null,
        checkedAt: statSync(join(dir, f)).mtimeMs,
      })
    }
  }
  return [...seen.values()]
}
