// Supplier call budget, shared by every function instance through Redis.
//
// 1. Token bucket per supplier (one EVAL round trip): a burst of searches cannot exceed the supplier's
//    rate limit, however many instances are running. Viator allows 150 requests per 10 s per key; the
//    bucket takes half of that, leaving the rest for the live search and the offline crawler.
// 2. Cache with single-flight: identical concurrent requests make one supplier call. Inside one instance
//    they share a promise; across instances a short Redis lock elects one caller and the others wait for
//    its cached answer.
// 3. A meter counts what each request actually cost (supplier calls, cache hits), so the load benchmark
//    can report supplier calls per search from response headers.
import { redis } from './redis.js'

export const LIMITS: Record<string, { capacity: number; perSecond: number }> = {
  viator: { capacity: 40, perSecond: 7.5 },
  tbo: { capacity: 10, perSecond: 2 }, // placeholder until TBO publishes its staging limits
}

const BUCKET = `
local cap = tonumber(ARGV[1])
local rate = tonumber(ARGV[2])
local now = tonumber(ARGV[3])
local cost = tonumber(ARGV[4])
local s = redis.call('HMGET', KEYS[1], 't', 'ts')
local t = tonumber(s[1]) or cap
local ts = tonumber(s[2]) or now
t = math.min(cap, t + (now - ts) / 1000 * rate)
local ok = 0
if t >= cost then
  t = t - cost
  ok = 1
end
redis.call('HSET', KEYS[1], 't', tostring(t), 'ts', tostring(now))
redis.call('PEXPIRE', KEYS[1], 60000)
return {ok, math.floor(t)}
`

export interface Meter {
  supplierCalls: number
  cacheHits: number
  coalesced: number
  denied: number
}
export const meter = (): Meter => ({ supplierCalls: 0, cacheHits: 0, coalesced: 0, denied: 0 })

/** Take `cost` tokens from a supplier's bucket. Without Redis there is no shared state: allow, the
 * per-instance cache still applies. */
export async function take(supplier: string, cost = 1): Promise<boolean> {
  const db = redis()
  const lim = LIMITS[supplier]
  if (!db || !lim) return true
  try {
    const cooling = await db.get<number>(`og:budget:cool:${supplier}`)
    if (cooling) return false
    const [ok] = (await db.eval(BUCKET, [`og:budget:${supplier}`], [lim.capacity, lim.perSecond, Date.now(), cost])) as [number, number]
    return ok === 1
  } catch (error) {
    console.warn('budget check failed', error)
    return true
  }
}

/** The supplier said it is nearly out (rate-limit headers or a 429): stop calling until its window resets. */
export async function coolDown(supplier: string, seconds: number) {
  const db = redis()
  if (db) await db.set(`og:budget:cool:${supplier}`, 1, { ex: Math.max(1, Math.min(60, Math.ceil(seconds))) }).catch(() => {})
}

const inflight = new Map<string, Promise<unknown>>()
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))

export type Source = 'cache' | 'coalesced' | 'origin'

/**
 * Read-through cache with single-flight. `fn` runs at most once per key at a time across instances;
 * `bypass` skips the cache read (benchmarks only) but still coalesces and still writes.
 */
export async function cached<T>(key: string, ttlSec: number, fn: () => Promise<T>, m: Meter, bypass = false): Promise<{ value: T; source: Source }> {
  const db = redis()
  if (db && !bypass) {
    const hit = await db.get<T>(key).catch(() => null)
    if (hit !== null && hit !== undefined) {
      m.cacheHits++
      return { value: hit, source: 'cache' }
    }
  }
  const mine = inflight.get(key) as Promise<T> | undefined
  if (mine) {
    m.coalesced++
    return { value: await mine, source: 'coalesced' }
  }
  if (db) {
    const leader = await db.set(`${key}:lock`, 1, { nx: true, px: 8000 }).catch(() => 'OK')
    if (leader !== 'OK') {
      // another instance is fetching this right now: wait briefly for its answer
      for (let k = 0; k < 10; k++) {
        await pause(150)
        const v = await db.get<T>(key).catch(() => null)
        if (v !== null && v !== undefined) {
          m.coalesced++
          return { value: v, source: 'coalesced' }
        }
      }
    }
  }
  const p = (async () => {
    try {
      const v = await fn()
      if (db) await db.set(key, v, { ex: ttlSec }).catch(() => {})
      return v
    } finally {
      inflight.delete(key)
      if (db) await db.del(`${key}:lock`).catch(() => {})
    }
  })()
  inflight.set(key, p)
  return { value: await p, source: 'origin' }
}
