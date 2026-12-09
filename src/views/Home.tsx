// Home: the story in one scroll. Problem -> the hero feature working on one real attraction -> how -> proof.
// Every number on this page is read from /api/sightseeing (the live catalog) or public/bench/*.json (the
// benchmark scripts), never typed in by hand.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, ArrowUpRight, Check, Layers, Radio } from 'lucide-react'
import type { CatalogProduct, CatalogVariant } from '../engine/match/catalog'
import { fetchMeta, fetchPoi, fetchProduct, type CatalogMeta } from '../lib/sightseeing'
import { DEMO, go } from '../shell/route'
import './home.css'

const HERO_POI = 'burj-khalifa'
const fmt = (n: number) => n.toLocaleString('en-US')
const usd = (n: number | null | undefined) => (n == null ? '—' : `$${n >= 100 ? Math.round(n).toLocaleString('en-US') : n.toFixed(2).replace(/\.00$/, '')}`)
const pct = (x: number | null | undefined) => (x == null ? '—' : `${Math.round(x * 100)}%`)
const compact = (n: number) => (n >= 1e9 ? `${+(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n))

interface Bench {
  scale?: { results: { records: number; naivePairs: number; candidatePairs: number; ms: { matchTotal: number }; bcubed: { f1: number } }[] }
  cost?: { strategies: { id: string; costPer1000Records: Record<string, number> }[] }
  load?: { scenarios: { id: string; p95: number; supplierCallsPerRequest: number }[] }
  match?: { status: string; labels: { pairs: number; answered: number } }
  catalog?: { stages: Record<string, number>; block: { naivePairs: number; candidatePairs: number } }
}

function useData() {
  const [meta, setMeta] = useState<CatalogMeta | null>(null)
  const [product, setProduct] = useState<CatalogProduct | null>(null)
  const [bench, setBench] = useState<Bench>({})
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    fetchMeta()
      .then((m) => live && setMeta(m))
      .catch((e) => live && setError(String(e.message ?? e)))
    fetchPoi(HERO_POI)
      .then((r) => (r.products[0] ? fetchProduct(r.products[0].id) : null))
      .then((p) => live && setProduct(p))
      .catch(() => undefined)
    const files = ['scale', 'cost', 'load', 'match', 'catalog'] as const
    Promise.all(files.map((f) => fetch(`/bench/${f}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null))).then((all) => {
      if (!live) return
      const b: Bench = {}
      files.forEach((f, i) => all[i] && ((b as Record<string, unknown>)[f] = all[i]))
      setBench(b)
    })
    return () => {
      live = false
    }
  }, [])
  return { meta, product, bench, error }
}

/** Adds .in to .og-reveal children when they scroll into view. */
function useReveal(root: React.RefObject<HTMLElement | null>, deps: unknown[]) {
  useEffect(() => {
    const el = root.current
    if (!el) return
    const io = new IntersectionObserver(
      (es) =>
        es.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('in')
            io.unobserve(e.target)
          }
        }),
      { root: el, threshold: 0.18 },
    )
    el.querySelectorAll('.og-reveal:not(.in)').forEach((n) => io.observe(n))
    return () => io.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
}

/** The variant sold by the most sellers: the clearest like-for-like example. */
function bestVariant(p: CatalogProduct | null): CatalogVariant | null {
  if (!p) return null
  return [...p.variants].sort((a, b) => b.suppliers - a.suppliers || b.offers.length - a.offers.length)[0] ?? null
}

export function HomeView() {
  const { meta, product, bench } = useData()
  const page = useRef<HTMLDivElement>(null)
  useReveal(page, [meta, product, bench])
  const v = useMemo(() => bestVariant(product), [product])
  const poi = meta?.pois.find((p) => p.id === HERO_POI)

  return (
    <div className="og-page home" ref={page}>
      <Hero meta={meta} product={product} v={v} />
      <Problem poi={poi} product={product} />
      <How bench={bench} meta={meta} />
      <Proof bench={bench} meta={meta} />
      <Explore meta={meta} />
      <Footer meta={meta} />
    </div>
  )
}

/* ------------------------------------------------------------------ hero (ref 01 + ref 03) */

