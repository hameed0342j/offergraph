// Viator Partner API (v2) product + availability schedule -> one SupplierOffer per product option.
// Pure transform: no network, so the same code runs in ingestion scripts, the API and tests.
import type { Cancellation, SupplierOffer } from '../model'

export interface ViatorProduct {
  productCode: string
  title: string
  description?: string
  productUrl?: string
  supplier?: { name?: string; reference?: string }
  productOptions?: { productOptionCode: string; title?: string; description?: string }[]
  inclusions?: { otherDescription?: string; typeDescription?: string; description?: string; categoryDescription?: string }[]
  exclusions?: { otherDescription?: string; typeDescription?: string; description?: string; categoryDescription?: string }[]
  cancellationPolicy?: { type?: string; description?: string; refundEligibility?: { dayRangeMin: number; dayRangeMax?: number; percentageRefundable: number }[] }
  logistics?: { travelerPickup?: { pickupOptionType?: string } }
  bookingConfirmationSettings?: { confirmationType?: string }
  itinerary?: { duration?: { fixedDurationInMinutes?: number; variableDurationFromMinutes?: number; variableDurationToMinutes?: number }; privateTour?: boolean }
  reviews?: { totalReviews?: number; combinedAverageRating?: number }
  images?: { variants?: { url: string; width: number; height: number }[] }[]
  flags?: string[]
}

export interface ViatorSchedule {
  productCode: string
  currency?: string
  bookableItems?: {
    productOptionCode?: string
    seasons?: { startDate: string; endDate?: string; pricingRecords?: { pricingDetails?: { ageBand?: string; pricingPackageType?: string; maxTravelers?: number; price?: { original?: { recommendedRetailPrice?: number } } }[] }[] }[]
  }[]
  summary?: { fromPrice?: number }
}

const text = (x: { otherDescription?: string; typeDescription?: string; description?: string; categoryDescription?: string }) =>
  (x.otherDescription || x.description || x.typeDescription || x.categoryDescription || '').trim()

export function viatorCancellation(p: ViatorProduct): Cancellation {
  const c = p.cancellationPolicy
  const t = c?.description ?? ''
  if (!c?.type) return { kind: 'unknown', hours: null, text: t }
  if (c.type === 'ALL_SALES_FINAL') return { kind: 'none', hours: null, text: t || 'All sales are final' }
  if (c.type === 'STANDARD') return { kind: 'free', hours: 24, text: t }
  // CUSTOM: the smallest day range that still refunds 100% is the free-cancellation window
  const full = (c.refundEligibility ?? []).filter((r) => r.percentageRefundable >= 100).map((r) => r.dayRangeMin)
  if (full.length) return { kind: 'free', hours: Math.min(...full) * 24, text: t }
  const some = (c.refundEligibility ?? []).some((r) => r.percentageRefundable > 0)
  return { kind: some ? 'partial' : 'none', hours: null, text: t }
}

/** Adult (or per-unit) price for an option, from the season that covers `on`, else the latest season. */
/** Lowest current adult price for an option; per-person prices win over group (UNIT) prices, which are
 * kept apart because a car for six can't be compared with one seat. */
function optionPrice(s: ViatorSchedule | null, option: string, on: string): { price: number; basis: 'person' | 'group'; group: number | null } | null {
  const items = (s?.bookableItems ?? []).filter((b) => (b.productOptionCode ?? 'DEFAULT') === option)
  let person: number | null = null
  let group: { price: number; size: number | null } | null = null
  for (const it of items) {
    const seasons = it.seasons ?? []
    const live = seasons.filter((x) => x.startDate <= on && (!x.endDate || x.endDate >= on))
    const pick = live.length ? live : seasons.slice(-1)
    for (const se of pick)
      for (const rec of se.pricingRecords ?? [])
        for (const d of rec.pricingDetails ?? []) {
          const v = d.price?.original?.recommendedRetailPrice
          if (typeof v !== 'number' || v <= 0) continue
          if (d.pricingPackageType === 'UNIT') {
            if (!group || v < group.price) group = { price: v, size: d.maxTravelers ?? null }
          } else if (d.ageBand === 'ADULT' || d.ageBand === 'TRAVELER') {
            if (person === null || v < person) person = v
          }
        }
  }
  if (person !== null) return { price: person, basis: 'person', group: null }
  return group ? { price: group.price, basis: 'group', group: group.size } : null
}

const PICKUP: Record<string, SupplierOffer['pickup']> = {
  PICKUP_EVERYONE: 'everyone',
  PICKUP_AND_MEET_AT_START_POINT: 'optional',
  MEET_EVERYONE_AT_START_POINT: 'meet',
}

export function viatorOffers(p: ViatorProduct, s: ViatorSchedule | null, checkedAt: number): SupplierOffer[] {
  const on = new Date(checkedAt).toISOString().slice(0, 10)
  const dur = p.itinerary?.duration
  const durationMin = dur?.fixedDurationInMinutes ?? dur?.variableDurationFromMinutes ?? null
  const durationMax = dur?.fixedDurationInMinutes ?? dur?.variableDurationToMinutes ?? durationMin
  const conf = p.bookingConfirmationSettings?.confirmationType
  const image = (p.images?.[0]?.variants ?? []).filter((v) => v.width >= 400).sort((a, b) => a.width - b.width)[0]?.url ?? null
  const options = p.productOptions?.length ? p.productOptions : [{ productOptionCode: 'DEFAULT', title: undefined, description: undefined }]
  const base = {
    channel: 'viator' as const,
    supplier: p.supplier?.name?.trim() || 'Unknown operator',
    supplierRef: p.supplier?.reference ?? null,
    productCode: p.productCode,
    title: p.title.trim(),
    description: (p.description ?? '').slice(0, 1200),
    inclusions: (p.inclusions ?? []).map(text).filter(Boolean),
    exclusions: (p.exclusions ?? []).map(text).filter(Boolean),
    durationMin,
    durationMax,
    cancellation: viatorCancellation(p),
    pickup: PICKUP[p.logistics?.travelerPickup?.pickupOptionType ?? ''] ?? null,
    confirmation: conf === 'INSTANT' ? ('instant' as const) : conf ? ('manual' as const) : null,
    private: p.itinerary?.privateTour ?? (p.flags ? p.flags.includes('PRIVATE_TOUR') : null),
    rating: p.reviews?.combinedAverageRating ?? null,
    reviews: p.reviews?.totalReviews ?? 0,
    image,
    url: p.productUrl ?? null,
    checkedAt,
  }
  return options.map((o) => ({
    ...base,
    id: `viator:${p.productCode}:${o.productOptionCode}`,
    optionCode: o.productOptionCode,
    optionTitle: o.title?.trim() || null,
    ...(() => {
      const pr = optionPrice(s, o.productOptionCode, on)
      if (pr) return { price: pr.price, priceBasis: pr.basis, groupSize: pr.group }
      return { price: options.length === 1 ? s?.summary?.fromPrice ?? null : null, priceBasis: 'person' as const, groupSize: null }
    })(),
    currency: s?.currency ?? 'USD',
  }))
}
