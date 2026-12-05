// The display form of one supplier offer: what the label page and the sightseeing UI render.
import type { SupplierOffer } from './model'

export interface OfferCard {
  id: string
  channel: SupplierOffer['channel']
  operator: string
  title: string
  option: string | null
  inclusions: string[]
  exclusions: string[]
  duration: string | null
  price: number | null
  currency: string
  listPrice: { amount: number; currency: string } | null
  priceBasis: 'person' | 'group'
  groupSize: number | null
  cancellation: string
  pickup: string | null
  confirmation: string | null
  rating: number | null
  reviews: number
  image: string | null
  url: string | null
  checkedAt: number
}

export function durationText(min: number | null, max: number | null): string | null {
  if (min === null) return null
  const f = (m: number) => (m >= 1440 ? `${Math.round(m / 1440)} d` : m >= 60 ? `${+(m / 60).toFixed(1)} h` : `${m} min`)
  return max !== null && max !== min ? `${f(min)} – ${f(max)}` : f(min)
}

export function cancellationText(c: SupplierOffer['cancellation']): string {
  if (c.kind === 'free') return c.hours ? `Free cancellation up to ${c.hours} h before` : 'Free cancellation'
  if (c.kind === 'partial') return 'Partial refund only'
  if (c.kind === 'none') return 'Non-refundable'
  return 'Not stated'
}

const PICKUP: Record<string, string> = { everyone: 'Hotel pickup for everyone', optional: 'Pickup on request', meet: 'Meet at the start point' }

export function toCard(o: SupplierOffer): OfferCard {
  return {
    id: o.id,
    channel: o.channel,
    operator: o.supplier,
    title: o.title,
    option: o.optionTitle,
    inclusions: o.inclusions.slice(0, 12),
    exclusions: o.exclusions.slice(0, 8),
    duration: durationText(o.durationMin, o.durationMax),
    price: o.price,
    currency: o.currency,
    listPrice: o.listPrice ?? null,
    priceBasis: o.priceBasis,
    groupSize: o.groupSize,
    cancellation: cancellationText(o.cancellation),
    pickup: o.pickup ? PICKUP[o.pickup] ?? o.pickup : null,
    confirmation: o.confirmation === 'instant' ? 'Instant confirmation' : o.confirmation === 'manual' ? 'Confirmed by operator' : null,
    rating: o.rating,
    reviews: o.reviews,
    image: o.image,
    url: o.url,
    checkedAt: o.checkedAt,
  }
}
