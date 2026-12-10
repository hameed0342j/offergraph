// Benchmark, real data: the Dubai sightseeing pipeline measured on the crawled Viator corpus and at
// synthetic scale. Every number is read from public/bench/*.json, written by the scripts named on each
// panel, so the page cannot drift from what was measured.
import { useEffect, useState } from 'react'
import { Coins, GitMerge, Layers, ListChecks, Scale, Timer } from 'lucide-react'
import { BarRow, d, Panel, PanelHead } from '../ui/kit'
import './realbench.css'

interface ScaleRow {
  records: number
  naivePairs: number
  candidatePairs: number
  pairsPerRecord: number
  uncertainPer1000: number
  ms: { matchTotal: number }
  recordsPerSecond: number
  peakRssMB: number
  bcubed: { precision: number; recall: number; f1: number }
}
interface ScaleJson {
  machine: string
  method: string
  results: ScaleRow[]
}
interface CatalogJson {
  builtAt: string
  offers: number
  listings: number
  operators: number
  products: number
  variants: number
  stages: Record<string, number>
  block?: { naivePairs: number; candidatePairs: number; keyResolvedPairs: number; ms: number }
  pipelineMs?: number
  likeForLike: {
    variantsWithSeveralSuppliers: number
    sellerPairs: number
    pairShareGapAtLeast10pct: number
    pairMedianGap: number
    pairShareTermsDiffer: number
    medianSavingCheapestVsMedianOffer: number
    method: string
  }
}
interface CostJson {
  measured: { calls: number; pairsSent: number; pairsPerCall: number; inputTokensPerPair: number; outputTokensPerPair: number; model: string }
  strategies: { id: string; label: string; pairsPer1000: number; costPer1000Records: Record<string, number> }[]
  tboCatalog: { products: number; fullBuild: Record<string, number> }
}
interface MatchJson {
  status: string
  labels: { pairs: number; answered: number; gold: number; labellers: string[]; agreement: { threeClass: number | null; sameProduct: number | null; units?: number } }
  evaluatedOn?: string
  systems?: { id: string; name: string; m: { n: number; product: { precision: number | null; recall: number | null; f1: number | null; falseMergeRate: number | null }; variant: { f1: number | null } } }[]
}
interface LoadJson {
  base: string
  scenarios: { id: string; label: string; requests: number; p50: number; p95: number; supplierCallsPerRequest: number; cacheHitRate: number | null; denied?: number }[]
}

function useJson<T>(path: string): T | null {
  const [v, setV] = useState<T | null>(null)
  useEffect(() => {
    fetch(path)
      .then((r) => (r.ok ? r.json() : null))
      .then(setV, () => setV(null))
  }, [path])
  return v
}

const n = (x: number) => x.toLocaleString('en-US')
const trim = (s: string) => s.replace(/\.0$/, '')
const big = (x: number) => (x >= 1e9 ? `${trim((x / 1e9).toFixed(x >= 1e11 ? 0 : 1))}B` : x >= 1e6 ? `${trim((x / 1e6).toFixed(1))}M` : x >= 1e3 ? `${Math.round(x / 1e3)}k` : String(x))
const pct = (x: number | null | undefined, digits = 0) => (x === null || x === undefined ? '—' : `${(x * 100).toFixed(digits)}%`)
const money = (x: number) => (x < 0.1 ? `$${x.toFixed(3)}` : x < 100 ? `$${x.toFixed(2)}` : `$${n(Math.round(x))}`)
const PRICE = 'Gemini 3.5 Flash-Lite · standard'

