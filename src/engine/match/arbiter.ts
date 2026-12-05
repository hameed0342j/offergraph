// LLM arbiter for the uncertain band only. Transport-agnostic: the caller supplies `call` (Gemini or
// Claude) and a cache (disk for offline builds, Redis in the API). Pairs are batched, each answer is
// cached under a content hash of the pair, so a pair is paid for once no matter how often it recurs.
import type { Arbiter, ArbiterAnswer, ArbiterItem, LlmUsage } from './cascade'
import type { ParsedSupplierOffer } from './model'

export const ARBITER_SYSTEM = `You check whether two activity listings from a travel marketplace sell the same product.
Same product: a traveller booking either gets the same activity from the same operator setup (same itinerary, same core experience). Options such as hotel transfer, time slot, seating class or an add-on may differ.
Labels:
- "same-variant": same product AND the same inclusions (nothing stated on one side contradicts or is missing from the other).
- "same-product": same product, but stated inclusions differ (transfer, slot, meal, add-on, private vs shared, level).
- "different": a different activity, itinerary or package (e.g. morning vs overnight safari, city tour vs desert safari, a different route).
- "unsure": the text does not let you decide.
Use only the text given. Never assume an inclusion that is not stated. Reason in at most 15 words, naming the deciding detail.`

export const ARBITER_SCHEMA = {
  type: 'object',
  properties: {
    answers: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          label: { type: 'string', enum: ['same-variant', 'same-product', 'different', 'unsure'] },
          reason: { type: 'string' },
        },
        required: ['id', 'label', 'reason'],
      },
    },
  },
  required: ['answers'],
} as const

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s)

export function describe(p: ParsedSupplierOffer) {
  const o = p.offer
  const dur = o.durationMin === null ? null : o.durationMax && o.durationMax !== o.durationMin ? `${o.durationMin}-${o.durationMax} min` : `${o.durationMin} min`
  return {
    operator: o.supplier,
    title: clip(o.title, 120),
    option: o.optionTitle ? clip(o.optionTitle, 80) : undefined,
    includes: o.inclusions.slice(0, 6).map((t) => clip(t, 70)),
    excludes: o.exclusions.slice(0, 4).map((t) => clip(t, 60)),
    duration: dur ?? undefined,
    price: o.price === null ? undefined : `${o.price} ${o.currency}`,
  }
}

function fnv(s: string, seed: number) {
  let h = (2166136261 ^ seed) >>> 0
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0
  return h.toString(16).padStart(8, '0')
}
/** order-independent content hash of a pair: same two listings, same key, whichever comes first */
export function pairKey(a: ParsedSupplierOffer, b: ParsedSupplierOffer) {
  const [x, y] = [JSON.stringify(describe(a)), JSON.stringify(describe(b))].sort()
  const s = `v1|${x}|${y}`
  return fnv(s, 1) + fnv(s, 2)
}

export interface CallResult {
  text: string
  inputTokens: number
  outputTokens: number
}
export interface ArbiterCache {
  get(keys: string[]): Promise<(ArbiterAnswer | null)[]>
  set(entries: [string, ArbiterAnswer][]): Promise<void>
}

export interface ArbiterOptions {
  model: string
  call: (system: string, user: string) => Promise<CallResult>
  cache?: ArbiterCache
  batchSize?: number
  concurrency?: number
  onBatch?: (done: number, total: number) => void
}

export function userPrompt(batch: ArbiterItem[]) {
  return `Decide each pair. Return one answer per id.\n${JSON.stringify(batch.map((it) => ({ id: it.id, a: describe(it.a), b: describe(it.b) })))}`
}

export function makeArbiter(opt: ArbiterOptions): Arbiter {
  const size = opt.batchSize ?? 20
  return async (items) => {
    const t0 = performance.now()
    const usage: LlmUsage = { model: opt.model, calls: 0, pairs: items.length, inputTokens: 0, outputTokens: 0, cached: 0, ms: 0 }
    const keys = items.map((it) => pairKey(it.a, it.b))
    const hits = opt.cache ? await opt.cache.get(keys) : items.map(() => null)
    const answers: ArbiterAnswer[] = []
    const todo: { it: ArbiterItem; key: string }[] = []
    items.forEach((it, k) => {
      const h = hits[k]
      if (h) {
        answers.push({ ...h, id: it.id })
        usage.cached++
      } else todo.push({ it, key: keys[k] })
    })
    const batches: { it: ArbiterItem; key: string }[][] = []
    for (let k = 0; k < todo.length; k += size) batches.push(todo.slice(k, k + size))
    let next = 0
    let done = 0
    const worker = async () => {
      while (next < batches.length) {
        const batch = batches[next++]
        // ids inside a prompt are short and local; mapped back to the caller's ids below
        const local = batch.map((x, k) => ({ ...x.it, id: String(k + 1) }))
        let got: ArbiterAnswer[] = []
        try {
          const r = await opt.call(ARBITER_SYSTEM, userPrompt(local))
          usage.calls++
          usage.inputTokens += r.inputTokens
          usage.outputTokens += r.outputTokens
          got = parseAnswers(r.text)
        } catch (e) {
          console.warn('arbiter batch failed:', (e as Error).message)
        }
        const byLocal = new Map(got.map((g) => [g.id, g]))
        const fresh: [string, ArbiterAnswer][] = []
        batch.forEach((x, k) => {
          const g = byLocal.get(String(k + 1))
          if (!g) return // missing answer: the pair falls to human review, and is retried next run
          answers.push({ ...g, id: x.it.id })
          if (g.label !== 'unsure') fresh.push([x.key, { ...g, id: '' }])
        })
        if (fresh.length && opt.cache) await opt.cache.set(fresh)
        opt.onBatch?.(++done, batches.length)
      }
    }
    await Promise.all(Array.from({ length: Math.min(opt.concurrency ?? 2, batches.length) }, worker))
    usage.ms = performance.now() - t0
    return { answers, usage }
  }
}

const LABELS = new Set(['same-variant', 'same-product', 'different', 'unsure'])
export function parseAnswers(text: string): ArbiterAnswer[] {
  try {
    const j = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')) as { answers?: unknown }
    if (!Array.isArray(j.answers)) return []
    return j.answers
      .filter((a): a is ArbiterAnswer => !!a && typeof a === 'object' && typeof (a as ArbiterAnswer).id === 'string' && LABELS.has((a as ArbiterAnswer).label))
      .map((a) => ({ id: a.id, label: a.label, reason: String(a.reason ?? '').slice(0, 200) }))
  } catch {
    return []
  }
}
