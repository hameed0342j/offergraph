// Who has labelled what so far (counts only, no answers or supplier content).
// Run: npx tsx scripts/dev/label-status.ts
import { Redis } from '@upstash/redis'
import { loadEnv } from '../lib/env'
loadEnv()
const db = new Redis({ url: (process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL)!, token: (process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN)! })
const who = (await db.smembers('og:label:v1:labellers')) as string[]
for (const w of who) {
  const ans = (await db.hgetall<Record<string, { label: string; slot: string; note?: string }>>(`og:label:v1:ans:${w}`)) ?? {}
  const v = Object.values(ans)
  const by = (k: 'label' | 'slot') => Object.entries(v.reduce<Record<string, number>>((t, x) => ((t[x[k]] = (t[x[k]] ?? 0) + 1), t), {}))
  console.log(w, v.length, 'slots', JSON.stringify(by('slot')), 'labels', JSON.stringify(by('label')), 'notes', v.filter((x) => x.note).length)
}
const pairs = (await db.hgetall<Record<string, { a: { url: string | null }; b: { url: string | null } }>>('og:label:v1:pairs')) ?? {}
const ps = Object.values(pairs)
console.log('pairs', ps.length, 'with both urls', ps.filter((p) => p.a.url && p.b.url).length, 'sample url host/path', ps[0]?.a.url?.replace(/\?.*/, '').slice(0, 90))
