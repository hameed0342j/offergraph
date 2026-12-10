import { useMemo, type ReactNode } from 'react'
import {
  ArrowRight,
  BadgeCheck,
  CircleAlert,
  CircleCheck,
  Globe,
  Loader2,
  MapPin,
  Pencil,
  Play,
  RefreshCw,
  Sparkles,
  Users,
  X,
} from 'lucide-react'
import { CLUSTERS } from '../data/sg/catalog'
import { SUPPLIER_BY_ID } from '../data/suppliers'
import { clock, freshness, MODES, SUPPLIER_LABEL, type Result } from '../engine/rank'
import type { Intent } from '../engine/intent'
import { useStore, fmtINR } from '../state/store'
import { Bars, d, Histogram, SupplierMark, Thumb } from '../ui/kit'
import { go } from '../shell/route'
import { personalChips } from '../engine/travelIntent'
import './offers.css'

export function OffersView() {
  const { ranking, data, intent, cluster, focus, travel, now } = useStore()
  const kids = (travel.party.children ?? 0) > 0
  const title = kids ? 'Family day out' : travel.party.adults === 2 ? 'Day out for two' : travel.party.adults === 1 ? 'Solo day out' : 'Day out'
  const latest = Math.max(...ranking.results.flatMap((r) => (r.best ? [r.best.offer.checkedAt] : [])))
  const c = CLUSTERS.find((x) => x.id === cluster)!
  const focused = focus ? ranking.results.find((r) => r.variant.id === focus) ?? null : null

  // music-app layout: left = the request (your library), right = the selected cluster (now playing) and the
  // ranked offers (up next), centre = the map, bottom = the player bar (Toolbar)
  return (
    <div className="offers stage">
      <aside className="col col-left st-side">
        <header className="st-head a-blur" style={d(180)}>
          <span className="st-kicker">
            <i className="dot lime-dot" />
            Live offers · prices checked {clock(latest)}
          </span>
          <h1>{title}</h1>
          <p className="st-meta">
            <span>
              <Users />
              {intent.party ? `${intent.party.adults} adults, ${intent.party.children} children` : 'Party not set'}
            </span>
            <span>
              <Globe />
              Singapore, {data.res.entities.length} attractions
            </span>
          </p>
        </header>
        <RequestPanel />
        <MatchingPanel />
      </aside>

      <aside className="col col-right st-side">
        <ClusterPanel clusterId={c.id} />
        <RankedPanel now={now} />
      </aside>

      {focused && <OfferDetail r={focused} key={focused.variant.id} />}
    </div>
  )
}

/** request text with the words that produced each constraint marked */
function Highlighted({ intent }: { intent: Intent }) {
  const text = intent.text
  const marks: { s: number; e: number; kind: 'hard' | 'soft' }[] = []
  const low = text.toLowerCase()
  for (const [list, kind] of [
    [intent.hard, 'hard'],
    [intent.soft, 'soft'],
  ] as const) {
    for (const c of list) {
      const i = low.indexOf(c.evidence.trim().toLowerCase())
      if (i >= 0 && !marks.some((m) => i < m.e && i + c.evidence.trim().length > m.s)) marks.push({ s: i, e: i + c.evidence.trim().length, kind })
    }
  }
  marks.sort((a, b) => a.s - b.s)
  const out: ReactNode[] = []
  let p = 0
  marks.forEach((m, i) => {
    if (m.s > p) out.push(text.slice(p, m.s))
    out.push(
      <mark key={i} className={m.kind}>
        {text.slice(m.s, m.e)}
      </mark>,
    )
    p = m.e
  })
  out.push(text.slice(p))
  return <>{out}</>
}

