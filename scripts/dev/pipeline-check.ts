// Run the matching cascade (rules only) on the real Viator Dubai corpus and print what it built.
// Usage: npx tsx scripts/dev/pipeline-check.ts [poi-id]
import { loadOffers } from '../lib/corpus'
import { runPipeline } from '../../src/engine/match/cascade'

const poi = process.argv[2] ?? 'burj-khalifa'
const offers = loadOffers()
const r = await runPipeline(offers, { arbiter: null })
const listings = new Set(offers.map((o) => o.productCode)).size
console.log(`${offers.length} option-level offers from ${listings} listings, ${new Set(offers.map((o) => o.supplier)).size} operators`)
console.log('block:', { ...r.block, naivePairs: r.block.naivePairs.toLocaleString() })
console.log('stages:', r.stages, '| products:', r.products.length, '| variants:', r.products.reduce((s, p) => s + p.variants.length, 0))
console.log('ms:', Object.fromEntries(Object.entries(r.ms).map(([k, v]) => [k, Math.round(v)])))
const mine = r.products.filter((p) => p.primary === poi)
console.log(`\n${poi}: ${mine.length} products`)
for (const p of mine.slice(0, 8)) {
  console.log(`\n# ${p.name} [${p.kind}] — ${p.listings} listings, ${p.suppliers.length} suppliers, ${p.variants.length} variants`)
  for (const v of p.variants.slice(0, 14)) {
    const prices = v.offers.map((o) => o.offer.price).filter((x): x is number => x !== null)
    const sup = new Set(v.offers.map((o) => o.offer.supplier)).size
    console.log(`   ${v.name.slice(0, 70).padEnd(70)} ${String(v.offers.length).padStart(3)} offers ${String(sup).padStart(2)} suppliers  $${prices.length ? Math.min(...prices) : '?'}–${prices.length ? Math.max(...prices) : '?'}`)
  }
}
console.log('\nsample review reasons:', r.review.slice(0, 6).map((d) => d.reason))
