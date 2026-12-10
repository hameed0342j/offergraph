// Show a sample of uncertain pairs with titles, to tune the rules before labelling.
import { loadOffers } from '../lib/corpus'
import { runPipeline } from '../../src/engine/match/cascade'
const offers = loadOffers()
const r = await runPipeline(offers, { arbiter: null })
const byId = new Map(r.parsed.map((p) => [p.offer.id, p]))
const reasons = new Map<string, number>()
for (const d of r.review) { const k = d.reason.replace(/[\d.]+/g, '#'); reasons.set(k, (reasons.get(k) ?? 0) + 1) }
console.log([...reasons.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12))
const step = Math.max(1, Math.floor(r.review.length / 25))
for (let k = 0; k < r.review.length; k += step) {
  const d = r.review[k]; const a = byId.get(d.a)!; const b = byId.get(d.b)!
  console.log(`\n${d.score.toFixed(2)} ${d.reason}\n  A ${a.offer.supplier.slice(0,20)} | ${a.offer.title.slice(0,70)} | ${a.offer.optionTitle ?? ''} $${a.offer.price}\n  B ${b.offer.supplier.slice(0,20)} | ${b.offer.title.slice(0,70)} | ${b.offer.optionTitle ?? ''} $${b.offer.price}`)
}