function RequestPanel() {
  const { intent, ranking, travel } = useStore()
  const base = ranking.funnel[0]?.value || 1
  const chips = personalChips(travel)
  const last = ranking.funnel.length - 1
  return (
    <>
      <section className="st-req a-blur" style={d(1250)}>
        <p className="st-quote">
          <Highlighted intent={intent} />
        </p>
        <div className="st-req-foot">
          {chips.slice(0, 3).map((c) => (
            <span key={c} className="st-chip">
              {c}
            </span>
          ))}
          <button className="st-edit" onClick={() => window.dispatchEvent(new Event('og:edit-request'))}>
            <Pencil />
            Edit
          </button>
        </div>
      </section>
      <section className="st-block a-blur" style={d(1400)}>
        <h2>Narrowed down</h2>
        <ol className="st-tracks">
          {ranking.funnel.map((f, i) => (
            <li key={f.label} className={i === last ? 'on' : ''}>
              <span className="n">{i === last ? <Eq /> : i + 1}</span>
              <span className="l">
                {f.label}
                {f.kind !== 'base' && f.kind !== 'result' && <em>{f.kind === 'soft' ? 'preference' : 'must'}</em>}
              </span>
              <b>{f.value}</b>
              <i className={f.kind === 'soft' ? 'soft' : ''} style={{ width: `${Math.max(2, (f.value / base) * 100)}%` }} />
            </li>
          ))}
        </ol>
      </section>
    </>
  )
}

/** three bars that move, like the track that is playing */
function Eq() {
  return (
    <span className="st-eq" aria-hidden>
      <i />
      <i />
      <i />
    </span>
  )
}

function MatchingPanel() {
  const { data } = useStore()
  const h = data.histogram
  const variants = data.res.entities.reduce((s, e) => s + e.variants.length, 0)
  const cut = Math.round((1 - variants / data.records.length) * 100)
  return (
    <section className="st-block st-match a-blur" style={d(1600)}>
      <h2>
        Supplier matching
        <button className="st-link" onClick={() => go('compare')}>
          Compare <ArrowRight />
        </button>
      </h2>
      <p className="st-big">
        <b>{data.res.entities.length}</b> attractions from {data.records.length} records <span className="st-pill">−{cut}% listings</span>
      </p>
      <Histogram bins={h.bins} tone={h.decision} delay={1850} />
      <p className="st-legend">
        <span>
          <i style={{ background: 'var(--lime)' }} />
          Auto-linked {h.shares[0]}%
        </span>
        <span>
          <i style={{ background: '#e8e8e4' }} />
          Arbiter {h.shares[1]}%
        </span>
        <span>
          <i style={{ background: 'rgba(255,255,255,0.3)' }} />
          Kept apart {h.shares[2]}%
        </span>
      </p>
      <p className="st-note">
        {data.res.candidatePairs.toLocaleString('en-IN')} pairs scored in {Math.round(data.res.ms + data.parseMs)} ms, in this browser
      </p>
    </section>
  )
}

