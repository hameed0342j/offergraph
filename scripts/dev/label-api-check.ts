// End-to-end check of /api/label on a running deployment: auth, slot status, the queue for each slot
// (shared pairs first, A+B cover every pair, C mirrors B, D mirrors A), "other" needs a comment, and one
// real write under a throwaway name that is deleted again. Never prints the team code.
// Run: npx tsx scripts/dev/label-api-check.ts [baseUrl]
import { Redis } from '@upstash/redis'
import { loadEnv } from '../lib/env'

loadEnv()
const base = process.argv[2] ?? 'http://localhost:5173'
const code = process.env.LABEL_CODE ?? ''
if (!code) throw new Error('LABEL_CODE missing in .env.local')
const h = { 'x-label-code': code, 'content-type': 'application/json' }
const TEST = 'zz-apitest'
const ok = (c: boolean, m: string) => console.log(`${c ? 'PASS' : 'FAIL'} ${m}`)

ok((await fetch(`${base}/api/label?status=1`)).status === 401, 'no code -> 401')
const st = await (await fetch(`${base}/api/label?status=1`, { headers: h })).json()
ok(st.perSlot === 225 && Object.keys(st.slots).join() === 'A,B,C,D', `status: ${st.perSlot} per slot; ${Object.entries(st.slots as Record<string, { name: string; done: number }[]>).map(([s, p]) => `${s}=[${p.map((x) => `${x.name} ${x.done}`).join(', ')}]`).join(' ')}`)

const q: Record<string, string[]> = {}
for (const s of ['A', 'B', 'C', 'D']) q[s] = ((await (await fetch(`${base}/api/label?labeller=${TEST}&slot=${s}`, { headers: h })).json()).pairs as { id: string }[]).map((p) => p.id)
const shared = q.A.slice(0, 50)
ok(['B', 'C', 'D'].every((s) => q[s].slice(0, 50).join() === shared.join()), 'all four slots start with the same 50 pairs')
ok(new Set([...q.A, ...q.B]).size === 400, 'A and B together cover all 400 pairs')
ok(q.C.join() === q.B.join() && q.D.join() === q.A.join(), 'C repeats B and D repeats A, in the same order')
ok(Object.values(q).every((x) => x.length === 225), 'every slot has 225 pairs')

const post = (b: object) => fetch(`${base}/api/label`, { method: 'POST', headers: h, body: JSON.stringify({ labeller: TEST, slot: 'C', pairId: 'p001', ms: 1000, ...b }) })
ok((await post({ label: 'other', note: '' })).status === 400, '"other" without a comment -> 400')
ok((await post({ label: 'other', note: 'api check, deleted right after' })).ok, '"other" with a comment saved')
const st2 = await (await fetch(`${base}/api/label?status=1`, { headers: h })).json()
ok(st2.slots.C.some((p: { name: string; done: number }) => p.name === TEST && p.done === 1), 'status shows the test labeller on C with 1 answer')
const mine = await (await fetch(`${base}/api/label?labeller=${TEST}&slot=C`, { headers: h })).json()
ok(mine.answers.p001?.label === 'other' && mine.answers.p001?.slot === 'C', 'the answer comes back with its slot and comment')

// clean up the throwaway labeller
const db = new Redis({ url: (process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL)!, token: (process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN)! })
await Promise.all([db.del(`og:label:v1:ans:${TEST}`), db.srem('og:label:v1:labellers', TEST), db.hdel('og:label:v1:who', TEST)])
const st3 = await (await fetch(`${base}/api/label?status=1`, { headers: h })).json()
ok(!Object.values(st3.slots as Record<string, { name: string }[]>).flat().some((p) => p.name === TEST), 'test labeller removed')
