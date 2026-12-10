// Blocking: generate candidate pairs only between offers that share an exact key, never all pairs.
// Exact-key rules scale linearly (hash grouping); fuzzy comparison runs only inside a block.
//
//   R1 ticket   : same city + attraction, both tickets. The key IS the identity (every reseller of the
//                 Burj Khalifa ticket sells the same product), so an R1 block is joined in O(n) with no
//                 pair loop; the differences live in the variant fingerprint.
//   R2 operator : same city + experience type + kind + operator (one operator's product listed twice,
//                 or reaching us through two channels)
//   R3 name     : same city + experience type + kind + two shared rare title words (MinHash band). Catches
//                 a missing or misspelt operator, and one tour resold under two operator names
//
// A pair produced by several rules or bands is visited once, under the first rule and smallest key.
import { POI_BY_ID } from '../../data/dubai/poi'
import { tokens as tok } from '../text'
import type { ParsedSupplierOffer } from './model'

export const MAX_BLOCK = 1500 // larger R2/R3 blocks are split by duration bucket, then by price band

export const normOperator = (s: string) => {
  const full = s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  const core = full
    .replace(/\b(llc|l l c|fze|fzco|fz|dmcc|tourism|tours?|travel|travels|and|co|company|ltd|l t d|dmc|the)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  // "Travel Dubai" or "Dubai Tourism & Travel" would strip to nothing: keep the full name then
  return core.length >= 3 ? core : full
}

export const unknownOperator = (s: string) => {
  const n = normOperator(s)
  return !n || /^op \d+$|unknown/.test(n)
}

const GENERIC = new Set(tok('dubai abu dhabi uae city desert safari tour tours experience adventure private shared evening morning night day half full trip from with best top'))

/** MinHash over name tokens, two rows per band: offers sharing a band (two rare words) share an R3 block */
export function nameBands(tokens: string[], primary: string | null, bands = 3): string[] {
  const own = new Set(primary ? tok(POI_BY_ID.get(primary)?.name ?? '') : [])
  const t = tokens.filter((x) => !GENERIC.has(x) && !own.has(x))
  if (t.length < 2) return []
  const out = new Set<string>()
  for (let b = 0; b < bands; b++) {
    const ranked = t
      .map((w) => {
        let h = (2166136261 ^ Math.imul(b + 1, 2654435761)) >>> 0
        for (let i = 0; i < w.length; i++) h = Math.imul(h ^ w.charCodeAt(i), 16777619) >>> 0
        return { w, h }
      })
      .sort((x, y) => x.h - y.h)
    out.add(`${b}:${[ranked[0].w, ranked[1].w].sort().join('+')}`)
  }
  return [...out]
}

export type Rule = 'R1' | 'R2' | 'R3'
const RULES: Rule[] = ['R1', 'R2', 'R3']
type Keys = Record<Rule, string[]>

/** city: Viator Dubai corpus is one city; synthetic benchmark records carry it in the product code */
const cityOf = (p: ParsedSupplierOffer) => (p.offer.channel === 'synthetic' ? p.offer.productCode.split('-')[0] : 'dxb')

export function blockKeys(p: ParsedSupplierOffer): Keys {
  const f = p.f
  const prim = f.primary.value ?? '?'
  const kind = f.kind.value ?? '?'
  const city = cityOf(p)
  if (kind === 'ticket' && prim !== '?') return { R1: [`${city}|${prim}`], R2: [], R3: [] }
  const op = unknownOperator(p.offer.supplier) ? '' : normOperator(p.offer.supplier)
  return {
    R1: [],
    R2: op ? [`${city}|${prim}|${kind}|${op}`] : [],
    R3: nameBands(f.nameTokens, f.primary.value).map((b) => `${city}|${prim}|${kind}|${b}`),
  }
}

export interface BlockStats {
  records: number
  naivePairs: number
  blocks: Record<Rule, number>
  largestBlock: number
  candidatePairs: number // pairs actually scored
  keyResolvedPairs: number // pairs decided by an R1 key without scoring
  byRule: Record<Rule, number>
  splitBlocks: number
  ms: number
}

/**
 * Calls `visit(i, j, rule)` once per candidate pair (i < j), and `joinBlock(members)` once per R1 block.
 */
export function forEachCandidate(
  items: ParsedSupplierOffer[],
  visit: (i: number, j: number, rule: Rule) => void,
  joinBlock: (members: number[]) => void,
  keysOf: (p: ParsedSupplierOffer) => Keys = blockKeys,
): BlockStats {
  const t0 = performance.now()
  const keys = items.map(keysOf)
  const stats: BlockStats = {
    records: items.length,
    naivePairs: (items.length * (items.length - 1)) / 2,
    blocks: { R1: 0, R2: 0, R3: 0 },
    largestBlock: 0,
    candidatePairs: 0,
    keyResolvedPairs: 0,
    byRule: { R1: 0, R2: 0, R3: 0 },
    splitBlocks: 0,
    ms: 0,
  }
  const owner = (i: number, j: number): string | null => {
    for (const r of RULES) {
      let best: string | null = null
      for (const k of keys[i][r]) if (keys[j][r].includes(k) && (best === null || k < best)) best = k
      if (best !== null) return `${r}#${best}`
    }
    return null
  }
  for (const rule of RULES) {
    const blocks = new Map<string, number[]>()
    keys.forEach((k, i) => {
      for (const key of k[rule]) {
        let b = blocks.get(key)
        if (!b) blocks.set(key, (b = []))
        b.push(i)
      }
    })
    for (const [key, members] of blocks) {
      if (members.length < 2) continue
      stats.blocks[rule]++
      if (rule === 'R1') {
        stats.largestBlock = Math.max(stats.largestBlock, members.length)
        stats.keyResolvedPairs += (members.length * (members.length - 1)) / 2
        joinBlock(members)
        continue
      }
      if (members.length > MAX_BLOCK) stats.splitBlocks++
      const here = `${rule}#${key}`
      for (const part of split(members, items)) {
        stats.largestBlock = Math.max(stats.largestBlock, part.length)
        for (let x = 0; x < part.length; x++)
          for (let y = x + 1; y < part.length; y++) {
            const i = part[x] < part[y] ? part[x] : part[y]
            const j = part[x] < part[y] ? part[y] : part[x]
            if (owner(i, j) !== here) continue
            stats.candidatePairs++
            stats.byRule[rule]++
            visit(i, j, rule)
          }
      }
    }
  }
  stats.ms = performance.now() - t0
  return stats
}

function groupBy(members: number[], f: (i: number) => string): number[][] {
  const m = new Map<string, number[]>()
  for (const i of members) {
    const k = f(i)
    let b = m.get(k)
    if (!b) m.set(k, (b = []))
    b.push(i)
  }
  return [...m.values()]
}

/** split an oversized block by duration bucket, then by price band, so no block exceeds MAX_BLOCK */
function split(members: number[], items: ParsedSupplierOffer[]): number[][] {
  if (members.length <= MAX_BLOCK) return [members]
  return groupBy(members, (i) => items[i].f.durationBucket.value ?? '?').flatMap((part) =>
    part.length <= MAX_BLOCK ? [part] : groupBy(part, (i) => String(Math.round(Math.log2((items[i].offer.price ?? 0) + 1) * 2))),
  )
}
