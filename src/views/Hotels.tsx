import { useState } from 'react'
import { BedDouble, Building2, ChevronDown, CircleAlert, CircleCheck, ImageIcon, Rows3, Table2, X } from 'lucide-react'
import { SUPPLIER_BY_ID, reliabilityScore } from '../data/suppliers'
import type { Property, PairDecision } from '../engine/hotels'
import type { HotelRecord } from '../data/sg/hotels'
import { useStore, fmtINR } from '../state/store'
import { d, PHOTOS, SupplierMark } from '../ui/kit'
import './hotels.css'

const img = (id: string, supplier: string) => (PHOTOS.has(id) ? `/photos/${id}-${supplier}.jpg` : null)

export function HotelsView() {
  const { data, hotel, setHotel, travel } = useStore()
  const hr = data.hotels
  const kids = (travel.party.children ?? 0) > 0
  // personalised order: with children, properties that sell family rooms come first
  const props = kids ? [...hr.properties].sort((a, b) => Number(b.rooms.some((r) => r.key.cls === 'Family')) - Number(a.rooms.some((r) => r.key.cls === 'Family'))) : hr.properties
  const [view, setView] = useState<'unified' | 'raw'>('unified')
  const [verdicts, setVerdicts] = useState<Record<string, 'same' | 'different'>>({})
  const p = hr.properties.find((x) => x.id === hotel) ?? hr.properties[0]
  const recById = new Map(hr.records.map((r) => [r.id, r]))
  // listings still waiting for a human decision (not pairs: one vague listing can face several candidates)
  const reviewIds = new Set(hr.review.flatMap((r) => [r.a, r.b]))
  const waiting = hr.properties.filter((x) => x.records.length === 1 && reviewIds.has(x.records[0].id)).length

  return (
    <div className="offers htl stage">
      <aside className="col col-left st-side">
        <header className="st-head a-blur" style={d(180)}>
          <span className="st-kicker">
            <i className="dot lime-dot" />
            Hotels · {hr.records.length} listings, {hr.properties.length} properties
          </span>
          <h1>Hotel matching</h1>
          <p className="st-meta">
            <span>
              <BedDouble />
              {hr.rawRooms} room offers, {hr.eval.roomGroups} rooms
            </span>
          </p>
        </header>

        <section className="st-block st-queue st-props a-blur" style={d(500)}>
          <h2>
            Properties
            <small>{kids ? 'family rooms first' : 'merged from every supplier'}</small>
            <span className="st-count">{hr.properties.length}</span>
          </h2>
          <ol className="st-q">
            {props.map((x, i) => (
              <li key={x.id}>
                <button className={`tbl-row ${x.id === p.id ? 'sel' : ''}`} onClick={() => setHotel(x.id)}>
                  <span className="n">{x.id === p.id ? <Eq /> : i + 1}</span>
                  <span className="thumb">{PHOTOS.has(x.image.url) ? <img src={`/photos/${x.image.url}.jpg`} alt="" /> : <Building2 />}</span>
                  <span className="t">
                    <b>{x.name}</b>
                    <em>
                      {x.records.length} listing{x.records.length > 1 ? 's' : ''} merged · {x.stars}★
                    </em>
                  </span>
                  <span className="p">
                    <b>{fmtINR(x.from)}</b>
                    <em>per night</em>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </section>

        <section className="st-block st-review a-blur" style={d(650)}>
          <h2>
            Review queue
            <small>a person decides</small>
            <span className="st-count">{waiting}</span>
          </h2>
          {hr.review.slice(0, 1).map((pr) => (
            <ReviewItem key={pr.a + pr.b} pr={pr} a={recById.get(pr.a)!} b={recById.get(pr.b)!} verdict={verdicts[pr.a + pr.b]} onVerdict={(v) => setVerdicts((s) => ({ ...s, [pr.a + pr.b]: v }))} />
          ))}
          {!hr.review.length && <p className="st-note">Nothing waiting: every look-alike was settled by evidence.</p>}
        </section>
      </aside>

      <aside className="col col-right st-side">
        <Golden p={p} key={p.id + 'g'} />
        <Evidence p={p} pairs={hr.pairs} key={p.id + 'e'} />
      </aside>

      {view === 'unified' ? <Rooms p={p} kids={kids} key={p.id + 'r'} /> : <Raw p={p} key={p.id + 'w'} />}

      <div className="toolbar a-blur" style={d(900)}>
        <div className="pill-bar" role="radiogroup" aria-label="View">
          <button role="radio" aria-checked={view === 'raw'} className={`pill-btn ${view === 'raw' ? 'on' : ''}`} onClick={() => setView('raw')}>
            <Rows3 />
            Raw listings
          </button>
          <button role="radio" aria-checked={view === 'unified'} className={`pill-btn ${view === 'unified' ? 'on' : ''}`} onClick={() => setView('unified')}>
            <Table2 />
            OfferGraph property
          </button>
        </div>
        <div className="pill-bar tb-legend" aria-label="Map legend">
          <span>
            <i className="dot" style={{ background: 'var(--lime)' }} />
            Selected
          </span>
          <span>
            <i className="dot" style={{ background: '#fff' }} />4 and 5 star
          </span>
          <span>
            <i className="dot" style={{ background: 'rgba(255,255,255,0.45)' }} />3 star
          </span>
        </div>
      </div>
    </div>
  )
}

function ReviewItem({ pr, a, b, verdict, onVerdict }: { pr: PairDecision; a: HotelRecord; b: HotelRecord; verdict?: 'same' | 'different'; onVerdict: (v: 'same' | 'different') => void }) {
  return (
    <div className="st-rv">
      <div className="st-rv-pair">
        {[a, b].map((r, i) => (
          <span key={r.id}>
            <i>{i === 0 ? 'A' : 'B'}</i>
            <b>{r.name}</b>
            <em>
              {SUPPLIER_BY_ID[r.supplier].name}, {r.address}
            </em>
          </span>
        ))}
        <span className="st-rv-vs">vs</span>
      </div>
      <p className="st-note">
        <b className="st-score">{pr.score.toFixed(2)}</b> {pr.reason}.
      </p>
      {verdict ? (
        <div className={`rv-done ${verdict}`}>{verdict === 'same' ? 'Linked. The decision is logged as a training label.' : 'Kept apart. The decision is logged as a training label.'}</div>
      ) : (
        <div className="st-rv-actions">
          <button className="st-yes" onClick={() => onVerdict('same')}>
            <CircleCheck />
            Same property
          </button>
          <button className="st-no" onClick={() => onVerdict('different')}>
            <X />
            Different
          </button>
        </div>
      )}
    </div>
  )
}

function Eq() {
  return (
    <span className="st-eq" aria-hidden>
      <i />
      <i />
      <i />
    </span>
  )
}

/** the merged property as "now playing": best supplier photo as the cover, then what the merge produced */
function Golden({ p }: { p: Property }) {
  const hero = img(p.image.url, p.image.supplier)
  return (
    <section className="st-now a-blur" style={d(800)}>
      <div className="st-cover">
        {hero ? <img className="st-cover-img" src={hero} alt={p.name} /> : <span className="thumb"><ImageIcon /></span>}
        <div className="st-cover-text">
          <span className="st-kicker">
            <span className="st-stars">{'★'.repeat(Math.round(p.stars))}</span> {p.address}
          </span>
          <h2>{p.name}</h2>
        </div>
      </div>
      <p className="st-stats">
        <span className="st-status ok">One property</span>
        <span>
          <b>{p.records.length}</b> listings merged
        </span>
        <span>
          from <b>{fmtINR(p.from)}</b> a night
        </span>
      </p>
      <p className="st-note st-imgnote">
        <ImageIcon />
        Best of {p.images.length} images: {SUPPLIER_BY_ID[p.image.supplier].name}, {p.image.w}×{p.image.h}, no watermark
      </p>
      <div className="st-amen">
        {p.amenities.slice(0, 6).map((a) => (
          <span key={a.name} className="st-chip" title={`Stated by ${a.sources} of ${p.records.length} suppliers`}>
            {a.name}
            <em>{a.sources}</em>
          </span>
        ))}
      </div>
    </section>
  )
}

function Evidence({ p, pairs }: { p: Property; pairs: PairDecision[] }) {
  const ids = new Set(p.records.map((r) => r.id))
  const internal = pairs.filter((x) => ids.has(x.a) && ids.has(x.b))
  return (
    <section className="st-block st-queue st-evidence a-blur" style={d(900)}>
      <h2>
        Why they are one
        <small>{internal.length} pairs checked</small>
      </h2>
      <ol className="st-q">
        {p.records.map((r) => {
          const s = SUPPLIER_BY_ID[r.supplier]
          return (
            <li key={r.id}>
              <div className="tbl-row st-static">
                <span className="n">
                  <SupplierMark kind={s.mark} tile={s.tile} ink={s.ink} size="26px" />
                </span>
                <span className="t">
                  <b>{r.name}</b>
                  <em>
                    {s.name} · {r.postcode ? `S${r.postcode}` : 'no postcode'}, {r.phone ? 'phone' : 'no phone'}, {r.lat ? 'geocoded' : 'no coordinates'}
                  </em>
                </span>
              </div>
            </li>
          )
        })}
      </ol>
      <div className="st-pairs">
        {internal.slice(0, 3).map((x) => (
          <div key={x.a + x.b}>
            <b>{x.score.toFixed(2)}</b>
            <span>
              {x.features.distanceM === null ? 'no distance' : `${Math.round(x.features.distanceM)} m`}
              {x.features.postcode === true ? ', postcode' : ''}
              {x.features.phone === true ? ', phone' : ''}
            </span>
            <em className={x.decision === 'auto' ? 'auto' : ''}>{x.decision === 'auto' ? 'auto' : 'arbiter'}</em>
          </div>
        ))}
      </div>
    </section>
  )
}

function Rooms({ p, kids }: { p: Property; kids: boolean }) {
  const [open, setOpen] = useState<number | null>(null)
  const rooms = kids ? [...p.rooms].sort((a, b) => Number(b.key.cls === 'Family') - Number(a.key.cls === 'Family')) : p.rooms
  return (
    <section className="rooms-float st-rooms a-blur" style={d(1000)} aria-label={`Rooms at ${p.name}`}>
      <h2>
        <span>
          <small>Rooms at</small>
          {p.name}
        </span>
        {kids && <span className="st-pill">Family rooms first</span>}
        <span className="st-count">{p.rooms.length}</span>
      </h2>
      <div className="st-rm-head">
        <span>#</span>
        <span>Room</span>
        <span>Availability</span>
        <span>Best supplier</span>
        <span>Per night</span>
      </div>
      <div className="st-rm-body scroll">
        {rooms.map((g, i) => {
          const s = SUPPLIER_BY_ID[g.best.supplier]
          const isOpen = open === i
          return (
            <div key={i} className={`st-rm ${isOpen ? 'open' : ''}`}>
              <button className="st-rm-row" onClick={() => setOpen(isOpen ? null : i)} aria-expanded={isOpen}>
                <span className="n">
                  <span>{i + 1}</span>
                  <ChevronDown />
                </span>
                <span className="t">
                  <b>{g.label}</b>
                  <em>
                    {g.key.board === 'BB' ? 'Breakfast' : 'Room only'} ·{' '}
                    <span className={g.best.cancelDays === null ? '' : 'ok'}>{g.best.cancelDays === null ? 'Non-refundable' : `Free until ${g.best.cancelDays}d before`}</span>
                  </em>
                </span>
                <span className={`av ${g.best.available ? '' : 'warn'}`}>{g.best.available ? `${g.best.available} left` : 'On request'}</span>
                <span className="sup">
                  <SupplierMark kind={s.mark} tile={s.tile} ink={s.ink} size="22px" />
                  <span>{s.name}</span>
                  {g.offers.length > 1 && <em>+{g.offers.length - 1}</em>}
                </span>
                <b className="pr">{fmtINR(g.best.priceINR)}</b>
              </button>
              {isOpen && (
                <div className="rm-detail">
                  <ul className="reasons">
                    {g.reasons.map((r, k) => (
                      <li key={k} className="fact">
                        <CircleCheck />
                        <span>{r}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="alts">
                    {g.offers.map((o) => {
                      const so = SUPPLIER_BY_ID[o.supplier]
                      return (
                        <div key={o.rec.id} className={`alt ${o === g.best ? 'best' : ''}`}>
                          <span className="alt-raw">
                            "{o.rec.raw}"<small>{so.name}, reliability {reliabilityScore(so)}, {so.payment}</small>
                          </span>
                          <span>{o.available ? `${o.available} left` : 'On request'}</span>
                          <b>{fmtINR(o.priceINR)}</b>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}

function Raw({ p }: { p: Property }) {
  return (
    <section className="rooms-float st-rooms a-blur" style={d(200)} aria-label="The same hotel, as each supplier lists it">
      <h2>
        <span>
          <small>Before OfferGraph</small>
          The same hotel, as each supplier lists it
        </span>
        <span className="st-count">{p.records.length}</span>
      </h2>
      <div className="raw-strip scroll">
        {p.records.map((r, i) => {
          const s = SUPPLIER_BY_ID[r.supplier]
          const im = r.images[0]
          const src = img(im.url, r.supplier)
          return (
            <div key={r.id} className="raw-card a-blur" style={d(240 + i * 60)}>
              <div className="raw-img">
                {src ? <img src={src} alt="" /> : <ImageIcon />}
                <span>
                  {im.w}×{im.h}
                  {im.watermark ? ', watermark' : ''}
                </span>
              </div>
              <div className="raw-top">
                <SupplierMark kind={s.mark} tile={s.tile} ink={s.ink} size="2rem" />
                <span className="raw-sup">
                  {r.name}
                  <small>
                    {s.name}, {r.stars}★, {r.address}
                  </small>
                </span>
              </div>
              <div className="raw-desc">
                {r.rooms.slice(0, 3).map((x) => (
                  <div key={x.id} className="raw-room">
                    <span>{x.raw}</span>
                    <b>{x.priceText}</b>
                  </div>
                ))}
                {r.rooms.length > 3 && <div className="raw-more">+{r.rooms.length - 3} more room offers</div>}
                {!r.lat && (
                  <div className="raw-more">
                    <CircleAlert style={{ width: '1rem', height: '1rem', verticalAlign: '-0.15rem' }} /> No coordinates in this feed
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
