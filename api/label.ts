// Vercel Function: the pair-labelling queue for the matching evaluation.
// GET  -> the labeller's queue (overlap pairs first, then their half) and the answers they already gave
// POST -> store one answer { labeller, slot, pairId, label, note }
// Both need the team code in the x-label-code header (LABEL_CODE env var): the queue holds supplier
// content and the answers are evaluation data, so neither is open to the public.
import { timingSafeEqual } from 'node:crypto'
import { caller, redis } from './_lib/redis.js'

const VERSION = 'v1'
const LABELS = new Set(['same-variant', 'same-product', 'different', 'cant-tell'])
const NAME = /^[a-z0-9][a-z0-9 _-]{0,23}$/i

function authorised(request: Request): boolean {
  const want = process.env.LABEL_CODE ?? ''
  const got = request.headers.get('x-label-code') ?? ''
  if (!want || got.length !== want.length) return false
  return timingSafeEqual(Buffer.from(got), Buffer.from(want))
}

const deny = () => Response.json({ error: 'Wrong or missing team code' }, { status: 401 })

/** slot A and B share the first `overlap` pairs (for agreement), then split the rest alternately */
function queue(ids: string[], overlap: number, slot: 'A' | 'B') {
  const sorted = [...ids].sort()
  const rest = sorted.slice(overlap).filter((_, k) => (slot === 'A' ? k % 2 === 0 : k % 2 === 1))
  return [...sorted.slice(0, overlap), ...rest]
}

export async function GET(request: Request): Promise<Response> {
  const db = redis()
  if (!db || !process.env.LABEL_CODE) return Response.json({ configured: false })
  if (!authorised(request)) return deny()
  const url = new URL(request.url)
  const labeller = (url.searchParams.get('labeller') ?? '').trim().toLowerCase()
  const slot = url.searchParams.get('slot') === 'B' ? 'B' : 'A'
  if (!NAME.test(labeller)) return Response.json({ error: 'Pick a name: letters and digits, up to 24' }, { status: 400 })
  const [meta, pairs, answers] = await Promise.all([
    db.get<{ overlap: number }>(`og:label:${VERSION}:meta`),
    db.hgetall<Record<string, unknown>>(`og:label:${VERSION}:pairs`),
    db.hgetall<Record<string, unknown>>(`og:label:${VERSION}:ans:${labeller}`),
  ])
  if (!pairs) return Response.json({ configured: true, pairs: [], answers: {} })
  const order = queue(Object.keys(pairs), meta?.overlap ?? 50, slot)
  const parse = (v: unknown) => (typeof v === 'string' ? JSON.parse(v) : v)
  return Response.json(
    {
      configured: true,
      version: VERSION,
      overlap: meta?.overlap ?? 50,
      pairs: order.map((id) => parse(pairs[id])),
      answers: Object.fromEntries(Object.entries(answers ?? {}).map(([k, v]) => [k, parse(v)])),
    },
    { headers: { 'cache-control': 'no-store' } },
  )
}

export async function POST(request: Request): Promise<Response> {
  const db = redis()
  if (!db || !process.env.LABEL_CODE) return Response.json({ configured: false })
  if (!authorised(request)) return deny()
  let body: { labeller?: unknown; slot?: unknown; pairId?: unknown; label?: unknown; note?: unknown; ms?: unknown }
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: 'Bad JSON' }, { status: 400 })
  }
  const labeller = String(body.labeller ?? '').trim().toLowerCase()
  const pairId = String(body.pairId ?? '')
  const label = String(body.label ?? '')
  if (!NAME.test(labeller) || !/^p\d{3,4}$/.test(pairId) || !LABELS.has(label)) return Response.json({ error: 'Bad answer' }, { status: 400 })
  // a generous cap: enough for fast labelling, not for a script hammering the store
  const rl = `og:label:rl:${caller(request)}:${new Date().toISOString().slice(0, 13)}`
  const n = await db.incr(rl)
  if (n === 1) await db.expire(rl, 3600)
  if (n > 900) return Response.json({ error: 'Too many answers this hour' }, { status: 429 })
  const answer = {
    label,
    slot: body.slot === 'B' ? 'B' : 'A',
    note: typeof body.note === 'string' ? body.note.slice(0, 300) : '',
    ms: typeof body.ms === 'number' ? Math.round(body.ms) : null,
    at: new Date().toISOString(),
  }
  await db.hset(`og:label:${VERSION}:ans:${labeller}`, { [pairId]: JSON.stringify(answer) })
  await db.sadd(`og:label:${VERSION}:labellers`, labeller)
  return Response.json({ ok: true })
}
