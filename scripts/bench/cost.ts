// LLM cost model from measured usage: tokens per arbitrated pair come from the real Gemini runs on the
// Dubai corpus, uncertain pairs per 1,000 records from the real corpus and the 1M-record scale run.
// Prices are list prices per 1M tokens as published on 5 Dec 2026 (output includes thinking tokens).
// Usage: npx tsx scripts/bench/cost.ts
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { APP_DIR } from '../lib/env'

interface Run {
  offers: number
  stages: Record<string, number>
  block: { candidatePairs: number; naivePairs: number }
  llm: { model: string; calls: number; pairs: number; inputTokens: number; outputTokens: number; cached: number }
}
const read = <T>(p: string): T => JSON.parse(readFileSync(join(APP_DIR, p), 'utf8'))
const runs = [read<Run>('data/labels/arbiter-run-full-v1.json'), read<Run>('data/labels/arbiter-run.json')]
const latest = runs[1]
const scale = read<{ results: { records: number; uncertainPer1000: number; candidatePairs: number }[] }>('public/bench/scale.json')

// measured: only pairs that were actually sent (cached answers cost nothing and are excluded)
const sent = runs.reduce((s, r) => s + (r.llm.pairs - r.llm.cached), 0)
const inTok = runs.reduce((s, r) => s + r.llm.inputTokens, 0)
const outTok = runs.reduce((s, r) => s + r.llm.outputTokens, 0)
const calls = runs.reduce((s, r) => s + r.llm.calls, 0)
const perPair = { input: inTok / sent, output: outTok / sent }

const PRICES = [
  { model: 'Gemini 3.5 Flash-Lite', mode: 'standard', input: 0.3, output: 2.5, source: 'ai.google.dev/gemini-api/docs/pricing' },
  { model: 'Gemini 3.5 Flash-Lite', mode: 'batch (50% off)', input: 0.15, output: 1.25, source: 'ai.google.dev/gemini-api/docs/pricing' },
  { model: 'Claude Haiku 5.5', mode: 'standard', input: 0.1, output: 0.5, source: 'claude.com/pricing (prompts up to 100K tokens)' },
  { model: 'Claude Haiku 5.5', mode: 'batch (50% off)', input: 0.05, output: 0.25, source: 'claude.com/pricing, Message Batches API' },
]
const pairCost = (p: (typeof PRICES)[number]) => (perPair.input * p.input + perPair.output * p.output) / 1e6

// how many pairs per 1,000 records each strategy sends to the model
const realUncertainPer1000 = (latest.stages.llm / latest.offers) * 1000
const at1M = scale.results.find((r) => r.records === 1_000_000)!
const strategies = [
  { id: 'cascade-real', label: 'Cascade, real Dubai corpus (uncertain band only)', pairsPer1000: realUncertainPer1000 },
  { id: 'cascade-1m', label: 'Cascade at 1M records (scale run)', pairsPer1000: at1M.uncertainPer1000 },
  { id: 'llm-every-candidate', label: 'LLM on every blocked candidate pair', pairsPer1000: (latest.block.candidatePairs / latest.offers) * 1000 },
  { id: 'llm-every-pair', label: 'LLM on every pair (no blocking), real corpus', pairsPer1000: (latest.block.naivePairs / latest.offers) * 1000 },
]

const rows = strategies.map((s) => ({
  ...s,
  pairsPer1000: Math.round(s.pairsPer1000),
  costPer1000Records: Object.fromEntries(PRICES.map((p) => [`${p.model} · ${p.mode}`, Math.round(s.pairsPer1000 * pairCost(p) * 10000) / 10000])),
}))

const TBO_PRODUCTS = 200_000 // TBO investor deck, Dec 2025: 200,000+ sightseeing products
const out = {
  generatedAt: new Date().toISOString(),
  measured: {
    model: latest.llm.model,
    calls,
    pairsSent: sent,
    pairsPerCall: Math.round((sent / calls) * 10) / 10,
    inputTokens: inTok,
    outputTokens: outTok,
    inputTokensPerPair: Math.round(perPair.input),
    outputTokensPerPair: Math.round(perPair.output),
    note: 'Output tokens include thinking tokens (billed as output). Claude counts tokens with its own tokenizer, so Claude costs are estimates from Gemini token counts.',
  },
  prices: PRICES,
  strategies: rows,
  tboCatalog: {
    products: TBO_PRODUCTS,
    fullBuild: Object.fromEntries(PRICES.map((p) => [`${p.model} · ${p.mode}`, Math.round(((at1M.uncertainPer1000 * TBO_PRODUCTS) / 1000) * pairCost(p) * 100) / 100])),
    note: 'One full build of a 200,000-record catalog at the 1M-run uncertain rate; afterwards only new or changed listings are arbitrated, and answers are cached by pair content.',
  },
}
writeFileSync(join(APP_DIR, 'public', 'bench', 'cost.json'), JSON.stringify(out, null, 1))
console.log(JSON.stringify(out, null, 1))