/** The chart: the four headline numbers, ranked like a top list. Read from the same files as the panels below. */
function TopChart({ scale, cost, load, cat }: { scale: ScaleJson | null; cost: CostJson | null; load: LoadJson | null; cat: CatalogJson | null }) {
  const last = scale?.results[scale.results.length - 1]
  const casc = cost?.strategies.find((s) => s.id === 'cascade-real')?.costPer1000Records[PRICE]
  const all = cost?.strategies.find((s) => s.id === 'llm-every-candidate')?.costPer1000Records[PRICE]
  const search = load?.scenarios.find((s) => s.id === 'search')
  const lf = cat?.likeForLike
  const rows = [
    { n: last ? `${(last.ms.matchTotal / 1000).toFixed(1)} s` : '—', t: last ? `to match ${big(last.records)} records` : 'to match the largest run', s: last ? `B³ F1 ${last.bcubed.f1.toFixed(3)} · one thread` : '', tag: 'bench:scale' },
    { n: casc !== undefined ? money(casc) : '—', t: 'LLM cost per 1,000 records', s: all !== undefined ? `vs ${money(all)} sending every candidate pair` : '', tag: 'bench:cost' },
    { n: search ? `${search.p95} ms` : '—', t: 'p95 attraction search', s: search ? `${search.supplierCallsPerRequest} supplier calls per request` : '', tag: 'bench:load' },
    { n: pct(lf?.medianSavingCheapestVsMedianOffer), t: 'median saving, identical offers only', s: lf ? `${pct(lf.pairShareGapAtLeast10pct)} of seller pairs differ by 10% or more` : '', tag: 'build:catalog' },
  ]
  return (
    <section className="rb-chart" aria-label="Headline numbers">
      <h2>Top numbers this round</h2>
      <ol>
        {rows.map((r, i) => (
          <li key={r.tag + i} className="a-blur" style={d(120 + i * 70)}>
            <span className="rb-rank">{i + 1}</span>
            <div>
              <b>{r.n}</b>
              <span>{r.t}</span>
              {r.s && <em>{r.s}</em>}
            </div>
            <code>{r.tag}</code>
          </li>
        ))}
      </ol>
    </section>
  )
}

