// Draw the labelling set: ~400 real Dubai offer pairs, stratified so every hard case is represented,
// seeded so it is reproducible. Writes ids only to data/labels/pairs-v1.json (committed) and uploads
// the display cards to Redis (og:label:v1:*) for the label page, so supplier content never enters git.
// Usage: npx tsx scripts/eval/sample-pairs.ts [--dry]
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Redis } from '@upstash/redis'
import { loadEnv, APP_DIR } from '../lib/env'
import { loadOffers } from '../lib/corpus'
import { parseOffer } from '../../src/engine/match/extract'
import { forEachCandidate } from '../../src/engine/match/block'
import { decide, AXES, axisValue, operatorRelation } from '../../src/engine/match/score'
import { fingerprint } from '../../src/engine/match/cascade'
import { toCard } from '../../src/engine/match/card'
import { jaccard } from '../../src/engine/text'
import type { ParsedSupplierOffer } from '../../src/engine/match/model'

loadEnv()
const DRY = process.argv.includes('--dry')
export const VERSION = 'v1'
export const OVERLAP = 50

let seed = 20261205
const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const shuffle = <T>(xs: T[]) => {
  const a = [...xs]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

const parsed = loadOffers().map(parseOffer)
type Pair = { i: number; j: number; stratum: string }
const chosen: Pair[] = []
const seen = new Set<string>()
const take = (pool: Pair[], n: number) => {
  let got = 0
  for (const p of shuffle(pool)) {
    if (got >= n) break
    const k = `${Math.min(p.i, p.j)}-${Math.max(p.i, p.j)}`
    if (seen.has(k)) continue
    seen.add(k)
    chosen.push(p)
    got++
  }
  return got
}
const listing = (p: ParsedSupplierOffer) => `${p.offer.channel}:${p.offer.productCode}`
const axisDiff = (a: ParsedSupplierOffer, b: ParsedSupplierOffer) => AXES.filter((x) => axisValue(a, x) !== axisValue(b, x)).length

// S1 tickets of one attraction from different listings: same fingerprint vs exactly one axis apart
const tickets = new Map<string, number[]>()
parsed.forEach((p, i) => {
  if (p.f.kind.value !== 'ticket' || !p.f.primary.value) return
  const k = p.f.primary.value
  tickets.set(k, [...(tickets.get(k) ?? []), i])
})
const ticketSame: Pair[] = []
const ticketNear: Pair[] = []
for (const idx of tickets.values()) {
  for (let n = 0; n < Math.min(4000, idx.length * 6); n++) {
    const i = idx[Math.floor(rnd() * idx.length)]
    const j = idx[Math.floor(rnd() * idx.length)]
    if (i === j || listing(parsed[i]) === listing(parsed[j])) continue
    const d = axisDiff(parsed[i], parsed[j])
    if (d === 0) ticketSame.push({ i, j, stratum: 'ticket-same-fingerprint' })
    else if (d === 1) ticketNear.push({ i, j, stratum: 'ticket-one-axis-apart' })
  }
}

// candidate pairs the pipeline actually scores, with the rule and score that produced them
const sameOp: Pair[][] = [[], [], [], []] // score bands: <0.3, 0.3-0.6, 0.6-0.92, >=0.92
const resale: Pair[] = []
const otherOpSimilar: Pair[] = []
const sameListing: Pair[] = []
forEachCandidate(
  parsed,
  (i, j) => {
    const a = parsed[i]
    const b = parsed[j]
    if (listing(a) === listing(b)) {
      if (fingerprint(a) !== fingerprint(b)) sameListing.push({ i, j, stratum: 'options-of-one-listing' })
      return
    }
    const rel = operatorRelation(a, b)
    const d = decide(a, b)
    if (rel === 'different') {
      if (d.stage === 'review') resale.push({ i, j, stratum: 'two-operators-near-identical' })
      else if (jaccard(a.f.nameTokens, b.f.nameTokens) >= 0.5) otherOpSimilar.push({ i, j, stratum: 'two-operators-similar-title' })
      return
    }
    const band = d.score < 0.3 ? 0 : d.score < 0.6 ? 1 : d.score < 0.92 ? 2 : 3
    sameOp[band].push({ i, j, stratum: `one-operator-score-${['low', 'mid-low', 'mid-high', 'high'][band]}` })
  },
  (members) => {
    // ticket options of one listing with different fingerprints (variant splitting inside a listing)
    const byListing = new Map<string, number[]>()
    for (const m of members) byListing.set(listing(parsed[m]), [...(byListing.get(listing(parsed[m])) ?? []), m])
    for (const g of byListing.values())
      for (let x = 0; x + 1 < g.length; x += 2) if (fingerprint(parsed[g[x]]) !== fingerprint(parsed[g[x + 1]])) sameListing.push({ i: g[x], j: g[x + 1], stratum: 'options-of-one-listing' })
  },
)

// S5 one attraction, different product type (Burj ticket vs a city tour that includes it)
const crossKind: Pair[] = []
const byPrimary = new Map<string, number[]>()
parsed.forEach((p, i) => p.f.pois.forEach((poi) => byPrimary.set(poi, [...(byPrimary.get(poi) ?? []), i])))
for (const idx of byPrimary.values())
  for (let n = 0; n < 300; n++) {
    const i = idx[Math.floor(rnd() * idx.length)]
    const j = idx[Math.floor(rnd() * idx.length)]
    if (parsed[i].f.kind.value !== parsed[j].f.kind.value) crossKind.push({ i, j, stratum: 'same-attraction-different-type' })
  }

const counts = {
  ticketSame: take(ticketSame, 50),
  ticketNear: take(ticketNear, 50),
  sameListing: take(sameListing, 40),
  sameOpLow: take(sameOp[0], 35),
  sameOpMidLow: take(sameOp[1], 55),
  sameOpMidHigh: take(sameOp[2], 55),
  sameOpHigh: take(sameOp[3], 35),
  resale: take(resale, 30),
  otherOpSimilar: take(otherOpSimilar, 30),
  crossKind: take(crossKind, 20),
}
const pairs = shuffle(chosen).map((p, k) => {
  const [i, j] = rnd() < 0.5 ? [p.i, p.j] : [p.j, p.i] // random side, so A is not always the "original"
  return { id: `p${String(k + 1).padStart(3, '0')}`, stratum: p.stratum, a: parsed[i].offer.id, b: parsed[j].offer.id, ia: i, ib: j }
})
console.log('pool sizes', { ticketSame: ticketSame.length, ticketNear: ticketNear.length, sameListing: sameListing.length, sameOp: sameOp.map((b) => b.length), resale: resale.length, otherOpSimilar: otherOpSimilar.length, crossKind: crossKind.length })
console.log('taken', counts, 'total', pairs.length)

const dir = join(APP_DIR, 'data', 'labels')
mkdirSync(dir, { recursive: true })
writeFileSync(
  join(dir, `pairs-${VERSION}.json`),
  JSON.stringify({ version: VERSION, overlap: OVERLAP, createdAt: new Date().toISOString(), pairs: pairs.map(({ id, stratum, a, b }) => ({ id, stratum, a, b })) }, null, 1),
)
if (DRY) process.exit(0)

const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL
const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN
if (!url || !token) throw new Error('No Redis credentials in .env.local')
const db = new Redis({ url, token })
const cards: Record<string, string> = {}
for (const p of pairs) cards[p.id] = JSON.stringify({ id: p.id, a: toCard(parsed[p.ia].offer), b: toCard(parsed[p.ib].offer) })
const keys = Object.keys(cards)
await db.del(`og:label:${VERSION}:pairs`)
for (let k = 0; k < keys.length; k += 50) await db.hset(`og:label:${VERSION}:pairs`, Object.fromEntries(keys.slice(k, k + 50).map((id) => [id, cards[id]])))
await db.set(`og:label:${VERSION}:meta`, JSON.stringify({ version: VERSION, n: pairs.length, overlap: OVERLAP }))
console.log(`uploaded ${keys.length} pairs to og:label:${VERSION}:pairs`)
