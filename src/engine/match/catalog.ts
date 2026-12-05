// Catalog shapes served by /api/sightseeing: product summaries for the listing, full product detail
// (variants x offers, with the evidence behind every grouping) for the product page.
import { durationText, toCard, type OfferCard } from './card'
import { fingerprint, variantName } from './cascade'
import { poiName } from './extract'
import type { Evidence, PairDecision, ParsedSupplierOffer, Product } from './model'
import { AXES, AXIS_LABEL, axisValue, type Axis } from './score'

export interface AxisFact {
  axis: Axis
  label: string
  value: string | null
  evidence: Evidence | null
}

export interface CatalogVariant {
  id: string
  name: string
  /** axis values in AXES order, '?' where no seller stated it: two variants are compatible when they
   * differ only at '?' positions (possibly the same, never shown as the same) */
  fingerprint: string
  axes: AxisFact[] // from the first offer; every offer in a variant has the same values by construction
  offers: (OfferCard & { facts: AxisFact[] })[]
  suppliers: number
  min: number | null
  max: number | null
  /** like-for-like: only offers with an identical fingerprint are compared, so a cheapest badge is honest */
  cheapest: string | null
}

export interface GroupingEvidence {
  rule: string // why these listings are one product
  links: Pick<PairDecision, 'a' | 'b' | 'stage' | 'label' | 'score' | 'reason' | 'agreed' | 'differed'>[]
}

export interface CatalogProduct {
  id: string
  name: string
  kind: Product['kind']
  primary: string
  primaryName: string
  operator: string | null
  listings: number
  suppliers: string[]
  /** every attraction an offer of this product includes entry to (a city tour with Burj tickets lists Burj) */
  includes: string[]
  image: string | null
  rating: number | null
  reviews: number
  fromPrice: number | null
  currency: string
  duration: string | null
  variants: CatalogVariant[]
  grouping: GroupingEvidence
  checkedAt: number
}

export type CatalogSummary = Omit<CatalogProduct, 'variants' | 'grouping'> & { variantCount: number; variantNames: string[]; offers: number; maxSpread: number | null }

function facts(p: ParsedSupplierOffer): AxisFact[] {
  return AXES.map((axis) => {
    const raw = axis === 'addOns' ? null : axis === 'extras' ? p.f.extras : p.f[axis as Exclude<Axis, 'addOns' | 'extras'>]
    return {
      axis,
      label: AXIS_LABEL[axis],
      value: axisValue(p, axis),
      evidence: raw && 'evidence' in raw ? raw.evidence : null,
    }
  })
}

export function buildProduct(product: Product, decisions: PairDecision[]): CatalogProduct {
  const all = product.variants.flatMap((v) => v.offers)
  const ids = new Set(all.map((o) => o.offer.id))
  const reviews = all.reduce((s, o) => s + (o.offer.reviews ?? 0), 0)
  // rating per listing (options repeat the listing's rating), weighted by reviews
  const byListing = new Map(all.map((o) => [o.offer.productCode, o.offer]))
  const listingReviews = [...byListing.values()].reduce((s, o) => s + o.reviews, 0)
  const rating = listingReviews ? [...byListing.values()].reduce((s, o) => s + (o.rating ?? 0) * o.reviews, 0) / listingReviews : null
  const variants: CatalogVariant[] = product.variants.map((v) => {
    // per offer only the stated facts and their evidence: the variant row carries the full axis list
    const offers = v.offers.map((o) => ({ ...toCard(o.offer), facts: facts(o).filter((f) => f.value !== null && f.evidence) }))
    const prices = offers.map((o) => o.price).filter((x): x is number => x !== null)
    const suppliers = new Set(offers.map((o) => o.operator)).size
    return {
      id: v.id,
      name: v.name,
      fingerprint: v.fingerprint,
      axes: facts(v.offers[0]),
      offers,
      suppliers,
      min: prices.length ? Math.min(...prices) : null,
      max: prices.length ? Math.max(...prices) : null,
      cheapest: offers.length > 1 && offers[0].price !== null ? offers[0].id : null,
    }
  })
  // two fingerprints can render the same name (they differ only in details the name leaves out, or one
  // seller did not state them): spell out the difference so no two rows look identical
  const byName = new Map<string, CatalogVariant[]>()
  for (const v of variants) byName.set(v.name, [...(byName.get(v.name) ?? []), v])
  for (const group of byName.values()) {
    if (group.length < 2) continue
    const cells = group.map((v) => v.fingerprint.split('|'))
    const differing = AXES.map((a, i) => ({ a, i })).filter(({ i }) => new Set(cells.map((c) => c[i])).size > 1)
    group.forEach((v, k) => {
      const parts = differing.map(({ a, i }) => `${AXIS_LABEL[a].toLowerCase()}: ${cells[k][i] === '?' ? 'not stated' : cells[k][i] === 'true' ? 'yes' : cells[k][i] === 'false' ? 'no' : cells[k][i] || 'none'}`)
      if (parts.length) v.name = `${v.name} (${parts.join(', ')})`
    })
  }
  const links = decisions.filter((d) => ids.has(d.a) && ids.has(d.b) && d.label !== 'different').slice(0, 40)
  const head = all[0]
  const rule =
    product.kind === 'ticket'
      ? `Every listing here is an entry ticket to ${poiName(product.primary)}: the attraction itself is the product, whoever sells it. Variants split on what the ticket includes.`
      : product.listings > 1
        ? `${product.listings} listings by ${product.suppliers.join(', ')} were judged the same ${poiName(product.primary).toLowerCase()} product (decisions below).`
        : `One listing by ${product.operator ?? 'an unnamed operator'}; its options are the variants.`
  const durations = all.map((o) => o.offer).filter((o) => o.durationMin !== null)
  return {
    id: product.id,
    name: product.name,
    kind: product.kind,
    primary: product.primary,
    primaryName: poiName(product.primary),
    operator: product.operator,
    listings: product.listings,
    suppliers: product.suppliers,
    includes: [...new Set(all.flatMap((o) => o.f.pois))].sort(),
    image: all.find((o) => o.offer.image)?.offer.image ?? null,
    rating: rating === null ? null : Math.round(rating * 10) / 10,
    reviews: listingReviews || reviews,
    fromPrice: variants.reduce<number | null>((m, v) => (v.min !== null && (m === null || v.min < m) ? v.min : m), null),
    currency: head.offer.currency,
    duration: durations.length ? durationText(Math.min(...durations.map((o) => o.durationMin!)), Math.max(...durations.map((o) => o.durationMax ?? o.durationMin!))) : null,
    variants,
    grouping: { rule, links: links.map(({ a, b, stage, label, score, reason, agreed, differed }) => ({ a, b, stage, label, score, reason, agreed, differed })) },
    checkedAt: Math.max(...all.map((o) => o.offer.checkedAt)),
  }
}

export function summarize(p: CatalogProduct): CatalogSummary {
  const { variants, grouping: _g, ...rest } = p
  void _g
  const spreads = variants.filter((v) => v.suppliers > 1 && v.min && v.max).map((v) => v.max! / v.min! - 1)
  return {
    ...rest,
    variantCount: variants.length,
    variantNames: variants.slice(0, 4).map((v) => v.name),
    offers: variants.reduce((s, v) => s + v.offers.length, 0),
    maxSpread: spreads.length ? Math.round(Math.max(...spreads) * 100) / 100 : null,
  }
}

export { fingerprint, variantName }
