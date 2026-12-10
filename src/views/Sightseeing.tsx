// Dubai sightseeing: every seller's listing of an attraction grouped into one canonical product, split
// into variants by what is actually included, and priced like-for-like. The "cheapest" badge only ever
// compares offers with an identical fingerprint; everything else is shown as a different variant.
import { createPortal } from 'react-dom'
import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, BadgeCheck, Check, ChevronDown, CircleHelp, GitMerge, Layers, Play, RefreshCw, Search, Star, X } from 'lucide-react'
import type { CatalogProduct, CatalogSummary, CatalogVariant } from '../engine/match/catalog'
import { LEVEL_NAME } from '../engine/match/cascade'
import { checkLive, compatible, fetchMeta, fetchPoi, fetchProduct, type CatalogMeta, type LiveCheck } from '../lib/sightseeing'
import { d } from '../ui/kit'
import './sightseeing.css'

type Offer = CatalogVariant['offers'][number]

const usd = (n: number | null | undefined) => (n === null || n === undefined ? '—' : `$${n >= 100 ? Math.round(n).toLocaleString('en-US') : n.toFixed(2).replace(/\.00$/, '')}`)
const pct = (x: number | null | undefined) => (x === null || x === undefined ? '—' : `${Math.round(x * 100)}%`)
const time = (ms: number) => new Date(ms).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
const dateOf = (ms: number) => new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })

