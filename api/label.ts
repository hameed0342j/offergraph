// Vercel Function: the pair-labelling queue for the matching evaluation.
// GET  ?status=1        -> who is on which slot and how far they are (for the slot picker)
// GET  ?labeller&slot   -> the labeller's queue (shared pairs first, then their part) and their answers
// POST                  -> store one answer { labeller, slot, pairId, label, note }
// All need the team code in the x-label-code header (LABEL_CODE env var): the queue holds supplier
// content and the answers are evaluation data, so neither is open to the public.
import { timingSafeEqual } from 'node:crypto'
import { caller, redis } from './_lib/redis.js'

const VERSION = 'v1'
const LABELS = new Set(['same-variant', 'same-product', 'different', 'cant-tell', 'other'])
const NAME = /^[a-z0-9][a-z0-9 _-]{0,23}$/i
const SLOTS = ['A', 'B', 'C', 'D'] as const
type Slot = (typeof SLOTS)[number]
const asSlot = (v: unknown): Slot => (SLOTS.includes(v as Slot) ? (v as Slot) : 'A')

function authorised(request: Request): boolean {
  const want = process.env.LABEL_CODE ?? ''
  const got = request.headers.get('x-label-code') ?? ''
  if (!want || got.length !== want.length) return false
  return timingSafeEqual(Buffer.from(got), Buffer.from(want))
}

const deny = () => Response.json({ error: 'Wrong or missing team code' }, { status: 401 })

/**
 * Every slot starts with the same `overlap` pairs, so agreement can be measured across up to four people.
 * A and B then split the rest alternately (together they cover every pair once); C repeats B's part and
 * D repeats A's part as second opinions. If C or D stop early, everything they did still counts.
 */
function queue(ids: string[], overlap: number, slot: Slot) {
  const sorted = [...ids].sort()
  const half = slot === 'A' || slot === 'D' ? 0 : 1
  const rest = sorted.slice(overlap).filter((_, k) => k % 2 === half)
  return [...sorted.slice(0, overlap), ...rest]
}

const parse = (v: unknown) => (typeof v === 'string' ? JSON.parse(v) : v)

async function status(db: NonNullable<ReturnType<typeof redis>>) {
  const [meta, names, who] = await Promise.all([
    db.get<{ n: number; overlap: number }>(`og:label:${VERSION}:meta`),
    db.smembers(`og:label:${VERSION}:labellers`) as Promise<string[]>,
    db.hgetall<Record<string, string>>(`og:label:${VERSION}:who`),
  ])
  const people = new Map<string, { slot: Slot; done: number }>()
  for (const [name, slot] of Object.entries(who ?? {})) people.set(name, { slot: asSlot(slot), done: 0 })
  const answers = await Promise.all(names.map((n) => db.hgetall<Record<string, unknown>>(`og:label:${VERSION}:ans:${n}`)))
  names.forEach((name, k) => {
    const rows = Object.values(answers[k] ?? {}).map(parse) as { slot?: string }[]
    const count: Record<string, number> = {}
    for (const r of rows) count[asSlot(r.slot)] = (count[asSlot(r.slot)] ?? 0) + 1
    const top = Object.entries(count).sort((x, y) => y[1] - x[1])[0]?.[0]
    people.set(name, { slot: people.get(name)?.slot ?? asSlot(top), done: rows.length })
  })
  const n = meta?.n ?? 400
  const overlap = meta?.overlap ?? 50
  const per = overlap + Math.ceil((n - overlap) / 2)
  return {
    configured: true,
    perSlot: per,
    overlap,
    slots: Object.fromEntries(SLOTS.map((s) => [s, [...people].filter(([, p]) => p.slot === s).map(([name, p]) => ({ name, done: p.done }))])),
  }
}

export async function GET(request: Request): Promise<Response> {
  const db = redis()
  if (!db || !process.env.LABEL_CODE) return Response.json({ configured: false })
  if (!authorised(request)) return deny()
  const url = new URL(request.url)
  if (url.searchParams.has('status')) return Response.json(await status(db), { headers: { 'cache-control': 'no-store' } })
  const labeller = (url.searchParams.get('labeller') ?? '').trim().toLowerCase()
  const slot = asSlot(url.searchParams.get('slot'))
  if (!NAME.test(labeller)) return Response.json({ error: 'Pick a name: letters and digits, up to 24' }, { status: 400 })
  const [meta, pairs, answers] = await Promise.all([
    db.get<{ overlap: number }>(`og:label:${VERSION}:meta`),
    db.hgetall<Record<string, unknown>>(`og:label:${VERSION}:pairs`),
    db.hgetall<Record<string, unknown>>(`og:label:${VERSION}:ans:${labeller}`),
    db.hset(`og:label:${VERSION}:who`, { [labeller]: slot }),
  ])
  if (!pairs) return Response.json({ configured: true, pairs: [], answers: {} })
  const order = queue(Object.keys(pairs), meta?.overlap ?? 50, slot)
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
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 500) : ''
  if (!NAME.test(labeller) || !/^p\d{3,4}$/.test(pairId) || !LABELS.has(label)) return Response.json({ error: 'Bad answer' }, { status: 400 })
  if (label === 'other' && note.length < 2) return Response.json({ error: '"Other" needs a short comment' }, { status: 400 })
  // a generous cap: enough for fast labelling, not for a script hammering the store
  const rl = `og:label:rl:${caller(request)}:${new Date().toISOString().slice(0, 13)}`
  const n = await db.incr(rl)
  if (n === 1) await db.expire(rl, 3600)
  if (n > 900) return Response.json({ error: 'Too many answers this hour' }, { status: 429 })
  const slot = asSlot(body.slot)
  const answer = { label, slot, note, ms: typeof body.ms === 'number' ? Math.round(body.ms) : null, at: new Date().toISOString() }
  await Promise.all([
    db.hset(`og:label:${VERSION}:ans:${labeller}`, { [pairId]: JSON.stringify(answer) }),
    db.sadd(`og:label:${VERSION}:labellers`, labeller),
    db.hset(`og:label:${VERSION}:who`, { [labeller]: slot }),
  ])
  return Response.json({ ok: true })
}
