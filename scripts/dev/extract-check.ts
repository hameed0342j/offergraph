// Print extracted variant axes for real Viator offers of one attraction, to eyeball the extractor.
// Usage: npx tsx scripts/dev/extract-check.ts [poi-id] [limit]
import { loadOffers } from '../lib/corpus'
import { parseOffer } from '../../src/engine/match/extract'

const poi = process.argv[2] ?? 'burj-khalifa'
const limit = Number(process.argv[3] ?? 60)
const offers = loadOffers().map(parseOffer)
const mine = offers.filter((p) => p.f.primary.value === poi || p.f.pois.includes(poi))
console.log(`${offers.length} offers loaded, ${mine.length} for ${poi}`)
const v = (x: { value: unknown }) => (x.value === null ? '·' : String(x.value))
for (const p of mine.slice(0, limit)) {
  const f = p.f
  console.log(
    [
      p.offer.productCode.padEnd(11),
      (p.offer.optionTitle ?? '').slice(0, 34).padEnd(34),
      p.offer.title.slice(0, 44).padEnd(44),
      `${v(f.kind)}/${v(f.primary)}`.padEnd(24),
      v(f.level).padEnd(9),
      v(f.slot).padEnd(8),
      `${v(f.transfer)}${f.transferMode.value ? ':' + f.transferMode.value : ''}`.padEnd(18),
      v(f.meal).padEnd(6),
      f.addOns.join('+').padEnd(14),
      `$${p.offer.price ?? '?'}`,
      p.offer.cancellation.kind,
    ].join(' '),
  )
}
const missing = (k: 'kind' | 'level' | 'slot' | 'transfer' | 'meal') => mine.filter((p) => p.f[k].value === null).length
console.log('unstated:', { kind: missing('kind'), level: missing('level'), slot: missing('slot'), transfer: missing('transfer'), meal: missing('meal') })
