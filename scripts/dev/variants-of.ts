// Variant names and offer counts for the biggest product of one attraction.
import { loadOffers } from '../lib/corpus'
import { runPipeline } from '../../src/engine/match/cascade'
const poi = process.argv[2] ?? 'burj-khalifa'
const r = await runPipeline(loadOffers(), { arbiter: null })
const p = r.products.filter((x) => x.primary === poi).sort((a, b) => b.listings - a.listings)[0]
console.log(p.name, p.listings, 'listings', p.variants.length, 'variants')
const rows = p.variants.map((v) => ({ n: v.offers.length, s: new Set(v.offers.map((o) => o.offer.supplier)).size, name: v.name, fp: v.id }))
rows.sort((a, b) => b.n - a.n)
for (const x of rows.slice(0, 50)) console.log(String(x.n).padStart(3), String(x.s).padStart(3), x.name)
const unknown = p.variants.flatMap((v) => v.offers).map((o) => o.f)
const cnt = (k: string, f: (x: (typeof unknown)[number]) => unknown) => console.log(k, 'unknown in', unknown.filter((x) => f(x) === null).length, 'of', unknown.length)
cnt('level', (x) => x.level.value); cnt('slot', (x) => x.slot.value); cnt('transfer', (x) => x.transfer.value); cnt('fastTrack', (x) => x.fastTrack.value)
