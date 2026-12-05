// All multi-supplier variants across the corpus, widest spread first, to audit like-for-like.
// Usage: npx tsx scripts/dev/spread-all.ts [count]
import { loadOffers } from '../lib/corpus'
import { runPipeline } from '../../src/engine/match/cascade'
import { buildProduct } from '../../src/engine/match/catalog'

const r = await runPipeline(loadOffers(), { arbiter: null })
const vs = r.products
  .map((p) => buildProduct(p, []))
  .flatMap((p) => p.variants.map((v) => ({ p, v })))
  .filter((x) => x.v.suppliers > 1 && x.v.min && x.v.max)
  .sort((a, b) => b.v.max! / b.v.min! - a.v.max! / a.v.min!)
const n = Number(process.argv[2] ?? 8)
const usd = (x: number | null) => (x === null ? '?' : 'USD ' + x)
// --outliers: only offers far from the variant's median price (the ones that make a spread suspicious)
const OUT = process.argv.includes('--outliers')
for (const { p, v } of vs.slice(0, n)) {
  const prices = v.offers.map((o) => o.price ?? 0).sort((a, b) => a - b)
  const med = prices[Math.floor(prices.length / 2)]
  console.log(`\n# [${p.primary}] ${v.name}  ${usd(v.min)} to ${usd(v.max)}  median ${med}  (${v.offers.length} offers)`)
  for (const o of v.offers) {
    if (OUT && o.price !== null && o.price > med * 0.6 && o.price < med * 1.6) continue
    console.log(`   ${usd(o.price).padEnd(12)} ${o.priceBasis === 'group' ? 'GRP ' : ''}${o.operator.slice(0, 18).padEnd(18)} | ${o.title.slice(0, 62)} | ${(o.option ?? '').slice(0, 40)}`)
  }
}
