// Pick four real Dubai pairs for the labelling demo video, from listings that are NOT in the labelling
// set (so the video never hints at an answer a labeller will be asked for). Writes the display cards to
// data/raw/label-demo.json (gitignored: supplier content stays out of git).
// Run: npx tsx scripts/dev/label-demo-pairs.ts
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { APP_DIR } from '../lib/env'
import { loadOffers } from '../lib/corpus'
import { parseOffer } from '../../src/engine/match/extract'
import { AXES, axisValue } from '../../src/engine/match/score'
import { toCard } from '../../src/engine/match/card'
import { jaccard } from '../../src/engine/text'
import type { ParsedSupplierOffer } from '../../src/engine/match/model'

const set = JSON.parse(readFileSync(join(APP_DIR, 'data', 'labels', 'pairs-v1.json'), 'utf8')) as { pairs: { a: string; b: string }[] }
const listingOf = (id: string) => id.split(':').slice(0, 2).join(':')
const usedListings = new Set(set.pairs.flatMap((p) => [listingOf(p.a), listingOf(p.b)]))
const listing = (p: ParsedSupplierOffer) => `${p.offer.channel}:${p.offer.productCode}`

const parsed = loadOffers()
  .map(parseOffer)
  .filter((p) => !usedListings.has(listing(p)))
// readable on a phone: short titles, a named option, a few inclusions
const tidy = (p: ParsedSupplierOffer) => p.offer.title.length <= 64 && !!p.offer.optionTitle && p.offer.optionTitle.length <= 60 && p.offer.inclusions.length >= 2 && p.offer.inclusions.length <= 6 && !!p.offer.url
const quality = (p: ParsedSupplierOffer) => p.offer.title.length + (p.offer.optionTitle?.length ?? 0) - Math.min(p.offer.reviews, 400) / 10
const diff = (a: ParsedSupplierOffer, b: ParsedSupplierOffer) => AXES.filter((x) => axisValue(a, x) !== axisValue(b, x))
const ops = (a: ParsedSupplierOffer, b: ParsedSupplierOffer) => a.offer.supplier !== b.offer.supplier && listing(a) !== listing(b)

const burj = parsed.filter((p) => p.f.kind.value === 'ticket' && p.f.primary.value === 'burj-khalifa' && tidy(p) && !p.f.addOns.length).sort((x, y) => quality(x) - quality(y))
const safari = parsed.filter((p) => p.f.primary.value === 'desert-safari' && p.f.kind.value !== 'ticket' && tidy(p)).sort((x, y) => quality(x) - quality(y))
console.log(`unused listings: ${new Set(parsed.map(listing)).size}; burj tickets ${burj.length}; safaris ${safari.length}`)

function first(pool: ParsedSupplierOffer[], test: (a: ParsedSupplierOffer, b: ParsedSupplierOffer) => boolean, poolB = pool) {
  for (const a of pool) for (const b of poolB) if (a !== b && ops(a, b) && test(a, b)) return [a, b] as const
  throw new Error('no pair found')
}
const lvl = (p: ParsedSupplierOffer) => p.f.level.value
const noTransfer = (p: ParsedSupplierOffer) => p.f.transfer.value === 'none'

const pairs = [
  { id: 'd001', expect: 'same-variant', pick: first(burj, (a, b) => lvl(a) === 'L124-125' && diff(a, b).length === 0 && noTransfer(a) && !!a.f.slot.value && a.offer.price !== b.offer.price) },
  { id: 'd002', expect: 'same-product', pick: first(burj, (a, b) => lvl(a) === 'L148' && lvl(b) === 'L124-125' && noTransfer(a) && noTransfer(b) && diff(a, b).length === 1) },
  { id: 'd003', expect: 'different', pick: first(safari, (a, b) => jaccard(a.f.nameTokens, b.f.nameTokens) >= 0.45 && diff(a, b).length === 0 && [a, b].every((p) => /safari/i.test(p.offer.optionTitle ?? ''))) },
  { id: 'd004', expect: 'cant-tell', pick: first(burj, (a, b) => lvl(a) === null && lvl(b) === 'L124-125' && /ticket|admission|entry/i.test(a.offer.optionTitle ?? '') && !/meal|dinner|lunch|cuisine|cappuc/i.test(`${a.offer.optionTitle} ${b.offer.optionTitle}`) && a.f.transfer.value === b.f.transfer.value) },
]
for (const p of pairs) console.log(p.id, p.expect, '|', p.pick[0].offer.supplier, '/', p.pick[0].offer.title, '::', p.pick[0].offer.optionTitle, '<>', p.pick[1].offer.supplier, '/', p.pick[1].offer.title, '::', p.pick[1].offer.optionTitle, '| differs:', diff(p.pick[0], p.pick[1]).join(',') || 'none')
writeFileSync(
  join(APP_DIR, 'data', 'raw', 'label-demo.json'),
  JSON.stringify(pairs.map((p) => ({ id: p.id, expect: p.expect, a: toCard(p.pick[0].offer), b: toCard(p.pick[1].offer) })), null, 1),
)
console.log('wrote data/raw/label-demo.json')
