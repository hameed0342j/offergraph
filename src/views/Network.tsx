import { useMemo, useState } from 'react'
import { ArrowRight, CalendarRange, Globe, MapPin, Play, Store } from 'lucide-react'
import { DESTINATIONS, HUB, type Destination } from '../data/network'
import { desktopCamera, mobileCamera, MAP, project } from '../map/projection'
import { useStore } from '../state/store'
import type { Viewport } from '../lib/viewport'
import { d, Histogram } from '../ui/kit'
import { go } from '../shell/route'
import '../map/map.css'
import './network.css'

const STATUS_LABEL = { live: 'Live in this demo', shadow: 'Shadow mode next', planned: 'Planned' } as const

/** Regional view: Indian agents' outbound markets on NASA Blue Marble, with the rollout plan. */
export function NetworkView({ vp }: { vp: Viewport }) {
  const { data } = useStore()
  const [sel, setSel] = useState('singapore')
  const cam = useMemo(() => (vp.mobile ? mobileCamera(vp.w, Math.round(vp.h * 0.58), HUB) : desktopCamera(vp.w, vp.h, vp.unit, HUB)), [vp])
  const u = vp.mobile ? vp.w / 470 : vp.unit
  const mapH = vp.mobile ? Math.round(vp.h * 0.58) : vp.h
  const [hx, hy] = project(cam, HUB.lon, HUB.lat)
  const live = data.res.entities.reduce((s, e) => s + e.variants.length, 0)
  const dests = DESTINATIONS.map((x) => {
    const [px, py] = project(cam, x.lon, x.lat)
    const isLive = x.id === 'singapore'
    return { ...x, px, py, r: Math.max(12, Math.min(28, 10 + Math.sqrt(x.raw / 20000) * 18)) * u, count: isLive ? data.records.length : x.raw }
  })
  const s = dests.find((x) => x.id === sel)!
  const variants = data.res.entities.reduce((a, e) => a + e.variants.length, 0)
  const h = data.histogram

  return (
    <>
      <div className={`city region ${vp.mobile ? 'mobile' : ''}`} style={{ height: mapH }}>
        <div className="city-world" style={{ transform: `translate(${cam.tx}px, ${cam.ty}px) scale(${cam.k})`, width: MAP.width, height: MAP.height }}>
          <img className="city-img" src="/map/basemap.jpg" width={MAP.width} height={MAP.height} alt="" draggable={false} />
        </div>
        <div className="city-light" />
        <div className="city-vignette" />
        <svg className="city-svg" width={vp.w} height={mapH} aria-hidden>
          {dests.map((x, i) => {
            const dx = x.px - hx
            const dy = x.py - hy
            const len = Math.hypot(dx, dy)
            const ux = dx / len
            const uy = dy / len
            const bend = (i % 2 ? 1 : -1) * len * 0.1
            const sx = hx + ux * 19 * u
            const sy = hy + uy * 19 * u
            const ex = x.px - ux * (x.r + 3 * u)
            const ey = x.py - uy * (x.r + 3 * u)
            return (
              <path key={x.id} className={`link ${x.rollout === 'planned' ? 'faint' : ''} a-fade`} style={d(2800 + i * 70)} d={`M${sx},${sy} Q${(sx + ex) / 2 - uy * bend},${(sy + ey) / 2 + ux * bend} ${ex},${ey}`} strokeWidth={Math.max(1, u)} strokeDasharray={`${3 * u} ${3 * u}`} />
            )
          })}
          {dests.map((x, i) => (
            <g key={x.id} className={`cl ${x.rollout === 'live' ? 'eligible' : x.rollout === 'shadow' ? 'partial' : 'excluded'} hit ${x.id === sel ? 'sel' : ''}`} onClick={() => setSel(x.id)}>
              <g className="a-scale" style={d(2700 + i * 75)}>
                {x.id === sel && <circle cx={x.px} cy={x.py} r={x.r + 7 * u} className="ring-out" strokeWidth={Math.max(1, u)} strokeDasharray={`${2 * u} ${2.6 * u}`} />}
                <circle cx={x.px} cy={x.py} r={x.r} className="disc" strokeWidth={x.rollout === 'planned' ? Math.max(1, u) : Math.max(1.2, 1.6 * u)} strokeDasharray={x.rollout === 'planned' ? `${2 * u} ${2.4 * u}` : undefined} />
                <circle cx={x.px} cy={x.py} r={2.4 * u} className="core" />
              </g>
            </g>
          ))}
          <g className="a-resolve" style={d(2500)}>
            <circle cx={hx} cy={hy} r={18.5 * u} className="hub-out" />
            <circle cx={hx} cy={hy} r={13 * u} className="hub-in" strokeWidth={Math.max(1.4, 1.8 * u)} />
          </g>
        </svg>
        <div className="hub-icon a-blur" style={d(2650, { left: hx, top: hy, width: 14 * u, height: 14 * u })}>
          <Store />
        </div>
        <div className="hub-pill a-blur" style={d(4400, { left: hx + 60 * u, top: hy + 24 * u })}>
          <Store />
          {HUB.label}
        </div>
        {dests.map((x, i) => (
          <button key={x.id} className={`map-pill ${x.label} a-blur`} style={d(3450 + ((i * 5) % 11) * 85, { left: x.px, top: x.py, ['--r' as string]: `${x.r + 7 * u}px`, ['--b' as string]: '0.75rem' })} onClick={() => setSel(x.id)}>
            <span>{x.name}</span>
            <b>{x.count.toLocaleString('en-IN')}</b>
          </button>
        ))}
      </div>

      <div className="offers net stage">
        <aside className="col col-left st-side">
          <header className="st-head a-blur" style={d(180)}>
            <span className="st-kicker">
              <i className="dot lime-dot" />
              Rollout · Singapore live in this demo
            </span>
            <h1>Supply network</h1>
            <p className="st-meta">
              <span>
                <CalendarRange />
                6-month rollout
              </span>
              <span>
                <Globe />
                {DESTINATIONS.length} outbound markets
              </span>
            </p>
          </header>

          <section className="st-block a-blur" style={d(1250)}>
            <h2>
              Rollout plan
              <span className="st-pill">zero downtime</span>
            </h2>
            <p className="st-note st-note-top">Runs beside TBO search first, then becomes the default view.</p>
            <ol className="st-tracks st-plan">
              {PLAN.map((x, i) => (
                <li key={x.label} className={x.state === 'Live' ? 'on' : ''}>
                  <span className="n">{x.state === 'Live' ? <Eq /> : i + 1}</span>
                  <span className="l">
                    {x.label}
                    <em>{x.when}</em>
                  </span>
                  <b className={`st-state is-${x.state.toLowerCase()}`}>{x.state}</b>
                </li>
              ))}
            </ol>
          </section>

          <section className="st-block st-match a-blur" style={d(1450)}>
            <h2>
              Singapore, measured
              <button className="st-link" onClick={() => go('benchmark')}>
                Proof <ArrowRight />
              </button>
            </h2>
            <p className="st-big">
              <b>{variants}</b> variants from {data.records.length} records
            </p>
            <Histogram bins={h.bins} tone={h.decision} delay={1700} />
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
              {data.res.entities.length} attractions and {data.hotels.properties.length} hotels resolved in this browser
            </p>
          </section>
        </aside>

        <aside className="col col-right st-side">
          <MarketPanel s={s} live={live} />
          <section className="st-block st-queue a-blur" style={d(1900)}>
            <h2>
              Markets
              <small>by rollout</small>
            </h2>
            <ol className="st-q">
              {[...dests].sort((a, b) => order(a) - order(b) || b.raw - a.raw).map((x, i) => (
                <li key={x.id}>
                  <button className={`tbl-row ${x.id === sel ? 'sel' : ''}`} onClick={() => setSel(x.id)}>
                    <span className="n">{x.rollout === 'live' ? <Eq /> : i + 1}</span>
                    <span className={`st-mini is-${x.rollout}`}>{x.name.slice(0, 2)}</span>
                    <span className="t">
                      <b>{x.name}</b>
                      <em>{x.phase}</em>
                    </span>
                    <span className="p">
                      <b className={`st-state is-${x.rollout === 'live' ? 'live' : x.rollout === 'shadow' ? 'next' : 'plan'}`}>{x.rollout === 'live' ? 'Live' : x.rollout === 'shadow' ? 'Next' : 'Plan'}</b>
                      <em>{x.suppliers} suppliers</em>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
            <button className="st-cta" onClick={() => go('offers')}>
              Open Singapore offers <ArrowRight />
            </button>
          </section>
        </aside>
      </div>

      <div className="toolbar a-blur" style={d(2000)}>
        {/* the rollout plan as a timeline: months 1 to 6, shadow mode in Singapore runs first */}
        <div className="tb-timeline" aria-label="Rollout timeline">
          <span>
            <b>Now</b> shadow mode, Singapore
          </span>
          <div className="tb-scrub">
            {['M1', 'M2', 'M3', 'M4', 'M5', 'M6'].map((m, i) => (
              <i key={m} className={i < 2 ? 'on' : ''} title={i < 2 ? `${m}: shadow mode, Singapore` : i < 4 ? `${m}: default view, Gulf` : `${m}: agent-ready offer API`} />
            ))}
          </div>
          <span>M1 – M6</span>
        </div>
        <div className="pill-bar tb-legend" aria-label="Map legend">
          <span>
            <i className="dot" style={{ background: 'var(--lime)' }} />
            {STATUS_LABEL.live}
          </span>
          <span>
            <i className="dot" style={{ background: '#fff' }} />
            {STATUS_LABEL.shadow}
          </span>
          <span>
            <i className="dot" style={{ background: 'rgba(255,255,255,0.45)' }} />
            {STATUS_LABEL.planned}
          </span>
        </div>
        <div className="pill-bar tb-note">Market sizes outside Singapore are illustrative</div>
      </div>
    </>
  )
}

const order = (x: Destination) => ({ live: 0, shadow: 1, planned: 2 })[x.rollout]

const PLAN = [
  { label: 'Shadow mode, Singapore', when: 'M1 to M2', state: 'Live' },
  { label: 'Default view, Gulf', when: 'M3 to M4', state: 'Next' },
  { label: 'Agent-ready offer API', when: 'M5 to M6', state: 'Plan' },
  { label: 'Human review queue', when: 'throughout', state: 'On' },
] as const

function Eq() {
  return (
    <span className="st-eq" aria-hidden>
      <i />
      <i />
      <i />
    </span>
  )
}

/** the selected market as "now playing": a typographic cover, its numbers, its booking months */
function MarketPanel({ s, live }: { s: Destination & { count: number }; live: number }) {
  const { data } = useStore()
  const isLive = s.rollout === 'live'
  const stats: [string, string][] = isLive
    ? [
        [String(data.records.length), 'supplier records'],
        [String(live), 'variants'],
        [String(data.hotels.properties.length), 'hotels merged'],
        ['0.3%', 'false merges'],
      ]
    : [
        [`${(s.raw / 1000).toFixed(1)}k`, 'listings, est.'],
        [String(s.suppliers), 'suppliers'],
        [`${(s.canonical / 1000).toFixed(1)}k`, 'products, est.'],
        [s.rollout === 'shadow' ? 'Phase 2' : 'Phase 3', ''],
      ]
  return (
    <section className="st-now a-blur" style={d(1800)} key={s.id}>
      <div className={`st-cover st-type is-${s.rollout}`}>
        <span className="st-kicker">
          <MapPin /> {s.region} · {s.kmFromHub.toLocaleString('en-IN')} km from Mumbai
        </span>
        <h2>{s.name}</h2>
        {isLive && (
          <button className="m-play st-cover-play" onClick={() => go('offers')} aria-label="Open Singapore offers">
            <Play />
          </button>
        )}
      </div>
      <p className="st-stats">
        <span className={`st-status ${isLive ? 'ok' : ''}`}>{isLive ? 'Live in this demo' : s.rollout === 'shadow' ? 'Shadow mode next' : 'Planned'}</span>
        {stats.map(([v, l]) => (
          <span key={l || v}>
            <b>{v}</b> {l}
          </span>
        ))}
      </p>
      <div className="st-prices">
        <span>Bookings index by month</span>
        <b>{isLive ? 'Live' : s.rollout === 'shadow' ? 'Next' : 'Planned'}</b>
      </div>
      <div className="bars">
        {s.months.map((v, i) => (
          <i key={i} className={`a-grow-y ${i === s.months.length - 1 ? 'on' : ''}`} style={d(2100 + i * 38, { height: `${Math.max(14, (v / Math.max(...s.months)) * 100)}%` })} title={`Month ${i + 1}: bookings index ${v}`} />
        ))}
      </div>
    </section>
  )
}
