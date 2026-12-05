// Inspect variants with several suppliers and wide price spreads: are they truly like-for-like?
import { loadOffers } from '../lib/corpus'
import { runPipeline } from '../../src/engine/match/cascade'
import { buildProduct } from '../../src/engine/match/catalog'
const poi = process.argv[2] ?? 'burj-khalifa'
const r = await runPipeline(loadOffers(), { arbiter: null })
const prods = r.products.filter((p) => p.primary === poi).map((p) => buildProduct(p, []))
const vs = prods.flatMap((p) => p.variants).filter((v) => v.suppliers > 1).sort((a, b) => b.max! / b.min! - a.max! / a.min!)
for (const v of vs.slice(0, 6)) {
  console.log(`\n# ${v.name}  $${v.min}-${v.max}  (${v.offers.length} offers)`)
  for (const o of v.offers) console.log(`   $${String(o.price).padEnd(8)} ${o.operator.slice(0, 22).padEnd(22)} | ${o.title.slice(0, 55)} | ${(o.option ?? '').slice(0, 40)}`)
}