function readHash(): { poi: string; product: string | null } {
  const parts = window.location.hash.replace(/^#\/?/, '').split('/')
  return { poi: parts[1] || 'burj-khalifa', product: parts[2] ? decodeURIComponent(parts[2]) : null }
}
const goTo = (poi: string, product?: string) => {
  window.location.hash = `/sightseeing/${poi}${product ? `/${encodeURIComponent(product)}` : ''}`
}

function useHash() {
  const [h, setH] = useState(readHash)
  useEffect(() => {
    const on = () => setH(readHash())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return h
}

function useLoad<T>(fn: (() => Promise<T>) | null, key: string): { data: T | null; error: string | null } {
  const [s, setS] = useState<{ key: string; data: T | null; error: string | null }>({ key: '', data: null, error: null })
  useEffect(() => {
    if (!fn) return
    let live = true
    fn().then(
      (data) => live && setS({ key, data, error: null }),
      (e: Error) => live && setS({ key, data: null, error: e.message }),
    )
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return s.key === key ? s : { data: null, error: null }
}

export function SightseeingView() {
  const { poi, product } = useHash()
  const meta = useLoad(fetchMeta, 'meta')
  const list = useLoad(() => fetchPoi(poi), `poi:${poi}`)
  useEffect(() => {
    document.querySelector('.ss')?.scrollTo({ top: 0 })
  }, [poi, product])

  if (meta.data && meta.data.built === false) return <div className="ss"><p className="ss-empty">The catalog has not been built yet.</p></div>
  return (
    <div className={`ss ${product ? 'has-product' : ''}`}>
      <Side meta={meta.data} poi={poi} />
      <main className="ss-main">
        {meta.error && <p className="ss-banner">Catalog unavailable: {meta.error}</p>}
        {product ? <Detail id={product} poi={poi} /> : <Listing poi={poi} products={list.data?.products ?? null} related={list.data?.related ?? []} error={list.error} meta={meta.data} />}
      </main>
    </div>
  )
}

function Side({ meta, poi }: { meta: CatalogMeta | null; poi: string }) {
  const lf = meta?.likeForLike
  const [q, setQ] = useState('')
  const pois = (meta?.pois ?? []).filter((p) => p.listings >= 5 && p.name.toLowerCase().includes(q.trim().toLowerCase()))
  const groups = [
    { k: 'attraction', label: 'Attractions' },
    { k: 'experience', label: 'Tours and experiences' },
  ] as const
  return (
    <aside className="ss-side a-blur" style={d(150)}>
      <span className="og-micro ss-kicker">
        <GitMerge /> Dubai · like-for-like
      </span>
      <h1 className="og-display ss-title">
        Every seller,
        <br />
        one product,
        <br />
        <span>honest prices</span>
      </h1>
      {meta && (
        <p className="ss-sub">
          {meta.listings.toLocaleString('en-US')} Viator listings from {meta.operators} sellers became {meta.products.toLocaleString('en-US')} products and {meta.variants.toLocaleString('en-US')} variants. Prices are only compared inside a variant.
        </p>
      )}
      {lf && (
        <div className="ss-stats">
          <div>
            <b className="og-num">{pct(lf.pairShareGapAtLeast10pct)}</b>
            <span>of seller pairs selling the identical variant differ by 10% or more</span>
          </div>
          <div>
            <b className="og-num">{pct(lf.medianSavingCheapestVsMedianOffer)}</b>
            <span>median saving: cheapest identical offer vs the typical one</span>
          </div>
          <div>
            <b className="og-num">{pct(lf.pairShareTermsDiffer)}</b>
            <span>of those pairs have different cancellation terms</span>
          </div>
        </div>
      )}
      <div className="ss-index">
        <label className="ss-find">
          <Search />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find an attraction" aria-label="Find an attraction" />
        </label>
        {groups.map((g) => {
          const list = pois.filter((p) => p.kind === g.k)
          if (!list.length) return null
          return (
            <nav key={g.k} className="ss-pois" aria-label={g.label}>
              <span className="og-micro">{g.label}</span>
              {list.map((p) => (
                <button key={p.id} className={`ss-poi ${p.id === poi ? 'on' : ''}`} onClick={() => goTo(p.id)} aria-current={p.id === poi ? 'page' : undefined}>
                  <span>{p.name}</span>
                  <em>{p.listings.toLocaleString('en-US')}</em>
                </button>
              ))}
            </nav>
          )
        })}
        {!pois.length && <p className="ss-note">No attraction matches "{q}".</p>}
      </div>
      {meta && (
        <p className="ss-note">
          Catalog built {dateOf(Date.parse(meta.builtAt))} · prices in USD at ECB rates of {meta.fx.date} · live prices on request
        </p>
      )}
    </aside>
  )
}

function Listing({ poi, products, related, error, meta }: { poi: string; products: CatalogSummary[] | null; related: CatalogSummary[]; error: string | null; meta: CatalogMeta | null }) {
  const stat = meta?.pois.find((p) => p.id === poi)
  if (error) return <p className="ss-banner">Could not load {poi}: {error}</p>
  if (!products)
    return (
      <ul className="ss-grid">
        {Array.from({ length: 6 }, (_, i) => (
          <li key={i} className="ss-card skeleton" />
        ))}
      </ul>
    )
  return (
    <>
      {stat && (
        <header className="ss-lhead a-blur" style={d(100)}>
          {products[0]?.image && <img className="ss-banner-img" src={products[0].image} alt="" aria-hidden />}
          <span className="ss-verified">
            <BadgeCheck /> {stat.kind === 'attraction' ? 'Attraction' : 'Tours and experiences'} · Dubai · {stat.listings.toLocaleString('en-US')} listings merged
          </span>
          <h2 className="og-display">{stat.name}</h2>
          <dl className="ss-funnel">
            <div>
              <dt className="og-num">{stat.listings.toLocaleString('en-US')}</dt>
              <dd>seller listings</dd>
            </div>
            <ArrowRight className="ss-arrow" aria-hidden />
            <div>
              <dt className="og-num">{stat.products.toLocaleString('en-US')}</dt>
              <dd>{stat.products === 1 ? 'product' : 'products'}</dd>
            </div>
            <ArrowRight className="ss-arrow" aria-hidden />
            <div>
              <dt className="og-num">{stat.variants.toLocaleString('en-US')}</dt>
              <dd>variants</dd>
            </div>
            <div className="lime">
              <dt className="og-num">{stat.multiSupplierVariants}</dt>
              <dd>sold by several sellers</dd>
            </div>
          </dl>
          {products[0] && (
            <div className="ss-actions">
              <button className="m-play" onClick={() => goTo(products[0].primary, products[0].id)} aria-label={`Compare offers for ${products[0].name}`}>
                <Play />
              </button>
              <span>
                <b>Compare the top product</b>
                <em>{products[0].name}</em>
              </span>
            </div>
          )}
        </header>
      )}
      {stat && <h3 className="ss-shelf-h">Products</h3>}
      <ul className="ss-grid">
        {products.slice(0, 60).map((p, i) => (
          <ProductCard key={p.id} p={p} i={i} />
        ))}
      </ul>
      {related.length > 0 && (
        <>
          <h2 className="ss-section og-section-head"><span className="og-index">+</span>Tours and combos that include {stat?.name ?? 'it'}</h2>
          <ul className="ss-grid">
            {related.slice(0, 24).map((p, i) => (
              <ProductCard key={p.id} p={p} i={i} />
            ))}
          </ul>
        </>
      )}
    </>
  )
}

function ProductCard({ p, i }: { p: CatalogSummary; i: number }) {
  const open = () => goTo(p.primary, p.id)
  return (
    <li className="ss-card a-blur" style={d(Math.min(i, 8) * 40, { ['--b' as string]: '0.5rem' })}>
      <button className="ss-card-hit" onClick={open} aria-label={`Open ${p.name}`}>
        <div className="ss-card-img">
          {p.image && <img src={p.image} alt="" loading="lazy" decoding="async" />}
          {p.listings > 1 && (
            <span className="ss-card-tag">
              <Layers /> {p.listings} listings merged
            </span>
          )}
          {p.maxSpread !== null && p.maxSpread >= 0.1 && <span className="og-tag coral ss-card-spread">Same variant · up to {Math.round(p.maxSpread * 100)}% apart</span>}
        </div>
        <div className="ss-card-body">
          <h3>{p.name}</h3>
          <div className="ss-card-meta">
            {p.rating !== null && (
              <span>
                <Star className="star" />
                {p.rating.toFixed(1)} <em>({p.reviews.toLocaleString('en-US')})</em>
              </span>
            )}
            <span>
              {p.suppliers.length} {p.suppliers.length === 1 ? 'seller' : 'sellers'}
            </span>
            <span>
              {p.variantCount} {p.variantCount === 1 ? 'variant' : 'variants'}
            </span>
          </div>
          <div className="ss-pills">
            {[...new Set(p.variantNames)].slice(0, 3).map((n) => (
              <span key={n}>{n}</span>
            ))}
          </div>
          <div className="ss-card-foot">
            <span className="ss-from">
              from <b>{usd(p.fromPrice)}</b>
            </span>
            <span className="ss-card-go">
              Compare <ArrowRight />
            </span>
          </div>
        </div>
      </button>
    </li>
  )
}

/* ---------------- product detail ---------------- */

const TRANSFER_FILTERS = [
  { id: 'any', label: 'Any transfer' },
  { id: 'none', label: 'No transfer' },
  { id: 'round-trip', label: 'Return transfer' },
  { id: 'one-way', label: 'One-way' },
] as const

function axis(v: CatalogVariant, a: string) {
  return v.axes.find((x) => x.axis === a)?.value ?? null
}

function Detail({ id, poi }: { id: string; poi: string }) {
  const { data: p, error } = useLoad(() => fetchProduct(id), `product:${id}`)
  const [mode, setMode] = useState<'matched' | 'listed'>('matched')
  const [level, setLevel] = useState<string>('all')
  const [transfer, setTransfer] = useState<string>('any')
  const [why, setWhy] = useState(false)

  const levels = useMemo(() => {
    if (!p) return []
    const m = new Map<string, number>()
    for (const v of p.variants) {
      const l = axis(v, 'level') ?? '?'
      m.set(l, (m.get(l) ?? 0) + v.offers.length)
    }
    return [...m].sort((a, b) => b[1] - a[1])
  }, [p])

  const variants = useMemo(() => {
    if (!p) return []
    return p.variants
      .filter((v) => level === 'all' || (axis(v, 'level') ?? '?') === level)
      .filter((v) => transfer === 'any' || axis(v, 'transfer') === transfer)
      .sort((a, b) => b.suppliers - a.suppliers || b.offers.length - a.offers.length || (a.min ?? 1e9) - (b.min ?? 1e9))
  }, [p, level, transfer])

  if (error) return <p className="ss-banner">Could not load this product: {error}</p>
  if (!p) return <div className="ss-detail skeleton" />
  const offers = p.variants.reduce((s, v) => s + v.offers.length, 0)
  const shared = p.variants.filter((v) => v.suppliers > 1)
  const widest = shared.reduce<CatalogVariant | null>((m, v) => (v.min && v.max && (!m || v.max / v.min > m.max! / m.min!) ? v : m), null)
  return (
    <article className="ss-detail a-blur" style={d(60)}>
      <button className="ss-back" onClick={() => goTo(poi)}>
        <ArrowLeft /> {p.primaryName}
      </button>
      <header className="ss-head">
        {p.image && <img src={p.image} alt="" className="ss-head-img" />}
        <div>
          <span className="og-micro">{p.primaryName} · {p.kind}</span>
          <h2 className="og-h1">{p.name}</h2>
          <div className="ss-card-meta">
            {p.rating !== null && (
              <span>
                <Star className="star" />
                {p.rating.toFixed(1)} <em>({p.reviews.toLocaleString('en-US')})</em>
              </span>
            )}
            <span>{p.listings} listings</span>
            <span>{p.suppliers.length} sellers</span>
            <span>
              {p.variants.length} variants · {offers} offers
            </span>
            {p.duration && <span>{p.duration}</span>}
          </div>
          <button className="ss-why-btn" onClick={() => setWhy(true)}>
            <CircleHelp /> Why are these one product?
          </button>
        </div>
        <dl className="ss-sum og-paper">
          <div>
            <dt className="og-num">{shared.length}</dt>
            <dd>variants sold by several sellers: these are the honest comparisons</dd>
          </div>
          {widest && (
            <div>
              <dt className="og-num coral">
                {usd(widest.min)}–{usd(widest.max)}
              </dt>
              <dd>
                one identical variant ({widest.name}), {widest.suppliers} sellers
              </dd>
            </div>
          )}
        </dl>
      </header>

      <div className="ss-modes" role="tablist" aria-label="View">
        <button role="tab" aria-selected={mode === 'matched'} className={mode === 'matched' ? 'on' : ''} onClick={() => setMode('matched')}>
          Matched variants
        </button>
        <button role="tab" aria-selected={mode === 'listed'} className={mode === 'listed' ? 'on' : ''} onClick={() => setMode('listed')}>
          As sellers list them
        </button>
      </div>

      {mode === 'listed' ? (
        <Listed p={p} />
      ) : (
        <>
          {levels.length > 1 && (
            <div className="ss-filters">
              <button className={level === 'all' ? 'on' : ''} onClick={() => setLevel('all')}>
                All
              </button>
              {levels.map(([l, n]) => (
                <button key={l} className={level === l ? 'on' : ''} onClick={() => setLevel(l)}>
                  {l === '?' ? 'Level not stated' : LEVEL_NAME[l] ?? l} <em>{n}</em>
                </button>
              ))}
            </div>
          )}
          <div className="ss-filters">
            {TRANSFER_FILTERS.map((t) => (
              <button key={t.id} className={transfer === t.id ? 'on' : ''} onClick={() => setTransfer(t.id)}>
                {t.label}
              </button>
            ))}
          </div>
          <ol className="ss-variants">
            {variants.slice(0, 80).map((v, i) => (
              <VariantRow key={v.id} v={v} product={p} open={i === 0} />
            ))}
            {!variants.length && <li className="ss-empty">No variant matches these filters.</li>}
          </ol>
        </>
      )}
      {why && <WhyDrawer p={p} onClose={() => setWhy(false)} />}
    </article>
  )
}

/** "Before": a flat price list as a traveller would see it on a marketplace. The cheapest row is not
 * comparable with the others; the tag says which variant each row really is. */
function Listed({ p }: { p: CatalogProduct }) {
  const rows = p.variants.flatMap((v) => v.offers.map((o) => ({ o, v }))).sort((a, b) => (a.o.price ?? 1e9) - (b.o.price ?? 1e9))
  const cheapest = rows[0]
  return (
    <div className="ss-listed">
      {cheapest && (
        <p className="ss-banner warn">
          Sorted by price, the “cheapest” is {usd(cheapest.o.price)} — but it is <b>{cheapest.v.name.toLowerCase()}</b>. Rows below it are different products at different prices, so the ranking says little.
        </p>
      )}
      <ol>
        {rows.slice(0, 60).map(({ o, v }) => (
          <li key={o.id}>
            <span className="ss-price">{usd(o.price)}</span>
            <span className="ss-listed-title">
              {o.title}
              {o.option && o.option !== o.title && <em> · {o.option}</em>}
            </span>
            <span className="ss-listed-variant">{v.name}</span>
            <span className="ss-op">{o.operator}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}

function VariantRow({ v, product, open: initial }: { v: CatalogVariant; product: CatalogProduct; open: boolean }) {
  const [open, setOpen] = useState(initial)
  const [live, setLive] = useState<LiveCheck | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const similar = product.variants.filter((x) => compatible(v.fingerprint, x.fingerprint)).slice(0, 3)

  const priced = v.offers
    .map((o) => ({ o, price: live?.offers[o.id]?.price ?? o.price, lv: live?.offers[o.id] ?? null }))
    .sort((a, b) => (a.price ?? 1e9) - (b.price ?? 1e9))
  const sellers = new Set(v.offers.map((o) => o.operator)).size
  const flexible = priced.find((x) => x.o.cancellation.startsWith('Free'))
  const flexId = flexible && flexible !== priced[0] && sellers > 1 ? flexible.o.id : null
  const lowest = priced[0]?.price ?? null
  const highest = priced.reduce<number | null>((m, x) => (x.price !== null && (m === null || x.price > m) ? x.price : m), null)

  const recheck = async () => {
    setBusy(true)
    setErr(null)
    try {
      setLive(await checkLive(product.id, v.id))
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className={`ss-variant ${open ? 'open' : ''}`}>
      <button className="ss-variant-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="ss-variant-name">{v.name}</span>
        <span className="ss-variant-meta">
          {v.offers.length} {v.offers.length === 1 ? 'offer' : 'offers'} · {sellers} {sellers === 1 ? 'seller' : 'sellers'}
        </span>
        <span className="ss-variant-price">
          {usd(lowest)}
          {highest !== null && lowest !== null && highest > lowest * 1.005 && <em> – {usd(highest)}</em>}
        </span>
        <ChevronDown className="ss-chev" />
      </button>
      {open && (
        <div className="ss-variant-body">
          <div className="ss-axes">
            {v.axes
              .filter((a) => a.value !== null && a.value !== '' && a.value !== 'false' && !(a.axis === 'meal' && a.value === 'none'))
              .map((a) => (
                <span key={a.axis} title={a.evidence ? `"${a.evidence.text}" (${a.evidence.field})` : undefined}>
                  <b>{a.label}</b> {a.value === 'true' ? 'yes' : a.axis === 'level' ? LEVEL_NAME[a.value!] ?? a.value : a.value}
                </span>
              ))}
          </div>
          <table className="ss-offers">
            <thead>
              <tr>
                <th>Seller</th>
                <th>Price</th>
                <th>Cancellation</th>
                <th>Confirmation</th>
                <th aria-label="Link" />
              </tr>
            </thead>
            <tbody>
              {priced.map(({ o, price, lv }, k) => (
                <OfferRow key={o.id} o={o} price={price} lv={lv} cheapest={k === 0 && priced.length > 1 && sellers > 1} flexible={o.id === flexId} />
              ))}
            </tbody>
          </table>
          <div className="ss-variant-foot">
            <button className="ss-live" onClick={recheck} disabled={busy}>
              <RefreshCw className={busy ? 'spin' : ''} /> {busy ? 'Checking sellers…' : live ? 'Check again' : 'Check live prices'}
            </button>
            {live && (
              <span className="ss-live-note">
                {live.checked} of {live.listings} listings checked at {time(live.at)} · {live.supplierCalls} supplier {live.supplierCalls === 1 ? 'call' : 'calls'}
                {live.checked > live.supplierCalls && `, ${live.checked - live.supplierCalls} from the 10-minute price cache`} · {live.ms} ms
              </span>
            )}
            {err && <span className="ss-live-note bad">Live check failed: {err}</span>}
          </div>
          {similar.length > 0 && (
            <p className="ss-similar">
              Possibly the same as {similar.map((s) => `“${s.name}”`).join(', ')}: they differ only where a seller did not say. Kept apart, so the cheapest badge never compares them.
            </p>
          )}
        </div>
      )}
    </li>
  )
}

function OfferRow({ o, price, lv, cheapest, flexible }: { o: Offer; price: number | null; lv: LiveCheck['offers'][string] | null; cheapest: boolean; flexible: boolean }) {
  const [ev, setEv] = useState(false)
  return (
    <>
      <tr className={cheapest ? 'cheapest' : ''}>
        <td>
          <div className="ss-op-name">{o.operator}</div>
          <button className="ss-evidence-btn" onClick={() => setEv(!ev)} aria-expanded={ev}>
            {o.option && o.option !== o.title ? o.option : o.title}
          </button>
        </td>
        <td className="ss-price-cell">
          <span className="ss-price">{usd(price)}</span>
          {cheapest && <span className="ss-cheapest">Cheapest identical</span>}
          {flexible && <span className="ss-cheapest flex">Cheapest with free cancellation</span>}
          {o.listPrice && <em className="ss-list">{`${o.listPrice.currency} ${Math.round(o.listPrice.amount)}`}</em>}
          {lv && (
            <em className={`ss-lv ${lv.source}`}>
              {lv.source === 'origin' || lv.source === 'cache' || lv.source === 'coalesced' ? (lv.changed ? 'price changed · live' : 'live ✓') : lv.source === 'budget' ? 'not rechecked (call budget)' : `not rechecked (${lv.source})`}
            </em>
          )}
        </td>
        <td className={o.cancellation.startsWith('Free') ? 'good' : o.cancellation === 'Non-refundable' ? 'bad' : ''}>{o.cancellation}</td>
        <td>{o.confirmation ?? '—'}</td>
        <td>
          {o.url && (
            <a href={o.url} target="_blank" rel="noopener noreferrer sponsored" aria-label={`Open ${o.operator}'s listing`}>
              <ArrowUpRight />
            </a>
          )}
        </td>
      </tr>
      {ev && (
        <tr className="ss-evidence">
          <td colSpan={5}>
            <p className="ss-evidence-title">{o.title}</p>
            <ul>
              {o.facts.map((f) => (
                <li key={f.axis}>
                  <b>{f.label}:</b> {f.axis === 'level' ? LEVEL_NAME[f.value!] ?? f.value : f.value === 'true' ? 'yes' : f.value === 'false' ? 'no' : f.value} <em>from the {f.evidence!.field}:</em> “{f.evidence!.text}”
                </li>
              ))}
              {!o.facts.length && <li>No axis stated explicitly; defaults apply.</li>}
            </ul>
          </td>
        </tr>
      )}
    </>
  )
}

const STAGE: Record<string, string> = { 'auto-same': 'Rule: high score', llm: 'LLM arbiter', review: 'Human review queue', veto: 'Rule: veto', 'auto-different': 'Rule: low score' }

function WhyDrawer({ p, onClose }: { p: CatalogProduct; onClose: () => void }) {
  const byId = new Map(p.variants.flatMap((v) => v.offers).map((o) => [o.id, o]))
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  // portal: an ancestor's entrance animation can leave a filter on it, which would trap a fixed overlay
  return createPortal(
    <div className="ss-drawer-wrap" onClick={onClose}>
      <aside className="ss-drawer" role="dialog" aria-modal="true" aria-label="Why grouped" onClick={(e) => e.stopPropagation()}>
        <button className="ss-drawer-x" onClick={onClose} aria-label="Close">
          <X />
        </button>
        <h3>Why these listings are one product</h3>
        <p>{p.grouping.rule}</p>
        <h4>How variants are kept apart</h4>
        <p>
          Each offer gets a fingerprint of what it includes: access level, time slot, transfer, meal, fast track, private, extra attractions, activities. Only identical fingerprints share a variant. Cancellation, confirmation and
          price are terms of the offer, so they never split a variant: they are what you compare.
        </p>
        {p.grouping.links.length > 0 && (
          <>
            <h4>Decisions that joined listings ({p.grouping.links.length})</h4>
            <ul className="ss-links">
              {p.grouping.links.map((l) => {
                const a = byId.get(l.a)
                const b = byId.get(l.b)
                return (
                  <li key={`${l.a}-${l.b}`}>
                    <span className={`ss-stage ${l.stage}`}>{STAGE[l.stage] ?? l.stage}</span>
                    <span className="ss-score">p = {l.score.toFixed(2)}</span>
                    <div className="ss-pair">
                      <span>{a ? `${a.operator}: ${a.option ?? a.title}` : l.a}</span>
                      <span>{b ? `${b.operator}: ${b.option ?? b.title}` : l.b}</span>
                    </div>
                    <p className="ss-reason">{l.reason}</p>
                    {(l.agreed.length > 0 || l.differed.length > 0) && (
                      <div className="ss-agree">
                        {l.agreed.map((x) => (
                          <span key={x} className="ok">
                            <Check /> {x}
                          </span>
                        ))}
                        {l.differed.map((x) => (
                          <span key={x} className="bad">
                            <X /> {x}
                          </span>
                        ))}
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          </>
        )}
        <p className="ss-note">Product checked {dateOf(p.checkedAt)}. Uncertain pairs go to an LLM in batches; pairs it cannot settle wait for a person and are never merged automatically.</p>
      </aside>
    </div>,
    document.body,
  )
}
