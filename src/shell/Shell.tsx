import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Gauge, Home as HomeIcon, Layers, LayoutGrid, Radio, SlidersHorizontal } from 'lucide-react'
import { MODES, type Mode } from '../engine/rank'
import { fmtINR, useStore } from '../state/store'
import { d, Thumb } from '../ui/kit'
import { DEMO, go, isDemo, PRIMARY, type Page } from './route'
import './shell.css'

export function Brand() {
  return (
    <svg viewBox="0 0 24 24" className="brand-mark" aria-hidden>
      <circle cx="6" cy="7" r="2.6" />
      <circle cx="18" cy="6" r="2.6" />
      <circle cx="12" cy="18" r="3.2" />
      <path d="M6 7 12 18M18 6 12 18M6 7h12" fill="none" strokeWidth="1.6" />
    </svg>
  )
}

export function TopNav({ page }: { page: Page }) {
  const [menu, setMenu] = useState(false)
  const [sheet, setSheet] = useState(false)
  const demoOn = isDemo(page)
  const ref = useRef<HTMLDivElement>(null)
  const nav = (p: Page) => {
    setMenu(false)
    setSheet(false)
    go(p)
  }
  useEffect(() => {
    if (!menu && !sheet) return
    const key = (e: KeyboardEvent) => e.key === 'Escape' && (setMenu(false), setSheet(false))
    const click = (e: MouseEvent) => menu && !ref.current?.contains(e.target as Node) && setMenu(false)
    window.addEventListener('keydown', key)
    window.addEventListener('pointerdown', click)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('pointerdown', click)
    }
  }, [menu, sheet])

  return (
    <>
      {/* desktop: floating glass bar */}
      <nav className="og-nav og-glass" aria-label="Main">
        <button className="og-brand" onClick={() => nav('home')} aria-current={page === 'home' ? 'page' : undefined}>
          <Brand />
          OfferGraph
        </button>
        <span className="og-nav-sep" aria-hidden />
        {PRIMARY.map((p) => (
          <button key={p.id} className={`og-nav-btn ${p.id === page ? 'on' : ''}`} onClick={() => nav(p.id)} aria-current={p.id === page ? 'page' : undefined}>
            {p.label}
          </button>
        ))}
        <div className="og-nav-demo" ref={ref}>
          <button className={`og-nav-btn ${demoOn ? 'on' : ''}`} aria-expanded={menu} aria-haspopup="true" onClick={() => setMenu((m) => !m)}>
            Demo
            <ChevronDown className={menu ? 'flip' : ''} />
          </button>
          {menu && (
            <div className="og-menu og-glass" role="menu">
              <div className="og-menu-head">
                <span className="og-micro">Singapore</span>
                <span className="og-tag">Synthetic data</span>
              </div>
              {DEMO.map((d) => (
                <button key={d.id} role="menuitem" className={`og-menu-item ${d.id === page ? 'on' : ''}`} onClick={() => nav(d.id)}>
                  <b>{d.label}</b>
                  <span>{d.note}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </nav>

      {/* mobile: bottom bar, nothing scrolls off-screen */}
      <nav className="og-tabbar og-glass" aria-label="Main">
        {[{ id: 'home' as Page, short: 'Home', Icon: HomeIcon }, ...PRIMARY.map((p) => ({ id: p.id, short: p.short, Icon: ICONS[p.id] ?? HomeIcon }))].map(({ id, short, Icon }) => (
          <button key={id} className={id === page ? 'on' : ''} onClick={() => nav(id)} aria-current={id === page ? 'page' : undefined}>
            <Icon />
            <span>{short}</span>
          </button>
        ))}
        <button className={demoOn ? 'on' : ''} onClick={() => setSheet(true)} aria-expanded={sheet}>
          <LayoutGrid />
          <span>More</span>
        </button>
      </nav>
      {sheet && (
        <div className="og-sheet-scrim" onClick={() => setSheet(false)}>
          <div className="og-sheet" role="dialog" aria-label="More pages" onClick={(e) => e.stopPropagation()}>
            <div className="og-menu-head">
              <span className="og-micro">Singapore demo</span>
              <span className="og-tag">Synthetic data</span>
            </div>
            {DEMO.map((d) => (
              <button key={d.id} className={`og-menu-item ${d.id === page ? 'on' : ''}`} onClick={() => nav(d.id)}>
                <b>{d.label}</b>
                <span>{d.note}</span>
              </button>
            ))}
            <div className="og-menu-head" style={{ marginTop: 16 }}>
              <span className="og-micro">Team tools</span>
            </div>
            <a className="og-menu-item" href="/?label">
              <b>Labelling</b>
              <span>Label offer pairs (team code)</span>
            </a>
            <a className="og-menu-item" href="/?inbox">
              <b>Agent inbox</b>
              <span>Traveller conversations</span>
            </a>
          </div>
        </div>
      )}
    </>
  )
}

const ICONS: Partial<Record<Page, typeof HomeIcon>> = { sightseeing: Layers, benchmark: Gauge, live: Radio }

export function Toolbar({ onFilters }: { onFilters?: () => void }) {
  const { mode, setMode, intent, ranking } = useStore()
  // "now playing": the offer ranked first under the current mode
  const top = ranking.results.find((r) => r.best && r.status === 'eligible') ?? ranking.results.find((r) => r.best)
  return (
    <div className="toolbar a-blur" style={d(2000)}>
      {top?.best && (
        <div className="tb-now" aria-label="Ranked first">
          <Thumb photo={top.entity.photo} category={top.entity.category} />
          <span>
            <small>Ranked first · {MODES[mode].label}</small>
            <b>{top.entity.name}</b>
            <em>
              {top.variant.name} · {fmtINR(top.best.offer.priceINR)}
            </em>
          </span>
          <span className="tb-eq" aria-hidden>
            <i />
            <i />
            <i />
          </span>
        </div>
      )}
      <button className="pill-bar tb-filters" onClick={onFilters ?? (() => window.dispatchEvent(new Event('og:edit-request')))} title="Must-haves come from the request: edit it to change them">
        <span className="pill-btn">
          <SlidersHorizontal />
          Must-haves
        </span>
        <span className="badge">{intent.hard.length - (intent.destination ? 1 : 0)}</span>
      </button>
      <div className="pill-bar" role="radiogroup" aria-label="Ranking">
        {(Object.keys(MODES) as Mode[]).map((m) => (
          <button key={m} role="radio" aria-checked={m === mode} className={`pill-btn ${m === mode ? 'on' : ''}`} onClick={() => setMode(m)}>
            {MODES[m].label}
          </button>
        ))}
      </div>
      <div className="pill-bar tb-legend" aria-label="Map legend">
        <span>
          <i className="dot" style={{ background: 'var(--lime)' }} />
          Fits all
        </span>
        <span>
          <i className="dot" style={{ background: '#fff' }} />
          Needs checks
        </span>
        <span>
          <i className="dot" style={{ background: 'rgba(255,255,255,0.45)' }} />
          Excluded
        </span>
      </div>
    </div>
  )
}