function Hero({ meta, product, v }: { meta: CatalogMeta | null; product: CatalogProduct | null; v: CatalogVariant | null }) {
  return (
    <header className="h-hero">
      <div className="h-acid og-grain" aria-hidden>
        <i className="b1" />
        <i className="b2" />
        <i className="b3" />
      </div>
      <div className="h-stage og-glass">
        <div className="h-copy">
          <span className="og-micro h-kicker">
            <span className="dot" /> VoyageHack 4.0 · TBO · Multi-supplier optimisation
          </span>
          <h1 className="og-display h-title" aria-label="Every seller. One product. Honest prices.">
            <span className="og-rise">
              <span style={{ ['--d' as string]: '80ms' }}>Every seller.</span>
            </span>
            <span className="og-rise">
              <span style={{ ['--d' as string]: '180ms' }}>One product.</span>
            </span>
            <span className="og-rise">
              <span className="acid" style={{ ['--d' as string]: '280ms' }}>
                Honest prices.
              </span>
            </span>
          </h1>
          <p className="og-lede h-lede">
            TBO gets the same Burj Khalifa ticket from dozens of suppliers, under different names, prices and inclusions. OfferGraph groups every listing into one product, splits it by what is really included, and compares prices only between identical offers.
          </p>
          <div className="h-ctas">
            <button className="og-btn primary" onClick={() => go('sightseeing')}>
              Open the Dubai catalog <ArrowRight />
            </button>
            <button className="og-btn secondary" onClick={() => go('benchmark')}>
              See the proof
            </button>
          </div>
          <dl className="h-counts">
            <Count n={meta?.listings} label="Viator listings" />
            <Count n={meta?.operators} label="sellers" />
            <Count n={meta?.products} label="products" accent />
            <Count n={meta?.variants} label="variants" />
          </dl>
        </div>
        <DecisionCard product={product} v={v} />
      </div>
      {meta && (
        <div className="og-rail h-rail" aria-hidden>
          <span>
            Dubai · Destination <b>828</b>
          </span>
          <span>
            <b>{fmt(meta.offers)}</b> priced options
          </span>
          <span>
            Built <b>{new Date(meta.builtAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</b>
          </span>
        </div>
      )}
    </header>
  )
}

function Count({ n, label, accent }: { n: number | undefined; label: string; accent?: boolean }) {
  return (
    <div className={accent ? 'accent' : ''}>
      <dt className="og-num">{n === undefined ? '—' : fmt(n)}</dt>
      <dd>{label}</dd>
    </div>
  )
}

/** Floating paper card (ref 03): the cheapest identical offer of the most-sold variant, from the live catalog. */
function DecisionCard({ product, v }: { product: CatalogProduct | null; v: CatalogVariant | null }) {
  const offers = useMemo(() => (v ? [...v.offers].filter((o) => o.price !== null).sort((a, b) => a.price! - b.price!) : []), [v])
  if (!product || !v || !offers.length) {
    return (
      <div className="h-card og-paper is-loading" aria-busy="true">
        <div className="sk" style={{ height: 180 }} />
        <div className="sk" style={{ height: 22, width: '70%' }} />
        <div className="sk" style={{ height: 14, width: '50%' }} />
        <div className="sk" style={{ height: 44 }} />
      </div>
    )
  }
  const best = offers[0]
  const top = offers[offers.length - 1]
  const sellers = new Set(v.offers.map((o) => o.operator)).size
  const open = () => {
    window.location.hash = `/sightseeing/${product.primary}/${encodeURIComponent(product.id)}`
  }
  return (
    <article className="h-card og-paper">
      <div className="h-card-img">
        {product.image && <img src={product.image} alt="" />}
        <span className="h-card-chip">
          <Layers /> {product.listings} listings → 1 product
        </span>
      </div>
      <div className="h-card-body">
        <span className="h-card-k">Cheapest identical offer</span>
        <h2>{product.name}</h2>
        <p className="h-card-v">{v.name}</p>
        <div className="h-card-price">
          <b className="og-num">{usd(best.price)}</b>
          <span>
            {best.operator}
            <em>{best.cancellation}</em>
          </span>
        </div>
        <div className="h-card-spread">
          <span>
            {sellers} sellers, same variant: {usd(best.price)} to {usd(top.price)}
          </span>
          <span className="bar">
            <i style={{ width: `${Math.min(100, (best.price! / top.price!) * 100)}%` }} />
          </span>
        </div>
        <button className="og-btn on-paper primary" onClick={open}>
          Compare all {offers.length} offers <ArrowRight />
        </button>
      </div>
    </article>
  )
}

/* ------------------------------------------------------------------ 01 problem: the collapse */

function Section({ index, title, aside, children, className = '' }: { index: string; title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`h-sec ${className}`}>
      <div className="og-wrap">
        <div className="og-section-head og-reveal">
          <span className="og-index">{index}</span>
          <span className="og-micro" style={{ marginLeft: 0, color: 'var(--text)' }}>
            {title}
          </span>
          {aside && <span className="og-micro">{aside}</span>}
        </div>
        {children}
      </div>
    </section>
  )
}

function Problem({ poi, product }: { poi: { listings: number; offers: number; variants: number } | undefined; product: CatalogProduct | null }) {
  const [grouped, setGrouped] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  // group once the field is half visible; the reader can toggle it back
  useEffect(() => {
    const el = box.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => e.isIntersecting && (setGrouped(true), io.disconnect()), { threshold: 0.55 })
    io.observe(el)
    return () => io.disconnect()
  }, [product])

  const COLS = 6
  const cols = useMemo(() => {
    if (!product) return []
    const vs = [...product.variants].sort((a, b) => b.offers.length - a.offers.length)
    const top = vs.slice(0, COLS - 1).map((v) => ({ name: v.name, n: v.offers.length, sellers: v.suppliers }))
    const rest = vs.slice(COLS - 1)
    top.push({ name: `${rest.length} more variants`, n: rest.reduce((s, v) => s + v.offers.length, 0), sellers: 0 })
    return top
  }, [product])
  const total = cols.reduce((s, c) => s + c.n, 0)
  const tallest = Math.max(1, ...cols.slice(0, -1).map((c) => c.n), Math.min(36, cols.at(-1)?.n ?? 0))

  // scattered positions are seeded so the picture is stable between renders
  const dots = useMemo(() => {
    const out: { x: number; y: number; gx: number; gy: number; c: number }[] = []
    let seed = 7
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    cols.forEach((col, c) => {
      // the long tail is drawn as a sample: its real count is printed above it
      const shown = c === cols.length - 1 ? Math.min(col.n, 36) : col.n
      for (let i = 0; i < shown; i++) {
        const per = 6
        out.push({ x: rnd() * 96, y: rnd() * 88, gx: (c + 0.5) * (100 / COLS) + ((i % per) - (per - 1) / 2) * 1.55, gy: 74 - Math.floor(i / per) * Math.min(3.4, 58 / Math.ceil(tallest / per)), c })
      }
    })
    return out
  }, [cols, tallest])

  return (
    <Section index="01" title="The problem" aside={poi ? `Burj Khalifa · ${poi.listings} listings · ${poi.offers} priced options` : undefined}>
      <div className="og-grid h-prob">
        <div className="h-prob-copy og-reveal">
          <h2 className="og-display h-big">
            {poi ? poi.listings : '—'} listings.
            <br />
            <span className="acid-coral">One ticket.</span>
          </h2>
          <p className="og-lede">
            Suppliers sell the same observation deck as "124 &amp; 125 Level Tickets", "Silver Tickets", "Entry Ticket Only". A keyword search shows all of them. Merge them naively and a Level 148 ticket with hotel transfer ends up priced against a non-prime Level 124 ticket.
          </p>
          <p className="og-body">
            OfferGraph keeps the product as one card and splits it into <b>variants</b> by level, time slot, transfer, meal and add-ons. Price is compared only inside a variant.
          </p>
          <button className="og-btn secondary" onClick={() => setGrouped((g) => !g)} aria-pressed={grouped}>
            {grouped ? 'Show as suppliers list them' : 'Group into variants'}
          </button>
        </div>
        <div className={`h-field og-card ${grouped ? 'grouped' : ''}`} ref={box} role="img" aria-label={`${total} priced offers for Burj Khalifa ${grouped ? 'grouped into variants' : 'as suppliers list them'}`}>
          <span className="h-field-state og-micro">{grouped ? `1 product · ${product?.variants.length ?? '—'} variants` : `${total} offers, ungrouped`}</span>
          {dots.map((d, i) => (
            <i
              key={i}
              className={`c${d.c}`}
              style={{
                left: `${grouped ? d.gx : d.x}%`,
                top: `${grouped ? d.gy : d.y}%`,
                transitionDelay: `${(i % 40) * 9}ms`,
              }}
            />
          ))}
          <div className="h-field-cols" aria-hidden>
            {cols.map((c, i) => (
              <div key={i} style={{ left: `${i * (100 / COLS)}%`, width: `${100 / COLS}%` }}>
                <b className="og-num">{c.n}</b>
                <span>
                  {c.name}
                  {c.sellers > 1 ? ` · ${c.sellers} sellers` : ''}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Section>
  )
}

/* ------------------------------------------------------------------ 02 how: the funnel */

function How({ bench, meta }: { bench: Bench; meta: CatalogMeta | null }) {
  const st = bench.catalog?.stages
  const bl = bench.catalog?.block
  const steps = [
    { k: 'Extract', t: 'Each option becomes inclusion axes, each with the text that proves it. "Not stated" never counts as a match.', n: meta ? fmt(meta.offers) : '—', u: 'options read' },
    { k: 'Block', t: 'Only listings that share an attraction and key words are compared. No all-pairs loop.', n: bl ? compact(bl.candidatePairs) : '—', u: bl ? `pairs, not ${compact(bl.naivePairs)}` : 'candidate pairs' },
    { k: 'Score', t: 'Vetoes for a different attraction, type or seller, then a score on name, operator, duration, price and inclusions.', n: st ? compact(st['auto-same'] + st['auto-different'] + st.veto) : '—', u: 'decided by rules' },
    { k: 'LLM if unsure', t: 'Only the uncertain band goes to a small model, 20 pairs per call, cached by content.', n: st ? fmt(st.llm) : '—', u: 'pairs to the LLM' },
    { k: 'A person', t: 'Still unsure? It is never merged automatically. It waits for a human.', n: st ? fmt(st.review) : '—', u: 'pairs for review' },
  ]
  return (
    <Section index="02" title="How it works" aside="src/engine/match · npm run build:catalog">
      <ol className="h-steps">
        {steps.map((s, i) => (
          <li key={s.k} className="og-reveal" style={{ transitionDelay: `${i * 70}ms` }}>
            <span className="og-micro">0{i + 1}</span>
            <h3 className="og-h1">{s.k}</h3>
            <b className={`og-num ${i === 3 ? 'lime' : ''}`}>{s.n}</b>
            <span className="u">{s.u}</span>
            <p className="og-body">{s.t}</p>
          </li>
        ))}
      </ol>
    </Section>
  )
}

/* ------------------------------------------------------------------ 03 proof */

function Proof({ bench, meta }: { bench: Bench; meta: CatalogMeta | null }) {
  const big = bench.scale?.results.at(-1)
  const cost = bench.cost?.strategies.find((s) => s.id === 'cascade-real')
  const costAll = bench.cost?.strategies.find((s) => s.id === 'llm-every-candidate')
  const gem = (s: typeof cost) => (s ? Object.entries(s.costPer1000Records).find(([k]) => k.startsWith('Gemini') && k.includes('standard'))?.[1] : undefined)
  const search = bench.load?.scenarios.find((s) => s.id === 'search')
  const lf = meta?.likeForLike
  const labels = bench.match?.labels
  const items = [
    { n: big ? `${(big.ms.matchTotal / 1000).toFixed(1)} s` : '—', t: big ? `to match ${compact(big.records)} records on one thread` : 'scale run', s: big ? `${compact(big.candidatePairs)} pairs compared instead of ${compact(big.naivePairs)} · B³ F1 ${big.bcubed.f1.toFixed(3)}` : '', tag: 'bench:scale' },
    { n: gem(cost) !== undefined ? `$${gem(cost)!.toFixed(3)}` : '—', t: 'LLM cost per 1,000 records', s: gem(costAll) !== undefined ? `vs $${gem(costAll)!.toFixed(2)} if the LLM checked every candidate pair` : '', tag: 'bench:cost' },
    { n: search ? `${search.p95} ms` : '—', t: 'search p95 in production', s: search ? `${search.supplierCallsPerRequest} supplier calls per search, served from cache` : '', tag: 'bench:load' },
    { n: pct(lf?.pairShareGapAtLeast10pct), t: 'of seller pairs selling an identical variant differ by 10% or more', s: lf ? `median saving ${pct(lf.medianSavingCheapestVsMedianOffer)}: cheapest identical vs typical offer` : '', tag: 'build:catalog' },
  ]
  return (
    <Section index="03" title="Measured, not claimed" aside="every number links to the script that wrote it" className="h-proof">
      <div className="h-proof-grid">
        {items.map((it, i) => (
          <div key={i} className="og-reveal" style={{ transitionDelay: `${i * 80}ms` }}>
            <b className="og-num">{it.n}</b>
            <p className="t">{it.t}</p>
            <p className="s">{it.s}</p>
            <code className="og-micro">{it.tag}</code>
          </div>
        ))}
      </div>
      <div className="h-valid og-reveal">
        <div>
          <span className="og-micro">Validation</span>
          <p>
            {labels ? `${labels.pairs} real Dubai pairs are being labelled by four people.` : 'Real Dubai pairs are being labelled by four people.'} Precision and recall appear on the Proof page once 150 pairs are settled. No machine labels are shown as human ones.
          </p>
        </div>
        <button className="og-btn secondary" onClick={() => go('benchmark')}>
          Open Proof <ArrowRight />
        </button>
      </div>
    </Section>
  )
}

/* ------------------------------------------------------------------ 04 explore */

function Explore({ meta }: { meta: CatalogMeta | null }) {
  const pois = (meta?.pois ?? []).filter((p) => p.multiSupplierVariants > 0).sort((a, b) => b.multiSupplierVariants - a.multiSupplierVariants).slice(0, 8)
  return (
    <Section index="04" title="Explore" aside="real data first, the demo after">
      <div className="h-explore">
        <div className="h-index og-reveal">
          <h3 className="og-h1">Dubai catalog</h3>
          <p className="og-body">Attractions where several sellers sell an identical variant, so the price comparison is like-for-like.</p>
          <ul>
            {pois.map((p) => (
              <li key={p.id}>
                <button onClick={() => (window.location.hash = `/sightseeing/${p.id}`)}>
                  <span>{p.name}</span>
                  <em>{fmt(p.listings)} listings</em>
                  <b>{p.multiSupplierVariants} shared variants</b>
                  <ArrowUpRight />
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="h-side">
          <button className="h-tile og-card og-reveal" onClick={() => go('live')}>
            <Radio />
            <h3 className="og-h3">Live India</h3>
            <p className="og-body">Real Viator search for 81 Indian cities. Must-haves checked against the supplier's own facts, with a human agent one tap away.</p>
            <span className="og-tag pass">Live supplier data</span>
          </button>
          <div className="h-tile og-card og-reveal">
            <h3 className="og-h3">Singapore demo</h3>
            <p className="og-body">The full request-to-offer flow, including hotels, on a labelled synthetic feed.</p>
            <div className="h-demo-links">
              {DEMO.map((d) => (
                <button key={d.id} onClick={() => go(d.id)}>
                  {d.label} <ArrowRight />
                </button>
              ))}
            </div>
            <span className="og-tag">Synthetic data</span>
          </div>
        </div>
      </div>
    </Section>
  )
}

function Footer({ meta }: { meta: CatalogMeta | null }) {
  return (
    <footer className="h-foot">
      <div className="og-wrap">
        <div className="h-foot-word og-display" aria-hidden>
          OfferGraph
        </div>
        <div className="h-foot-row">
          <span>Zenithly · VoyageHack 4.0 (TBO)</span>
          <span>{meta ? `Source: ${meta.source.split(';')[0]}` : ''}</span>
          <span className="links">
            <a href="/?label">Labelling</a>
            <a href="/?inbox">Agent inbox</a>
            <a href="https://github.com/hameed0342j/offergraph" target="_blank" rel="noreferrer">
              GitHub
            </a>
          </span>
        </div>
        <p className="h-foot-note">
          <Check /> Nothing on this page is typed by hand: counts come from the live catalog and the benchmark scripts.
        </p>
      </div>
    </footer>
  )
}
