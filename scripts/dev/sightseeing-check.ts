// Call the /api/sightseeing handler in-process against the real Redis catalog and Viator.
// Usage: npx tsx scripts/dev/sightseeing-check.ts
import { loadEnv } from '../lib/env'
loadEnv()
const { GET } = await import('../../api/sightseeing')

async function call(q: string) {
  const t0 = performance.now()
  const r = await GET(new Request(`http://local/api/sightseeing${q}`))
  const body = (await r.json()) as Record<string, unknown>
  const h = (k: string) => r.headers.get(k)
  console.log(`${q || '(root)'}  ${r.status}  ${Math.round(performance.now() - t0)} ms  calls=${h('x-og-supplier-calls')} ${h('x-og-cache')}`)
  return body
}

const root = await call('')
console.log('  build', root.build, 'pois', (root.pois as unknown[])?.length, 'likeForLike', JSON.stringify(root.likeForLike).slice(0, 160))
const idx = (await call('?poi=burj-khalifa')) as { products: { id: string; name: string; listings: number; variantCount: number; offers: number; fromPrice: number }[] }
for (const p of idx.products.slice(0, 4)) console.log('  ', p.name.slice(0, 50), '| listings', p.listings, '| variants', p.variantCount, '| offers', p.offers, '| from', p.fromPrice)
const top = idx.products[0]
const prod = (await call(`?product=${encodeURIComponent(top.id)}`)) as { variants: { id: string; name: string; offers: { id: string; price: number }[]; suppliers: number }[] }
const v = prod.variants.find((x) => x.suppliers > 3) ?? prod.variants[0]
console.log('  variant', v.name, v.offers.length, 'offers')
for (let k = 0; k < 2; k++) {
  const live = (await call(`?product=${encodeURIComponent(top.id)}&variant=${encodeURIComponent(v.id)}&live=1`)) as { offers: Record<string, { price: number; source: string; changed: boolean }>; checked: number }
  const vals = Object.entries(live.offers)
  console.log('  checked', live.checked, 'listings;', vals.filter(([, o]) => o.changed).length, 'prices changed; sources', [...new Set(vals.map(([, o]) => o.source))].join(','))
}