export function RealBench() {
  const scale = useJson<ScaleJson>('/bench/scale.json')
  const cat = useJson<CatalogJson>('/bench/catalog.json')
  const cost = useJson<CostJson>('/bench/cost.json')
  const match = useJson<MatchJson>('/bench/match.json')
  const load = useJson<LoadJson>('/bench/load.json')

  return (
    <div className="rb">
      <TopChart scale={scale} cost={cost} load={load} cat={cat} />
      <div className="rb-row">
        <Panel delay={120} className="rb-scale">
          <PanelHead icon={<Scale />} title="Scale: blocking instead of all pairs" action={<code>bench:scale</code>} />
          {scale ? (
            <>
              <div className="rb-scroll">
              <table className="rb-table">
                <thead>
                  <tr>
                    <th>Records</th>
                    <th>Pairs compared</th>
                    <th>of all pairs</th>
                    <th>Time</th>
                    <th>Memory</th>
                    <th>B³ F1</th>
                  </tr>
                </thead>
                <tbody>
                  {scale.results.map((r) => (
                    <tr key={r.records}>
                      <td>{big(r.records)}</td>
                      <td>{big(r.candidatePairs)}</td>
                      <td className="dim">{big(r.naivePairs)}</td>
                      <td>{(r.ms.matchTotal / 1000).toFixed(1)} s</td>
                      <td>{r.peakRssMB} MB</td>
                      <td className="lime">{r.bcubed.f1.toFixed(3)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
              {(() => {
                const last = scale.results[scale.results.length - 1]
                return (
                  <p className="rb-note">
                    At {big(last.records)} records the pipeline compares {big(last.candidatePairs)} pairs instead of {big(last.naivePairs)} ({n(Math.round(last.naivePairs / last.candidatePairs))}× fewer) at {n(last.recordsPerSecond)} records/s on one thread. {scale.machine}.
                  </p>
                )
              })()}
            </>
          ) : (
            <p className="rb-note">Loading…</p>
          )}
        </Panel>

        <Panel delay={180} className="rb-funnel">
          <PanelHead icon={<GitMerge />} title="Real Dubai corpus: where each pair is decided" action={<code>build:catalog</code>} />
          {cat && (
            <>
              <p className="rb-lede">
                {n(cat.offers)} priced options from {n(cat.listings)} Viator listings by {n(cat.operators)} sellers → {n(cat.products)} products, {n(cat.variants)} variants
                {cat.pipelineMs ? `, in ${(cat.pipelineMs / 1000).toFixed(1)} s` : ''}.
              </p>
              <div className="rows">
                {cat.block && <BarRow label="All pairs" value={big(cat.block.naivePairs)} frac={1} tone="dim" delay={240} />}
                {cat.block && <BarRow label="Candidate pairs after blocking" value={big(cat.block.candidatePairs)} frac={Math.log10(cat.block.candidatePairs) / Math.log10(cat.block.naivePairs)} tone="grey" delay={280} />}
                <BarRow label="Rule veto (different attraction, type or seller)" value={big(cat.stages.veto)} frac={Math.log10(cat.stages.veto) / Math.log10(cat.block?.naivePairs ?? 1e7)} tone="grey" delay={320} />
                <BarRow label="Rules: same / different by score" value={`${n(cat.stages['auto-same'])} / ${n(cat.stages['auto-different'])}`} frac={Math.log10(cat.stages['auto-same'] + cat.stages['auto-different']) / Math.log10(cat.block?.naivePairs ?? 1e7)} tone="grey" delay={360} />
                <BarRow label="Sent to the LLM (uncertain band)" value={n(cat.stages.llm)} frac={Math.log10(cat.stages.llm) / Math.log10(cat.block?.naivePairs ?? 1e7)} tone="lime" delay={400} />
                <BarRow label="Left for a person (never auto-merged)" value={n(cat.stages.review)} frac={Math.log10(cat.stages.review) / Math.log10(cat.block?.naivePairs ?? 1e7)} tone="dim" delay={440} />
              </div>
              <p className="rb-note">Bars on a log scale. Ticket pairs of the same attraction are joined by key without being compared at all.</p>
            </>
          )}
        </Panel>

        <Panel delay={240} className="rb-cost">
          <PanelHead icon={<Coins />} title="LLM cost per 1,000 records" action={<code>bench:cost</code>} />
          {cost && (
            <>
              <div className="rows">
                {cost.strategies
                  .filter((s) => s.id !== 'llm-every-pair')
                  .map((s, i) => {
                    const v = s.costPer1000Records[PRICE]
                    const max = Math.max(...cost.strategies.filter((x) => x.id !== 'llm-every-pair').map((x) => x.costPer1000Records[PRICE]))
                    return <BarRow key={s.id} label={s.label} kind={`${n(s.pairsPer1000)} pairs`} value={money(v)} frac={Math.log10(v * 1000) / Math.log10(max * 1000)} tone={s.id.startsWith('cascade') ? 'lime' : 'grey'} delay={300 + i * 50} />
                  })}
              </div>
              <div className="rb-kv">
                {Object.entries(cost.tboCatalog.fullBuild).map(([k, v]) => (
                  <div key={k}>
                    <small>{k}</small>
                    <b>{money(v)}</b>
                  </div>
                ))}
              </div>
              <p className="rb-note">
                Above: one full build of a {n(cost.tboCatalog.products)}-product catalog (TBO's sightseeing size). Measured on {n(cost.measured.pairsSent)} real pairs in {cost.measured.calls} calls of {cost.measured.pairsPerCall}: {cost.measured.inputTokensPerPair} input and{' '}
                {cost.measured.outputTokensPerPair} output tokens per pair (thinking included). Answers are cached by pair content, so rebuilds pay only for changed listings.
              </p>
            </>
          )}
        </Panel>
      </div>

      <div className="rb-row">
        <Panel delay={300} className="rb-lfl">
          <PanelHead icon={<Layers />} title="Like-for-like: identical variants, different prices" action={<code>build:catalog</code>} />
          {cat && (
            <>
              <div className="rb-big">
                <div>
                  <b>{pct(cat.likeForLike.pairShareGapAtLeast10pct)}</b>
                  <span>of {n(cat.likeForLike.sellerPairs)} seller pairs selling an identical variant differ by ≥10%</span>
                </div>
                <div>
                  <b>{pct(cat.likeForLike.pairMedianGap)}</b>
                  <span>median price gap between two sellers of the same variant</span>
                </div>
                <div>
                  <b>{pct(cat.likeForLike.medianSavingCheapestVsMedianOffer)}</b>
                  <span>median saving: cheapest identical offer vs the median one</span>
                </div>
                <div>
                  <b>{pct(cat.likeForLike.pairShareTermsDiffer)}</b>
                  <span>of those pairs differ in cancellation terms</span>
                </div>
              </div>
              <p className="rb-note">
                {n(cat.likeForLike.variantsWithSeveralSuppliers)} variants are sold by more than one seller. {cat.likeForLike.method} For comparison, TourTruth found 25.9% of 1,289 identical tours differ by ≥10% between two platforms.
              </p>
            </>
          )}
        </Panel>

        <Panel delay={360} className="rb-match">
          <PanelHead icon={<ListChecks />} title="Matching quality on human labels" action={<code>eval:match</code>} />
          {match && match.status !== 'awaiting-labels' && match.systems ? (
            <>
              <div className="rb-scroll">
              <table className="rb-table">
                <thead>
                  <tr>
                    <th>System</th>
                    <th>Precision</th>
                    <th>Recall</th>
                    <th>F1</th>
                    <th>False merges</th>
                    <th>Variant F1</th>
                  </tr>
                </thead>
                <tbody>
                  {match.systems.map((s) => (
                    <tr key={s.id}>
                      <td>{s.name.split(' (')[0]}</td>
                      <td>{s.m.product.precision?.toFixed(3) ?? '—'}</td>
                      <td>{s.m.product.recall?.toFixed(3) ?? '—'}</td>
                      <td className="lime">{s.m.product.f1?.toFixed(3) ?? '—'}</td>
                      <td>{pct(s.m.product.falseMergeRate, 1)}</td>
                      <td>{s.m.variant.f1?.toFixed(3) ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
              <p className="rb-note">
                {n(match.labels.gold)} gold pairs from {match.labels.labellers.length} labellers; agreement (Krippendorff’s α, {n(match.labels.agreement.units ?? 0)} pairs labelled by two or more) = {match.labels.agreement.threeClass?.toFixed(2) ?? '—'}; same-product α = {match.labels.agreement.sameProduct?.toFixed(2) ?? '—'}. Evaluated on {match.evaluatedOn}. Product-level metrics; false merges = share of merged pairs that are different products.
              </p>
            </>
          ) : (
            <p className="rb-note">
              {match ? `${n(match.labels.pairs)} real Dubai pairs, stratified across every score band and the hard cases (resellers, look-alike tours, 124/125 vs 148), are being labelled by up to four people: all start with the same 50 pairs for agreement, A and B split the rest, C and D give second opinions. ${n(match.labels.answered)} answered so far.` : 'Loading…'} Precision, recall and false-merge rate for rules, LLM-on-every-pair and the cascade appear here once labelling is done. No machine labels are shown as human ones.
            </p>
          )}
        </Panel>

        <Panel delay={420} className="rb-load">
          <PanelHead icon={<Timer />} title="Serving: latency and supplier calls" action={<code>bench:load</code>} />
          {load ? (
            <>
              <div className="rb-scroll">
              <table className="rb-table">
                <thead>
                  <tr>
                    <th>Scenario</th>
                    <th>p50</th>
                    <th>p95</th>
                    <th>Supplier calls / request</th>
                    <th>Cache hits</th>
                    <th>Refused by budget</th>
                  </tr>
                </thead>
                <tbody>
                  {load.scenarios.map((s) => (
                    <tr key={s.id}>
                      <td>
                        {s.label}
                        <em> · {n(s.requests)} req</em>
                      </td>
                      <td>{Math.round(s.p50)} ms</td>
                      <td>{Math.round(s.p95)} ms</td>
                      <td className={s.supplierCallsPerRequest === 0 ? 'lime' : ''}>{s.supplierCallsPerRequest.toFixed(2)}</td>
                      <td>{pct(s.cacheHitRate)}</td>
                      <td>{s.denied ? n(s.denied) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
              <p className="rb-note">Measured against {load.base} from one client in India (network included). Search and product pages never call a supplier; only a price check does, behind a shared per-supplier token bucket, a 10-minute cache and single-flight{(() => {
                  const b = load.scenarios.find((x) => x.id === 'burst')
                  return b ? `: ${b.requests} identical requests at once made ${Math.round(b.supplierCallsPerRequest * b.requests)} supplier calls in total` : ''
                })()}. Calls the budget refuses keep the catalog price, marked as not rechecked.</p>
            </>
          ) : (
            <p className="rb-note">Loading…</p>
          )}
        </Panel>
      </div>
    </div>
  )
}
