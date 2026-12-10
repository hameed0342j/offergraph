// Smoke test: send N uncertain pairs to the Gemini arbiter and print its answers next to the titles.
// Usage: npx tsx scripts/dev/arbiter-check.ts [N]
import { loadEnv } from '../lib/env'
import { loadOffers } from '../lib/corpus'
import { callGemini, diskCache, GEMINI_MODEL } from '../lib/llm'
import { runPipeline } from '../../src/engine/match/cascade'
import { makeArbiter } from '../../src/engine/match/arbiter'
loadEnv()
const n = Number(process.argv[2] ?? 40)
const arbiter = makeArbiter({ model: GEMINI_MODEL, call: callGemini, cache: diskCache(), batchSize: 20, concurrency: 2 })
const r = await runPipeline(loadOffers(), { arbiter, maxLlmPairs: n })
const byId = new Map(r.parsed.map((p) => [p.offer.id, p]))
console.log('llm usage:', r.llm, 'stages:', r.stages)
for (const d of r.decisions.filter((d) => d.stage === 'llm').slice(0, 25)) {
  const a = byId.get(d.a)!.offer
  const b = byId.get(d.b)!.offer
  console.log(`\n${d.label.padEnd(12)} (${d.score.toFixed(2)}) ${d.reason}\n  A ${a.title.slice(0, 75)} | ${a.optionTitle?.slice(0, 40) ?? ''}\n  B ${b.title.slice(0, 75)} | ${b.optionTitle?.slice(0, 40) ?? ''}`)
}
