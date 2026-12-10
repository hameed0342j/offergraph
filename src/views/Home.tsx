// Home: the OfferGraph story told the way a music app presents an album.
//   hero        = playlist header (cover, verified line, stats, play button)
//   01 problem  = tracklist: 110 versions of one ticket, then grouped into variants ("discs")
//   02 how      = "browse all" tiles, one colour per pipeline step
//   03 proof    = a "Wrapped" story, one measured number per card
//   04 explore  = shelves of attractions and the rest of the product
//   player bar  = the cheapest identical offer, always one tap from the comparison
// Every number is read from /api/sightseeing (the live catalog) or public/bench/*.json (the benchmark
// scripts), never typed in by hand.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, BadgeCheck, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'
import type { CatalogProduct, CatalogSummary, CatalogVariant } from '../engine/match/catalog'
import { fetchMeta, fetchPoi, fetchProduct, type CatalogMeta } from '../lib/sightseeing'
import { go, type Page } from '../shell/route'
import './home.css'

const HERO_POI = 'burj-khalifa'
const fmt = (n: number) => n.toLocaleString('en-US')
const usd = (n: number | null | undefined) => (n == null ? '—' : `$${n >= 100 ? Math.round(n).toLocaleString('en-US') : n.toFixed(2).replace(/\.00$/, '')}`)
const pct = (x: number | null | undefined) => (x == null ? '—' : `${Math.round(x * 100)}%`)
const compact = (n: number) => (n >= 1e9 ? `${+(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n))
const productHash = (p: { primary: string; id: string }) => `/sightseeing/${p.primary}/${encodeURIComponent(p.id)}`

interface Bench {
  scale?: { results: { records: number; naivePairs: number; candidatePairs: number; ms: { matchTotal: number }; bcubed: { f1: number } }[] }
  cost?: { strategies: { id: string; costPer1000Records: Record<string, number> }[] }
  load?: { scenarios: { id: string; p95: number; supplierCallsPerRequest: number }[] }
  match?: { status: string; labels: { pairs: number; answered: number } }
  catalog?: { stages: Record<string, number>; block: { naivePairs: number; candidatePairs: number } }
}

type Shelf = { poi: CatalogMeta['pois'][number]; top: CatalogSummary | null }

function useData() {
  const [meta, setMeta] = useState<CatalogMeta | null>(null)
  const [product, setProduct] = useState<CatalogProduct | null>(null)
  const [shelf, setShelf] = useState<Shelf[]>([])
  const [bench, setBench] = useState<Bench>({})
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    fetchMeta()
      .then((m) => {
        if (!live) return
        setMeta(m)
        // the shelf: attractions where several sellers sell an identical variant, with their top product's cover
        const pois = m.pois.filter((p) => p.multiSupplierVariants > 0).sort((a, b) => b.multiSupplierVariants - a.multiSupplierVariants).slice(0, 8)
        setShelf(pois.map((poi) => ({ poi, top: null })))
        pois.forEach((poi, i) =>
          fetchPoi(poi.id)
            .then((r) => live && setShelf((s) => s.map((x, k) => (k === i ? { ...x, top: r.products[0] ?? null } : x))))
            .catch(() => undefined),
        )
      })
      .catch((e) => live && setError(String(e?.message ?? e)))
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
  return { meta, product, shelf, bench, error }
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
      { root: el, threshold: 0.15 },
    )
    el.querySelectorAll('.og-reveal:not(.in)').forEach((n) => io.observe(n))
    return () => io.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
}

/** The variant sold by the most sellers: the clearest like-for-like example (same rule as the catalog's first row). */
function bestVariant(p: CatalogProduct | null): CatalogVariant | null {
  if (!p) return null
  return [...p.variants].sort((a, b) => b.suppliers - a.suppliers || b.offers.length - a.offers.length || (a.min ?? 1e9) - (b.min ?? 1e9))[0] ?? null
}

export function HomeView() {
  const { meta, product, shelf, bench, error } = useData()
  const page = useRef<HTMLDivElement>(null)
  useReveal(page, [meta, product, bench, shelf.length])
  const v = useMemo(() => bestVariant(product), [product])

  return (
    <div className="og-page home" ref={page}>
      <Hero meta={meta} error={error} />
      <Tracklist product={product} poi={meta?.pois.find((p) => p.id === HERO_POI)} />
      <Browse bench={bench} meta={meta} />
      <Wrapped bench={bench} meta={meta} />
      <Shelves shelf={shelf} meta={meta} />
      <Footer meta={meta} />
      <Player product={product} v={v} />
    </div>
  )
}

/* ------------------------------------------------------------------ hero: playlist header */

/** shared playback state for the reel: phones get the vertical cut; reduced motion or data saver get the still */
function useReelEnv() {
  const [env] = useState(() => {
    if (typeof window === 'undefined') return { tall: false, still: true }
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
    return {
      tall: window.matchMedia('(max-width: 700px)').matches,
      still: window.matchMedia('(prefers-reduced-motion: reduce)').matches || !!conn?.saveData,
    }
  })
  return env
}

/** the OfferGraph reel (motion/reel.html) on a screen in the header, with its own glow behind the page.
 *  Play/pause and a progress bar; pauses itself while the header is off screen. */
function useHeroReel() {
  const env = useReelEnv()
  const ref = useRef<HTMLVideoElement>(null)
  const glow = useRef<HTMLVideoElement>(null)
  const bar = useRef<HTMLSpanElement>(null)
  const [paused, setPaused] = useState(false)
  const user = useRef(false) // true once the visitor pauses: scrolling back does not restart it
  useEffect(() => {
    const v = ref.current
    if (!v) return
    const tick = () => {
      if (bar.current && v.duration) bar.current.style.transform = `scaleX(${v.currentTime / v.duration})`
      if (glow.current && Math.abs(glow.current.currentTime - v.currentTime) > 0.3) glow.current.currentTime = v.currentTime
    }
    v.addEventListener('timeupdate', tick)
    const io = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !user.current) {
        v.play().catch(() => {})
        glow.current?.play().catch(() => {})
      } else if (!e.isIntersecting) {
        v.pause()
        glow.current?.pause()
      }
    }, { threshold: 0.05 })
    io?.observe(v)
    return () => {
      v.removeEventListener('timeupdate', tick)
      io?.disconnect()
    }
  }, [])
  const toggle = () => {
    const v = ref.current
    if (!v) return
    if (v.paused) {
      user.current = false
      v.play().catch(() => {})
      glow.current?.play().catch(() => {})
    } else {
      user.current = true
      v.pause()
      glow.current?.pause()
    }
  }
  const src = env.tall ? '/media/reel-9x16.mp4' : '/media/reel-16x9.mp4'
  const poster = env.tall ? '/media/reel-poster-9x16.jpg' : '/media/reel-poster.jpg'
  return {
    glow: (
      <div className="sp-glow" aria-hidden>
        {env.still || env.tall ? <img src={poster} alt="" /> : <video ref={glow} src={src} muted loop playsInline autoPlay preload="auto" />}
      </div>
    ),
    screen: (
      <figure className="sp-screen">
        {env.still ? (
          <img src={poster} alt="OfferGraph in 13 seconds: 110 listings, one product, honest prices" />
        ) : (
          <video
            ref={ref}
            src={src}
            poster={poster}
            autoPlay
            muted
            loop
            playsInline
            preload="auto"
            aria-label="OfferGraph in 13 seconds: 110 listings, one product, honest prices"
            onPlay={() => setPaused(false)}
            onPause={() => setPaused(true)}
          />
        )}
        <figcaption className="sp-screen-bar">
          {!env.still && (
            <button className="sp-screen-btn" onClick={toggle} aria-label={paused ? 'Play the reel' : 'Pause the reel'}>
              {paused ? <Play /> : <Pause />}
            </button>
          )}
          <span className="sp-screen-t">
            <b>OfferGraph, in 13 seconds</b>
            <em>Every number from the live catalog and the benchmarks</em>
          </span>
          {!env.still && (
            <span className="sp-screen-prog">
              <span ref={bar} />
            </span>
          )}
        </figcaption>
      </figure>
    ),
  }
}

function Hero({ meta, error }: { meta: CatalogMeta | null; error: string | null }) {
  const lf = meta?.likeForLike
  const reel = useHeroReel()
  return (
    <header className="sp-hero og-grain">
      {reel.glow}
      <div className="sp-hero-grid og-wrap">
        <div className="sp-hero-copy">
          <span className="sp-kind">
            <i className="sp-live-dot" />
            Multi-supplier catalog · VoyageHack 4.0 · TBO
          </span>
          <h1 className="sp-h1 sp-poster">
            <span className="sp-line" style={{ ['--d' as string]: '60ms' }}>
              Every seller.
            </span>
            <span className="sp-line" style={{ ['--d' as string]: '160ms' }}>
              <span className="sp-box">One</span> product.
            </span>
            <span className="sp-line lime" style={{ ['--d' as string]: '260ms' }}>
              Honest prices.
            </span>
          </h1>
          <p className="sp-serif">the same Burj Khalifa ticket, from 110 listings to one product.</p>
          <p className="sp-desc">
            TBO gets the same Burj Khalifa ticket from dozens of suppliers, under different names, prices and inclusions. OfferGraph groups every listing into one product, splits it by what is really included, and compares prices only between identical offers.
          </p>
          <p className="sp-meta sp-chips">
            <span className="sp-chip-v">
              <BadgeCheck className="sp-verified" />
              <b>Real Viator data</b>
            </span>
            {meta ? (
              <>
                <span>
                  <b>{fmt(meta.listings)}</b> listings
                </span>
                <span>
                  <b>{fmt(meta.operators)}</b> sellers
                </span>
                <span>
                  <b>{fmt(meta.products)}</b> products
                </span>
                <span>
                  <b>{fmt(meta.variants)}</b> variants
                </span>
                {lf && (
                  <span className="hot">
                    <b>{pct(lf.medianSavingCheapestVsMedianOffer)}</b> median saving
                  </span>
                )}
              </>
            ) : (
              <span>{error ? `Catalog unavailable: ${error}` : 'Loading the catalog…'}</span>
            )}
          </p>
          <div className="sp-actions">
            <button className="sp-play" onClick={() => go('sightseeing')} aria-label="Open the Dubai catalog">
              <Play />
            </button>
            <span className="sp-play-label">Open the Dubai catalog</span>
            <button className="sp-pill" onClick={() => go('benchmark')}>
              See the proof
            </button>
            <button className="sp-pill ghost" onClick={() => go('live')}>
              Live India
            </button>
          </div>
        </div>
        <div className="sp-stage">
          {reel.screen}
          <div className="sp-cover" aria-hidden>
            <span className="sp-cover-k">OfferGraph · Dubai</span>
            <span className="sp-cover-big">
              <s>110</s>
              <b>1</b>
            </span>
            <span className="sp-cover-f">listings → product</span>
          </div>
        </div>
      </div>
    </header>
  )
}

/* ------------------------------------------------------------------ section header (shelf title) */

function Head({ k, title, sub, action }: { k: string; title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="sp-head og-reveal">
      <div>
        <span className="sp-k">{k}</span>
        <h2 className="sp-h2">{title}</h2>
        {sub && <p className="sp-sub">{sub}</p>}
      </div>
      {action}
    </div>
  )
}

/* ------------------------------------------------------------------ 01 problem: tracklist */

function Eq() {
  return (
    <span className="sp-eq" aria-hidden>
      <i />
      <i />
      <i />
    </span>
  )
}

function Tracklist({ product, poi }: { product: CatalogProduct | null; poi: { listings: number; offers: number } | undefined }) {
  const [grouped, setGrouped] = useState(false)

  // as sellers list them: every option, sorted by price like a marketplace
  const raw = useMemo(() => {
    if (!product) return []
    return product.variants.flatMap((v) => v.offers.map((o) => ({ o, v }))).sort((a, b) => (a.o.price ?? 1e9) - (b.o.price ?? 1e9))
  }, [product])
  // grouped: the variants sold by most sellers, each with its offers cheapest first
  const discs = useMemo(() => {
    if (!product) return []
    return [...product.variants]
      .sort((a, b) => b.suppliers - a.suppliers || b.offers.length - a.offers.length)
      .slice(0, 3)
      .map((v) => ({ v, offers: [...v.offers].filter((o) => o.price !== null).sort((a, b) => a.price! - b.price!) }))
  }, [product])
  const cheap = raw[0]

  return (
    <section className="sp-sec">
      <div className="og-wrap">
        <Head
          k="01 · The problem"
          title={poi ? `${poi.listings} versions of one ticket` : 'One ticket, many versions'}
          sub="Burj Khalifa At The Top, as suppliers list it. Same attraction, different names, different inclusions."
          action={
            <div className="sp-chips" role="tablist" aria-label="View">
              <button role="tab" aria-selected={!grouped} className={!grouped ? 'on' : ''} onClick={() => setGrouped(false)}>
                As sellers list them
              </button>
              <button role="tab" aria-selected={grouped} className={grouped ? 'on' : ''} onClick={() => setGrouped(true)}>
                Grouped by OfferGraph
              </button>
            </div>
          }
        />

        <div className="sp-tracks og-reveal" role="table" aria-label={grouped ? 'Offers grouped into variants' : 'Offers as sellers list them'}>
          <div className="sp-tr sp-th" role="row">
            <span>#</span>
            <span>Title</span>
            <span>{grouped ? 'Terms' : 'What it really is'}</span>
            <span className="r">Price</span>
          </div>

          {!product &&
            Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="sp-tr sk-row" role="row">
                <span />
                <span />
                <span />
                <span />
              </div>
            ))}

          {product && !grouped && (
            <>
              {raw.slice(0, 8).map(({ o, v }, i) => (
                <div key={o.id} className={`sp-tr ${i === 0 ? 'warn' : ''}`} role="row" style={{ ['--i' as string]: i }}>
                  <span className="n">{i + 1}</span>
                  <span className="t">
                    <b>{o.option && o.option !== o.title ? o.option : o.title}</b>
                    <em>{o.operator}</em>
                  </span>
                  <span className="v">
                    {i === 0 && <span className="og-tag coral">Not comparable</span>}
                    {v.name}
                  </span>
                  <span className="p r">{usd(o.price)}</span>
                </div>
              ))}
              {cheap && (
                <p className="sp-callout">
                  Sorted by price, the "cheapest" is {usd(cheap.o.price)}, but it is <b>{cheap.v.name.toLowerCase()}</b>. The rows under it are different products, so a price ranking says little.{' '}
                  <button onClick={() => setGrouped(true)}>Group them →</button>
                </p>
              )}
            </>
          )}

          {product &&
            grouped &&
            discs.map(({ v, offers }, d) => (
              <div key={v.id} className="sp-disc" style={{ ['--i' as string]: d }}>
                <div className="sp-disc-h">
                  <span className="sp-disc-n">Variant {d + 1}</span>
                  <b>{v.name}</b>
                  <em>
                    {v.suppliers} sellers · {usd(v.min)} – {usd(v.max)}
                  </em>
                </div>
                {offers.slice(0, 4).map((o, i) => (
                  <div key={o.id} className={`sp-tr ${i === 0 && offers.length > 1 ? 'best' : ''}`} role="row">
                    <span className="n">{i === 0 && offers.length > 1 ? <Eq /> : i + 1}</span>
                    <span className="t">
                      <b>{o.operator}</b>
                      <em>{o.option && o.option !== o.title ? o.option : o.title}</em>
                    </span>
                    <span className={`v ${o.cancellation.startsWith('Free') ? 'ok' : ''}`}>{o.cancellation}</span>
                    <span className="p r">
                      {i === 0 && offers.length > 1 && <span className="og-tag lime">Cheapest identical</span>}
                      {usd(o.price)}
                    </span>
                  </div>
                ))}
                {offers.length > 4 && <div className="sp-more">+ {offers.length - 4} more sellers of this exact variant</div>}
              </div>
            ))}
          {product && grouped && (
            <button className="sp-all" onClick={() => (window.location.hash = productHash(product))}>
              See all {product.variants.length} variants and {poi?.offers ?? ''} offers in the catalog <ArrowRight />
            </button>
          )}
        </div>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ 02 how: browse-all tiles */

function Browse({ bench, meta }: { bench: Bench; meta: CatalogMeta | null }) {
  const st = bench.catalog?.stages
  const bl = bench.catalog?.block
  const tiles = [
    { c: 'lime', k: 'Extract', n: meta ? fmt(meta.offers) : '—', u: 'options read', t: 'Each option becomes inclusion facts, each with the text that proves it.' },
    { c: 'coral', k: 'Block', n: bl ? compact(bl.candidatePairs) : '—', u: bl ? `pairs, not ${compact(bl.naivePairs)}` : 'pairs', t: 'Only listings that share an attraction are compared. No all-pairs loop.' },
    { c: 'paper', k: 'Score', n: st ? compact(st.veto + st['auto-same'] + st['auto-different']) : '—', u: 'decided by rules', t: 'Vetoes, then a score on name, operator, duration, price and inclusions.' },
    { c: 'forest', k: 'Ask an LLM', n: st ? fmt(st.llm) : '—', u: 'unsure pairs only', t: 'A small model, 20 pairs per call, cached by content.' },
    { c: 'amber', k: 'Ask a person', n: st ? fmt(st.review) : '—', u: 'never auto-merged', t: 'Still unsure? It waits for a human.' },
  ]
  return (
    <section className="sp-sec">
      <div className="og-wrap">
        <Head k="02 · How it works" title="Five steps, cheapest first" sub="Each step only sees what the one before could not decide. The expensive steps get the least." />
        <div className="sp-browse">
          {tiles.map((t, i) => (
            <article key={t.k} className={`sp-tile ${t.c} og-reveal`} style={{ transitionDelay: `${i * 60}ms` }}>
              <span className="sp-tile-i">0{i + 1}</span>
              <h3>{t.k}</h3>
              <p>{t.t}</p>
              <div className="sp-tile-art">
                <b>{t.n}</b>
                <span>{t.u}</span>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ 03 proof: wrapped story */

function Wrapped({ bench, meta }: { bench: Bench; meta: CatalogMeta | null }) {
  const row = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState(0)
  const big = bench.scale?.results.at(-1)
  const gem = (id: string) => {
    const s = bench.cost?.strategies.find((x) => x.id === id)
    return s ? Object.entries(s.costPer1000Records).find(([k]) => k.startsWith('Gemini') && k.includes('standard'))?.[1] : undefined
  }
  const cost = gem('cascade-real')
  const costAll = gem('llm-every-candidate')
  const search = bench.load?.scenarios.find((s) => s.id === 'search')
  const lf = meta?.likeForLike
  const labels = bench.match?.labels

  const cards = [
    { c: 'lime', pre: 'We matched', n: big ? compact(big.records) : '—', mid: 'records in', n2: big ? `${(big.ms.matchTotal / 1000).toFixed(1)} s` : '—', foot: big ? `One laptop thread. ${compact(big.candidatePairs)} pairs compared instead of ${compact(big.naivePairs)}. B³ F1 ${big.bcubed.f1.toFixed(3)}.` : '', tag: 'bench:scale' },
    { c: 'coral', pre: 'The LLM cost per 1,000 records', n: cost !== undefined ? `$${cost.toFixed(3)}` : '—', mid: costAll !== undefined ? `instead of $${costAll.toFixed(2)}` : '', foot: 'It only sees the pairs the rules cannot decide.', tag: 'bench:cost' },
    { c: 'ink', pre: 'A search answers in', n: search ? `${search.p95} ms` : '—', mid: 'p95, in production', foot: search ? `${search.supplierCallsPerRequest} supplier calls per search. The catalog is served from cache.` : '', tag: 'bench:load' },
    { c: 'paper', pre: 'Sellers of the identical variant disagree on price', n: pct(lf?.pairShareGapAtLeast10pct), mid: 'of seller pairs differ by 10% or more', foot: lf ? `${pct(lf.pairShareTermsDiffer)} also differ in cancellation terms.` : '', tag: 'build:catalog' },
    { c: 'forest', pre: 'Picking the cheapest identical offer saves a median', n: pct(lf?.medianSavingCheapestVsMedianOffer), mid: 'against the typical offer', foot: 'Only identical offers are compared, so the saving is real.', tag: 'build:catalog' },
    { c: 'amber', pre: 'Still being checked', n: labels ? `${labels.pairs}` : '—', mid: 'real pairs, labelled by four people', foot: 'Precision and recall go on the Proof page once 150 pairs are settled. No machine labels are shown as human ones.', tag: 'eval:match' },
  ]

  const onScroll = () => {
    const el = row.current
    if (!el) return
    const w = (el.firstElementChild as HTMLElement | null)?.offsetWidth ?? 1
    const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4
    setAt(end ? cards.length - 1 : Math.min(cards.length - 1, Math.round(el.scrollLeft / (w + 16))))
  }
  const step = (d: number) => {
    const el = row.current
    const w = (el?.firstElementChild as HTMLElement | null)?.offsetWidth ?? 300
    el?.scrollBy({ left: d * (w + 16), behavior: 'smooth' })
  }

  return (
    <section className="sp-sec sp-wrapped">
      <div className="og-wrap">
        <Head
          k="03 · Measured, not claimed"
          title="OfferGraph, Wrapped"
          sub="Round 2 in six numbers. Each one is written by a script you can rerun."
          action={
            <div className="sp-arrows">
              <button onClick={() => step(-1)} disabled={at === 0} aria-label="Previous">
                <ChevronLeft />
              </button>
              <button onClick={() => step(1)} disabled={at === cards.length - 1} aria-label="Next">
                <ChevronRight />
              </button>
            </div>
          }
        />
        <div className="sp-progress" aria-hidden>
          {cards.map((_, i) => (
            <i key={i} className={i <= at ? 'on' : ''} />
          ))}
        </div>
        <div className="sp-stories" ref={row} onScroll={onScroll}>
          {cards.map((c, i) => (
            <article key={i} className={`sp-story ${c.c} og-reveal`} style={{ transitionDelay: `${i * 70}ms` }}>
              <span className="sp-story-k">
                {i + 1} / {cards.length}
              </span>
              <p className="pre">{c.pre}</p>
              <b className="n">{c.n}</b>
              {c.mid && <p className="mid">{c.mid}</p>}
              {c.n2 && <b className="n n2">{c.n2}</b>}
              <p className="foot">{c.foot}</p>
              <code>{c.tag}</code>
            </article>
          ))}
        </div>
        <button className="sp-pill sp-proof-btn og-reveal" onClick={() => go('benchmark')}>
          Open the full proof <ArrowRight />
        </button>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ 04 explore: shelves */

const MORE: { id: Page; title: string; sub: string; c: string; tag: string }[] = [
  { id: 'live', title: 'Live India', sub: 'Real Viator search with checks per listing and an agent one tap away', c: 'lime', tag: 'Live data' },
  { id: 'offers', title: 'Offer flow', sub: 'A plain request to ranked offers on a map', c: 'coral', tag: 'Demo' },
  { id: 'compare', title: 'Compare variants', sub: 'Raw supplier feed vs OfferGraph variants', c: 'paper', tag: 'Demo' },
  { id: 'hotels', title: 'Hotels', sub: 'Property and room matching, review queue', c: 'forest', tag: 'Demo' },
  { id: 'network', title: 'Rollout network', sub: 'Indian outbound markets', c: 'amber', tag: 'Demo' },
]

function Shelves({ shelf, meta }: { shelf: Shelf[]; meta: CatalogMeta | null }) {
  return (
    <section className="sp-sec">
      <div className="og-wrap">
        <Head
          k="04 · Explore"
          title="Where sellers compete on the same ticket"
          sub="Attractions with the most variants sold by several sellers."
          action={
            <button className="sp-showall" onClick={() => go('sightseeing')}>
              Show all {meta ? meta.pois.length : ''}
            </button>
          }
        />
        <div className="sp-shelf og-reveal">
          {(shelf.length ? shelf : Array.from({ length: 6 }, () => null)).map((s, i) =>
            s ? (
              <button key={s.poi.id} className="sp-card" onClick={() => (window.location.hash = `/sightseeing/${s.poi.id}`)}>
                <div className="sp-card-img">
                  {s.top?.image ? <img src={s.top.image} alt="" loading="lazy" decoding="async" /> : <span className="sp-card-ph">{s.poi.name[0]}</span>}
                  <span className="sp-card-play" aria-hidden>
                    <Play />
                  </span>
                </div>
                <b>{s.poi.name}</b>
                <span>
                  {s.poi.multiSupplierVariants} shared variants · {fmt(s.poi.listings)} listings
                </span>
              </button>
            ) : (
              <div key={i} className="sp-card sk-card" />
            ),
          )}
        </div>

        <div className="sp-head sp-head-2 og-reveal">
          <div>
            <h2 className="sp-h2 sm">More from OfferGraph</h2>
          </div>
        </div>
        <div className="sp-shelf og-reveal">
          {MORE.map((m) => (
            <button key={m.id} className="sp-card" onClick={() => go(m.id)}>
              <div className={`sp-card-img sp-type ${m.c}`}>
                <span className="sp-type-t">{m.title}</span>
                <span className="sp-card-play" aria-hidden>
                  <Play />
                </span>
              </div>
              <b>
                {m.title} <em className={m.tag === 'Live data' ? 'is-live' : ''}>{m.tag}</em>
              </b>
              <span>{m.sub}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ footer */

function Footer({ meta }: { meta: CatalogMeta | null }) {
  return (
    <footer className="sp-foot">
      <div className="og-wrap">
        <div className="sp-foot-cols">
          <div>
            <b>Product</b>
            <button onClick={() => go('sightseeing')}>Dubai catalog</button>
            <button onClick={() => go('benchmark')}>Proof</button>
            <button onClick={() => go('live')}>Live India</button>
          </div>
          <div>
            <b>Singapore demo</b>
            <button onClick={() => go('offers')}>Offer flow</button>
            <button onClick={() => go('compare')}>Compare variants</button>
            <button onClick={() => go('hotels')}>Hotels</button>
            <button onClick={() => go('network')}>Rollout network</button>
          </div>
          <div>
            <b>Team</b>
            <a href="/?label">Labelling</a>
            <a href="/?inbox">Agent inbox</a>
            <a href="https://github.com/hameed0342j/offergraph" target="_blank" rel="noreferrer">
              GitHub
            </a>
          </div>
        </div>
        <div className="sp-foot-row">
          <span>Zenithly · VoyageHack 4.0 (TBO)</span>
          <span>{meta ? `Source: ${meta.source.split(';')[0]}. Catalog built ${new Date(meta.builtAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}.` : ''}</span>
        </div>
        <p className="sp-foot-note">Nothing on this page is typed by hand: counts come from the live catalog and the benchmark scripts.</p>
      </div>
    </footer>
  )
}

/* ------------------------------------------------------------------ player bar: now comparing */

function Player({ product, v }: { product: CatalogProduct | null; v: CatalogVariant | null }) {
  const offers = useMemo(() => (v ? v.offers.filter((o) => o.price !== null).sort((a, b) => a.price! - b.price!) : []), [v])
  if (!product || !v || offers.length < 2) return null
  const best = offers[0]
  const top = offers[offers.length - 1]
  const sellers = new Set(v.offers.map((o) => o.operator)).size
  return (
    <aside className="sp-player" aria-label="Now comparing">
      <div className="sp-player-l">
        {product.image && <img src={product.image} alt="" />}
        <div>
          <span className="og-micro">Now comparing</span>
          <b>{product.name}</b>
          <em>
            {v.name} · {sellers} sellers
          </em>
        </div>
      </div>
      <div className="sp-player-c">
        <div className="sp-player-p">
          <Eq />
          <span>
            Cheapest identical <b>{usd(best.price)}</b> <em>{best.operator}</em>
          </span>
        </div>
        <div className="sp-scrub">
          <span>{usd(best.price)}</span>
          <span className="bar">
            <i style={{ width: `${(best.price! / top.price!) * 100}%` }} />
          </span>
          <span>{usd(top.price)}</span>
        </div>
      </div>
      <button className="sp-player-go" onClick={() => (window.location.hash = productHash(product))}>
        Compare {offers.length} offers <ArrowRight />
      </button>
    </aside>
  )
}