function ClusterPanel({ clusterId }: { clusterId: string }) {
  const { data, ranking, setFocus } = useStore()
  const c = CLUSTERS.find((x) => x.id === clusterId)!
  const ents = data.res.entities.filter((e) => e.cluster === clusterId)
  const results = ranking.results.filter((r) => r.entity.cluster === clusterId)
  const fits = results.reduce((s, r) => s + (r.status === 'eligible' ? r.offers.filter((o) => o.eligible).length : 0), 0)
  const top = results.find((r) => r.status !== 'excluded') ?? results[0]
  // offers here that fit the request (then ones that need checks), cheapest first
  const fitting = results.flatMap((r) => r.offers.filter((o) => o.eligible && r.status === 'eligible').map((o) => ({ r, o })))
  const pool = fitting.length >= 4 ? fitting : [...fitting, ...results.filter((r) => r.status === 'partial').flatMap((r) => r.offers.map((o) => ({ r, o })))]
  const offers = pool.sort((a, b) => a.o.offer.priceINR - b.o.offer.priceINR).slice(0, 12)
  const rec = top?.best
  const on = offers.findIndex((x) => x.o === rec)
  const status = results.some((r) => r.status === 'eligible') ? 'Fits the request' : results.some((r) => r.status === 'partial') ? 'Needs checks' : 'Excluded'
  return (
    <section className="st-now a-blur" style={d(1800)} key={clusterId}>
      <div className="st-cover">
        {top && <Thumb photo={top.entity.photo} category={top.entity.category} />}
        <div className="st-cover-text">
          <span className="st-kicker">
            <MapPin /> {c.area} · {c.transferMin} min from hotel
          </span>
          <h2>{c.name}</h2>
        </div>
        {top && (
          <button className="m-play st-cover-play" onClick={() => setFocus(top.variant.id)} aria-label="Open the best offer here">
            <Play />
          </button>
        )}
      </div>
      <p className="st-stats">
        <span className={`st-status ${status === 'Fits the request' ? 'ok' : ''}`}>{status}</span>
        <span>
          <b>{ents.reduce((s, e) => s + e.records, 0)}</b> records
        </span>
        <span>
          <b>{ents.reduce((s, e) => s + e.variants.length, 0)}</b> variants
        </span>
        <span>
          <b>{fits}</b> fit
        </span>
        <span>
          best fit <b>{top ? Math.round(top.score) : '–'}</b>
        </span>
      </p>
      <div className="st-prices">
        <span>Fitting offers here, by price</span>
        <b>{rec ? fmtINR(rec.offer.priceINR) : '–'}</b>
      </div>
      <Bars
        delay={2100}
        values={offers.map((x) => x.o.offer.priceINR)}
        on={on}
        warn={offers.map((x, i) => (x.r.status !== 'eligible' || !x.o.eligible ? i : -1)).filter((i) => i >= 0 && i !== on)}
        title={(i) => `${SUPPLIER_LABEL(offers[i].o.offer.supplier)}, ${offers[i].r.entity.name}: ${fmtINR(offers[i].o.offer.priceINR)}${offers[i].o.eligible ? '' : ' (does not fit)'}`}
      />
    </section>
  )
}

function RankedPanel({ now }: { now: number }) {
  const { ranking, setFocus, focus, selectCluster, simulateChange, events, mode } = useStore()
  const top = ranking.topPerEntity.slice(0, 10)
  const ev = events[0] && now - events[0].at < 8000 ? events[0] : null
  return (
    <section className="st-block st-queue a-blur" style={d(1900)}>
      <h2>
        Up next
        <small>ranked for your request</small>
        <button className="st-round" aria-label="Simulate a supplier change" title="Simulate a supplier change" onClick={simulateChange}>
          <RefreshCw />
        </button>
      </h2>
      <ol className="st-q">
        {top.map((r, i) => {
          const o = r.best!.offer
          const fresh = freshness(now, o.checkedAt) > 0.85
          return (
            <li key={r.variant.id}>
              <button
                className={`tbl-row ${i === 0 ? 'first' : ''} ${focus === r.variant.id ? 'sel' : ''} ${ev && ev.entityId === r.entity.id ? 'changed ' + ev.kind : ''}`}
                onClick={() => {
                  selectCluster(r.entity.cluster)
                  setFocus(focus === r.variant.id ? null : r.variant.id)
                }}
                title={`${r.entity.name}, ${r.variant.name}: fit ${Math.round(r.score)}, checked ${clock(o.checkedAt)}`}
              >
                <span className="n">{i === 0 ? <Eq /> : i + 1}</span>
                <Thumb photo={r.entity.photo} category={r.entity.category} />
                <span className="t">
                  <b>{r.entity.name}</b>
                  <em>
                    {r.variant.name} · {SUPPLIER_LABEL(o.supplier)}
                  </em>
                </span>
                <span className="p">
                  <b>{fmtINR(o.priceINR)}</b>
                  <em className={fresh ? 'fresh' : ''}>
                    fit {Math.round(r.score)} · {clock(o.checkedAt)}
                  </em>
                </span>
              </button>
            </li>
          )
        })}
      </ol>
      <button className="st-cta" onClick={() => go('compare')}>
        Compare all {ranking.counts.eligibleVariants} fitting offers <ArrowRight />
      </button>
      <p className="st-note">Order: {MODES[mode].label.toLowerCase()}. Click an offer for the reasons and every supplier's price.</p>
    </section>
  )
}

