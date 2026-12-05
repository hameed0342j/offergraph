// Viator Partner API v2: live option prices from /availability/schedules/{productCode}.
// Price rule matches the catalog build (src/engine/match/adapters/viator.ts, optionPrice): lowest current
// adult or traveller price per option; a per-group (UNIT) price only when there is no per-person one, and
// flagged as such so it is never compared with a seat price.
import { coolDown } from '../budget.js'
import { SupplierError, type LivePrice, type SupplierAdapter } from './types.js'

const BASE = process.env.VIATOR_BASE_URL || 'https://api.viator.com/partner'

interface Schedule {
  currency?: string
  bookableItems?: {
    productOptionCode?: string
    seasons?: { startDate: string; endDate?: string; pricingRecords?: { pricingDetails?: { ageBand?: string; pricingPackageType?: string; maxTravelers?: number; price?: { original?: { recommendedRetailPrice?: number } } }[] }[] }[]
  }[]
}

export function optionPrices(s: Schedule, on: string): LivePrice[] {
  const byOption = new Map<string, { person: number | null; group: { price: number; size: number | null } | null }>()
  for (const it of s.bookableItems ?? []) {
    const code = it.productOptionCode ?? 'DEFAULT'
    const acc = byOption.get(code) ?? { person: null, group: null }
    const seasons = it.seasons ?? []
    const live = seasons.filter((x) => x.startDate <= on && (!x.endDate || x.endDate >= on))
    for (const se of live.length ? live : seasons.slice(-1))
      for (const rec of se.pricingRecords ?? [])
        for (const d of rec.pricingDetails ?? []) {
          const v = d.price?.original?.recommendedRetailPrice
          if (typeof v !== 'number' || v <= 0) continue
          if (d.pricingPackageType === 'UNIT') {
            if (!acc.group || v < acc.group.price) acc.group = { price: v, size: d.maxTravelers ?? null }
          } else if ((d.ageBand === 'ADULT' || d.ageBand === 'TRAVELER') && (acc.person === null || v < acc.person)) acc.person = v
        }
    byOption.set(code, acc)
  }
  const currency = s.currency ?? 'USD'
  return [...byOption].map(([optionCode, a]) =>
    a.person !== null
      ? { optionCode, price: a.person, currency, basis: 'person', groupSize: null }
      : { optionCode, price: a.group?.price ?? null, currency, basis: 'group', groupSize: a.group?.size ?? null },
  )
}

export const viator: SupplierAdapter = {
  id: 'viator',
  name: 'Viator',
  configured: () => !!process.env.VIATOR_API_KEY,
  async prices(code, on) {
    const r = await fetch(`${BASE}/availability/schedules/${encodeURIComponent(code)}`, {
      headers: { 'exp-api-key': process.env.VIATOR_API_KEY ?? '', Accept: 'application/json;version=2.0', 'Accept-Language': 'en-US' },
      signal: AbortSignal.timeout(6000),
    })
    // honour the supplier's own budget signal before ours runs out
    const remaining = Number(r.headers.get('ratelimit-remaining'))
    const reset = Number(r.headers.get('ratelimit-reset'))
    if (r.status === 429 || (Number.isFinite(remaining) && remaining < 15)) await coolDown('viator', Number.isFinite(reset) ? reset : 10)
    if (!r.ok) throw new SupplierError(`viator ${r.status}`, r.status, Number.isFinite(reset) ? reset : null)
    return optionPrices((await r.json()) as Schedule, on)
  },
}
