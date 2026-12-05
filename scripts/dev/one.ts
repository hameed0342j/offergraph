import { loadOffers } from '../lib/corpus'
import { parseOffer } from '../../src/engine/match/extract'
const needle = (process.argv[2] ?? '').toLowerCase()
for (const o of loadOffers().filter((o) => o.title.toLowerCase().includes(needle)).slice(0, 3)) {
  const f = parseOffer(o).f
  console.log(o.title, '|', o.optionTitle, '|', o.price, o.currency, o.priceBasis, '| kind', f.kind.value, 'primary', f.primary.value, 'pois', f.pois)
}
