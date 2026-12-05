// Exercise api/label.ts handlers in-process: auth, queue shape, overlap, answer round-trip.
import { loadEnv } from '../lib/env'
loadEnv()
const { GET, POST } = await import('../../api/label')
const code = process.env.LABEL_CODE!
const h = { 'x-label-code': code, 'content-type': 'application/json' }
const bad = await GET(new Request('http://x/api/label?labeller=test&slot=A', { headers: { 'x-label-code': 'nope' } }))
console.log('wrong code ->', bad.status)
const qa = await (await GET(new Request('http://x/api/label?labeller=zz-check&slot=A', { headers: h }))).json()
const qb = await (await GET(new Request('http://x/api/label?labeller=zz-check&slot=B', { headers: h }))).json()
const ida = qa.pairs.map((p: { id: string }) => p.id)
const idb = qb.pairs.map((p: { id: string }) => p.id)
const shared = ida.filter((x: string) => idb.includes(x)).length
console.log('A', ida.length, 'B', idb.length, 'shared', shared, 'union', new Set([...ida, ...idb]).size, 'first card keys', Object.keys(qa.pairs[0].a).join(','))
const post = await POST(new Request('http://x/api/label', { method: 'POST', headers: h, body: JSON.stringify({ labeller: 'zz-check', slot: 'A', pairId: ida[0], label: 'different', ms: 1234 }) }))
console.log('post ->', post.status, await post.json())
const again = await (await GET(new Request('http://x/api/label?labeller=zz-check&slot=A', { headers: h }))).json()
console.log('answer stored:', again.answers[ida[0]])
const { redis } = await import('../../api/_lib/redis')
await redis()!.del('og:label:v1:ans:zz-check')
await redis()!.srem('og:label:v1:labellers', 'zz-check')
console.log('cleaned up test answers')
