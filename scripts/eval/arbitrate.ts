// Run the full cascade on the real Dubai corpus with the Gemini arbiter on the uncertain band.
// Answers are cached on disk, so re-runs are free; the run's token usage is written for the cost model.
// Usage: npx tsx scripts/eval/arbitrate.ts [--max N]
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadEnv, APP_DIR } from '../lib/env'
import { loadOffers } from '../lib/corpus'
import { callGemini, diskCache, GEMINI_MODEL } from '../lib/llm'
import { runPipeline } from '../../src/engine/match/cascade'
import { makeArbiter } from '../../src/engine/match/arbiter'
loadEnv()
const max = Number(process.argv[process.argv.indexOf('--max') + 1]) || Infinity
const arbiter = makeArbiter({
  model: GEMINI_MODEL,
  call: callGemini,
  cache: diskCache(),
  batchSize: 20,
  concurrency: 3,
  onBatch: (d, t) => d % 10 === 0 && console.log(`  batch ${d}/${t}`),
})
const offers = loadOffers()
const r = await runPipeline(offers, { arbiter, maxLlmPairs: max, keepDecisions: false })
const out = {
  at: new Date().toISOString(),
  offers: offers.length,
  listings: new Set(offers.map((o) => o.productCode)).size,
  products: r.products.length,
  variants: r.products.reduce((s, p) => s + p.variants.length, 0),
  stages: r.stages,
  block: r.block,
  llm: r.llm,
  ms: r.ms,
}
writeFileSync(join(APP_DIR, 'data', 'labels', 'arbiter-run.json'), JSON.stringify(out, null, 1))
console.log(out)
