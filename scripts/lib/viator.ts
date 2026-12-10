// Viator Partner API client for offline ingestion: honours the ratelimit-* headers, retries 429/5xx,
// and caches every response on disk so re-runs cost no supplier calls.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { APP_DIR, loadEnv } from './env'

loadEnv()
const BASE = process.env.VIATOR_BASE_URL || 'https://api.viator.com/partner'
const KEY = process.env.VIATOR_API_KEY
if (!KEY) throw new Error('VIATOR_API_KEY missing in app/.env')

export const RAW_DIR = join(APP_DIR, 'data', 'raw', 'viator')
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

export const stats = { calls: 0, cached: 0, retries: 0, waitedMs: 0 }
let remaining = 150
let resetAt = 0
let inFlight = 0
const MAX_IN_FLIGHT = 6

async function slot() {
  for (;;) {
    const now = Date.now()
    if (remaining <= 3 && now < resetAt) {
      const ms = resetAt - now + 50
      stats.waitedMs += ms
      await wait(ms)
      remaining = 150
    }
    if (inFlight < MAX_IN_FLIGHT) {
      inFlight++
      remaining--
      return
    }
    await wait(20)
  }
}

function cachePath(kind: string, key: string) {
  const dir = join(RAW_DIR, kind)
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  return join(dir, `${key.replace(/[^A-Za-z0-9_-]/g, '_')}.json`)
}

export async function viator<T>(kind: string, key: string, path: string, body?: unknown): Promise<T | null> {
  const file = cachePath(kind, key)
  if (existsSync(file)) {
    stats.cached++
    return JSON.parse(readFileSync(file, 'utf8')) as T
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    await slot()
    let res: Response
    try {
      res = await fetch(`${BASE}${path}`, {
        method: body ? 'POST' : 'GET',
        headers: {
          'exp-api-key': KEY!,
          Accept: 'application/json;version=2.0',
          'Accept-Language': 'en-US',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(20000),
      })
    } catch {
      inFlight--
      stats.retries++
      await wait(1000 * (attempt + 1))
      continue
    }
    inFlight--
    stats.calls++
    const lim = Number(res.headers.get('ratelimit-remaining'))
    const reset = Number(res.headers.get('ratelimit-reset'))
    if (Number.isFinite(lim)) remaining = Math.min(remaining, lim)
    if (Number.isFinite(reset)) resetAt = Date.now() + reset * 1000
    if (res.status === 429 || res.status >= 500) {
      stats.retries++
      remaining = 0
      await wait(Math.max(1000, (Number(res.headers.get('retry-after')) || 2) * 1000))
      continue
    }
    if (res.status === 404) return null
    if (!res.ok) throw new Error(`${path} -> ${res.status} ${(await res.text()).slice(0, 200)}`)
    const json = (await res.json()) as T
    writeFileSync(file, JSON.stringify(json))
    return json
  }
  throw new Error(`${path}: gave up after retries`)
}

export const hashKey = (x: unknown) => createHash('sha1').update(JSON.stringify(x)).digest('hex').slice(0, 16)