function OfferDetail({ r }: { r: Result }) {
  const { setFocus, recheck, rechecks, now } = useStore()
  const best = r.best!
  const rc = rechecks[best.offer.id]
  const facts = r.reasons
  const sorted = useMemo(() => [...r.offers].sort((a, b) => Number(b.eligible) - Number(a.eligible) || a.offer.priceINR - b.offer.priceINR), [r])
  return (
    <section className="detail panel a-blur" style={d(0, { ['--dur' as string]: '420ms', ['--b' as string]: '0.8rem' })} aria-label="Offer detail">
      <div className="ph">
        <Thumb photo={r.entity.photo} category={r.entity.category} size="3.4rem" />
        <div style={{ minWidth: 0 }}>
          <div className="dt-title">{r.entity.name}</div>
          <div className="dt-sub">{r.variant.name}</div>
        </div>
        <span className="ph-spacer" />
        <span className={`fit-pill ${r.status}`}>Fit {Math.round(r.score)}</span>
        <button className="icon-btn" aria-label="Close" onClick={() => setFocus(null)}>
          <X />
        </button>
      </div>

      <div className="dt-grid">
        <div>
          <div className="dt-label">Why it ranks here</div>
          <ul className="reasons">
            {facts.map((f, i) => (
              <li key={i} className={f.kind}>
                {f.kind === 'fact' ? <CircleCheck /> : f.kind === 'inference' ? <Sparkles /> : <CircleAlert />}
                <span>
                  {f.text}
                  {f.source && <em>{f.source}</em>}
                </span>
              </li>
            ))}
          </ul>
          <div className="dt-key">
            <span>
              <CircleCheck /> supplier fact
            </span>
            <span>
              <Sparkles /> inferred
            </span>
            <span>
              <CircleAlert /> not verified
            </span>
          </div>
        </div>
        <div>
          <div className="dt-label">Same variant from {r.offers.length} suppliers</div>
          <div className="sup-list">
            {sorted.map((s) => {
              const sup = SUPPLIER_BY_ID[s.offer.supplier]
              return (
                <div key={s.offer.id} className={`sup-row ${s === best ? 'best' : ''} ${s.eligible ? '' : 'out'}`}>
                  <SupplierMark kind={sup.mark} tile={sup.tile} ink={sup.ink} size="2.2rem" />
                  <span className="sup-name">
                    {sup.name}
                    <small>
                      {s.offer.cancelH === null ? 'Cancellation not stated' : s.offer.cancelH === 0 ? 'Non-refundable' : `Free cancel ${s.offer.cancelH}h`}, {sup.payment}
                    </small>
                  </span>
                  <span className="sup-avail">{s.offer.availability === 'instant' ? 'Instant' : s.offer.availability === 'on-request' ? 'On request' : 'Sold out'}</span>
                  <span className="sup-price">{fmtINR(s.offer.priceINR)}</span>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      <div className="dt-foot">
        <div className="dt-status">
          {!rc && (
            <>
              <BadgeCheck />
              Last supplier response {clock(best.offer.checkedAt)}, {Math.round((now - best.offer.checkedAt) / 60000)} min ago
            </>
          )}
          {rc?.status === 'checking' && (
            <>
              <Loader2 className="spin" />
              Asking {SUPPLIER_LABEL(best.offer.supplier)} for the live price and availability…
            </>
          )}
          {rc && rc.status !== 'checking' && (
            <span className={`rc ${rc.status}`}>
              {rc.status === 'verified' && <>Verified at {clock(rc.at)}: {fmtINR(rc.price)}, available, terms unchanged ({rc.ms} ms)</>}
              {rc.status === 'changed' && <>Price changed at {clock(rc.at)}: {fmtINR(rc.before)} → {fmtINR(rc.price)}. Ranking updated.</>}
              {rc.status === 'unavailable' && <>No longer available at {clock(rc.at)}. Showing the next best offer.</>}
            </span>
          )}
        </div>
        <button className="req-go" disabled={rc?.status === 'checking'} onClick={() => recheck(best.offer)}>
          <RefreshCw />
          Recheck before booking
        </button>
      </div>
    </section>
  )
}
