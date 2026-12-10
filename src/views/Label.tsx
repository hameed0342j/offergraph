// Pair labelling for the matching evaluation (?label). Sign in (name, team code, slot A–D), watch the
// demo once, then label: two real offers side by side, A in blue and B in amber, aligned field by field.
// The model's own answer is never shown, so it cannot sway the labeller. Pick an answer, then Next.
// Answers are queued on the device and retried, so a flaky phone connection never loses one.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { OfferCard } from '../engine/match/card'
import './label.css'

export const LABEL_MODE = new URLSearchParams(location.search).has('label')

type Answer = 'same-variant' | 'same-product' | 'different' | 'cant-tell' | 'other'
type Slot = 'A' | 'B' | 'C' | 'D'
const SLOTS: Slot[] = ['A', 'B', 'C', 'D']
interface Pair {
  id: string
  a: OfferCard
  b: OfferCard
}
interface Saved {
  label: Answer
  note?: string
}
interface Who {
  name?: string
  code?: string
  slot?: Slot
}
interface Status {
  perSlot: number
  overlap: number
  slots: Record<Slot, { name: string; done: number }[]>
}

const CHOICES: { key: string; value: Answer; label: string; hint: string }[] = [
  { key: '1', value: 'same-variant', label: 'Same variant', hint: 'Same product, and the traveller gets the same things' },
  { key: '2', value: 'same-product', label: 'Same product, other variant', hint: 'Same product, but what is included differs' },
  { key: '3', value: 'different', label: 'Different product', hint: 'Another attraction or activity, or another operator’s tour' },
  { key: '4', value: 'cant-tell', label: 'Can’t tell', hint: 'The text is not enough to decide' },
  { key: '5', value: 'other', label: 'Other', hint: 'Something else: say what in a comment' },
]

const SLOT_INFO: Record<Slot, string> = {
  A: 'The 50 shared pairs, then the first half of the rest',
  B: 'The 50 shared pairs, then the second half of the rest',
  C: 'The 50 shared pairs, then a second opinion on B’s half',
  D: 'The 50 shared pairs, then a second opinion on A’s half',
}

const NAME = /^[a-z0-9][a-z0-9 _-]{0,23}$/
const store = {
  get: (): Who => {
    try {
      return JSON.parse(localStorage.getItem('og-label') ?? '{}')
    } catch {
      return {}
    }
  },
  set: (v: Who) => localStorage.setItem('og-label', JSON.stringify(v)),
}
const introSeen = (name: string) => localStorage.getItem(`og-label-intro:${name}`) === '1'
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

export function LabelPage() {
  const [who, setWho] = useState<Who>(store.get)
  const [intro, setIntro] = useState(() => !!who.name && !introSeen(who.name))
  const ready = !!(who.name && who.code && who.slot)
  let body: ReactNode
  if (!ready)
    body = (
      <SignIn
        onDone={(v) => {
          store.set(v)
          setWho(v)
          setIntro(!introSeen(v.name!))
        }}
      />
    )
  else if (intro)
    body = (
      <Intro
        name={who.name!}
        onStart={() => {
          localStorage.setItem(`og-label-intro:${who.name}`, '1')
          setIntro(false)
        }}
      />
    )
  else body = <Queue name={who.name!} code={who.code!} slot={who.slot!} onSignOut={() => setWho({})} />
  return <div className="lb">{body}</div>
}

// ---- sign in: name and team code, then a slot

function SignIn({ onDone }: { onDone: (v: Who) => void }) {
  const prev = store.get()
  const [step, setStep] = useState<1 | 2>(1)
  const [name, setName] = useState(prev.name ?? '')
  const [code, setCode] = useState(prev.code ?? '')
  const [slot, setSlot] = useState<Slot>(prev.slot ?? 'A')
  const [status, setStatus] = useState<Status | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const me = name.trim().toLowerCase()

  const check = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!NAME.test(me)) return setError('Use letters and digits, up to 24 characters (for example: hameed)')
    if (!code.trim()) return setError('Enter the team code you were sent')
    setBusy(true)
    setError(null)
    try {
      const r = await fetch('/api/label?status=1', { headers: { 'x-label-code': code.trim() } })
      const j = await r.json().catch(() => ({}))
      if (r.status === 401) throw new Error('That team code is not right')
      if (!r.ok || j.error) throw new Error(j.error ?? `Error ${r.status}`)
      if (!j.configured) throw new Error('Labelling is not set up on this deployment')
      const s = j as Status
      setStatus(s)
      const mine = SLOTS.find((x) => s.slots[x].some((p) => p.name === me))
      setSlot(mine ?? (prev.name === me ? prev.slot : undefined) ?? SLOTS.find((x) => !s.slots[x].length) ?? 'A')
      setStep(2)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (step === 1 || !status)
    return (
      <form className="lb-card lb-sign" onSubmit={check}>
        <Steps at={1} />
        <h1>Label offer pairs</h1>
        <p>Each pair is two real Dubai listings. You decide whether they sell the same product, and if so the same variant. About 225 pairs each, roughly an hour; every answer is saved as you go, so you can stop and come back.</p>
        <label>
          <span>Your name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={24} autoFocus autoCapitalize="none" autoComplete="nickname" placeholder="e.g. hameed" />
        </label>
        <label>
          <span>Team code</span>
          <input value={code} onChange={(e) => setCode(e.target.value)} type="password" autoComplete="off" />
        </label>
        {error && (
          <p className="lb-error" role="alert">
            {error}
          </p>
        )}
        <button className="lb-go" type="submit" disabled={busy}>
          {busy ? 'Checking…' : 'Continue'}
        </button>
      </form>
    )

  const others = status.slots[slot].filter((p) => p.name !== me)
  return (
    <div className="lb-card lb-sign lb-slots-card">
      <Steps at={2} />
      <h1>Hi {me}, pick your slot</h1>
      <p>Everyone starts with the same 50 pairs, so we can see how often people agree. A and B split the rest between them; C and D give a second opinion on those halves.</p>
      <div className="lb-slots" role="radiogroup" aria-label="Slot">
        {SLOTS.map((s) => {
          const people = status.slots[s]
          return (
            <button key={s} role="radio" aria-checked={slot === s} className={`lb-slot${slot === s ? ' on' : ''}`} onClick={() => setSlot(s)}>
              <b>{s}</b>
              <span>
                <strong>Slot {s}</strong>
                <small>{SLOT_INFO[s]}</small>
                <em>
                  {people.length
                    ? people.map((p) => `${p.name}${p.name === me ? ' (you)' : ''} · ${p.done}/${status.perSlot}`).join(', ')
                    : 'Free'}
                </em>
              </span>
            </button>
          )
        })}
      </div>
      {others.length > 0 && (
        <p className="lb-warn">
          {others.map((p) => p.name).join(' and ')} {others.length > 1 ? 'are' : 'is'} already on {slot}. Two people on one slot label exactly the same pairs; pick a free slot unless you agreed on this.
        </p>
      )}
      <div className="lb-row-btns">
        <button className="lb-ghost" onClick={() => setStep(1)}>
          ← Back
        </button>
        <button className="lb-go" onClick={() => onDone({ name: me, code: code.trim(), slot })}>
          {introSeen(me) ? `Continue as ${slot}` : 'Next: the 90-second demo'}
        </button>
      </div>
    </div>
  )
}

function Steps({ at }: { at: 1 | 2 | 3 }) {
  return (
    <ol className="lb-steps" aria-label={`Step ${at} of 3`}>
      {['Name', 'Slot', 'Demo'].map((s, k) => (
        <li key={s} className={k + 1 === at ? 'on' : k + 1 < at ? 'done' : ''}>
          {s}
        </li>
      ))}
    </ol>
  )
}

// ---- the demo video (first visit, and from the header any time)

const small = () => matchMedia('(max-width: 720px)').matches

function DemoVideo({ onEnded }: { onEnded?: () => void }) {
  const kind = useMemo(() => (small() ? 'mobile' : 'desktop'), [])
  const [failed, setFailed] = useState(false)
  if (failed) return <p className="lb-video-missing">The demo video could not load. The rules below cover the same ground.</p>
  return (
    <div className={`lb-video ${kind}`}>
      <video src={`/label/demo-${kind}.mp4`} poster={`/label/demo-${kind}.jpg`} controls playsInline preload="metadata" onEnded={onEnded} onError={() => setFailed(true)} />
    </div>
  )
}

function Intro({ name, onStart }: { name: string; onStart: () => void }) {
  const [ended, setEnded] = useState(false)
  return (
    <section className="lb-card lb-intro">
      <Steps at={3} />
      <h1>How labelling works, {name}</h1>
      <p>Watch this once before you start: it shows a real pair, what each answer means, and how to move through the pairs.</p>
      <DemoVideo onEnded={() => setEnded(true)} />
      <Rules />
      <button className={`lb-go${ended ? ' pulse' : ''}`} onClick={onStart}>
        Start labelling →
      </button>
    </section>
  )
}

function Rules() {
  return (
    <ul className="lb-rules">
      <li>
        <b>Tickets</b> to one attraction from any seller are the <b>same product</b>. <b>Tours</b> are the same product only when the same operator runs them.
      </li>
      <li>
        <b>Same variant</b> means the traveller gets the same things: level, time slot, transfer, meal, extras, private or shared.
      </li>
      <li>
        <b>Ignore price and cancellation</b>: they are terms of the offer. Two identical tickets at different prices are the same variant.
      </li>
      <li>
        Unsure? Open both listings on Viator from the <b>Source</b> row. Still unsure: <b>Can’t tell</b>.
      </li>
    </ul>
  )
}

// ---- saving: every answer goes to a local queue first, then to the server, with retries

interface Outgoing {
  labeller: string
  slot: Slot
  pairId: string
  label: Answer
  note: string
  ms: number
  at: number
}

function useSaver(name: string, code: string, onError: (m: string) => void) {
  const key = `og-label-pending:${name}`
  const read = useCallback((): Record<string, Outgoing> => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? '{}')
    } catch {
      return {}
    }
  }, [key])
  const write = useCallback((v: Record<string, Outgoing>) => localStorage.setItem(key, JSON.stringify(v)), [key])
  const [waiting, setWaiting] = useState(() => Object.keys(read()).length)
  const [state, setState] = useState<'saved' | 'saving' | 'offline'>('saved')
  const busy = useRef(false)

  const flush = useCallback(async () => {
    if (busy.current) return
    busy.current = true
    try {
      for (;;) {
        const item = Object.values(read())[0]
        if (!item) break
        setState('saving')
        const r = await fetch('/api/label', { method: 'POST', headers: { 'content-type': 'application/json', 'x-label-code': code }, body: JSON.stringify(item) })
        if (r.status === 401) {
          onError('The team code was rejected. Tap your name to sign in again; your answers wait on this device.')
          throw new Error('401')
        }
        if (!r.ok && r.status !== 400) throw new Error(String(r.status))
        if (r.status === 400) onError(`Pair ${item.pairId} was not saved: ${(await r.json().catch(() => ({}))).error ?? 'bad answer'}`)
        const now = read()
        if (now[item.pairId]?.at === item.at) delete now[item.pairId]
        write(now)
        setWaiting(Object.keys(now).length)
      }
      setState('saved')
    } catch {
      setState('offline')
    } finally {
      busy.current = false
      setWaiting(Object.keys(read()).length)
    }
  }, [code, read, write, onError])

  useEffect(() => {
    flush()
    const t = setInterval(() => Object.keys(read()).length && flush(), 8000)
    addEventListener('online', flush)
    return () => {
      clearInterval(t)
      removeEventListener('online', flush)
    }
  }, [flush, read])

  const save = useCallback(
    (o: Omit<Outgoing, 'at'>) => {
      const all = read()
      all[o.pairId] = { ...o, at: Date.now() }
      write(all)
      setWaiting(Object.keys(all).length)
      flush()
    },
    [read, write, flush],
  )
  return { save, waiting, state, pending: read }
}

// ---- the queue

function Queue({ name, code, slot, onSignOut }: { name: string; code: string; slot: Slot; onSignOut: () => void }) {
  const [pairs, setPairs] = useState<Pair[] | null>(null)
  const [answers, setAnswers] = useState<Record<string, Saved>>({})
  const [overlap, setOverlap] = useState(50)
  const [at, setAt] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [choice, setChoice] = useState<Answer | null>(null)
  const [note, setNote] = useState('')
  const [sheet, setSheet] = useState<'rules' | 'demo' | null>(null)
  const shownAt = useRef(performance.now())
  const root = useRef<HTMLDivElement>(null)
  const top = useRef<HTMLElement>(null)
  const saver = useSaver(name, code, setError)

  // the A/B header sticks just under the page header, whose height changes with the screen width
  useEffect(() => {
    const el = top.current
    const lb = el?.closest('.lb') as HTMLElement | null
    if (!el || !lb) return
    const ro = new ResizeObserver(() => lb.style.setProperty('--lb-top', `${el.offsetHeight}px`))
    ro.observe(el)
    return () => ro.disconnect()
  }, [pairs])

  useEffect(() => {
    fetch(`/api/label?labeller=${encodeURIComponent(name)}&slot=${slot}`, { headers: { 'x-label-code': code } })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}))
        if (r.status === 401) throw new Error('That team code is not right')
        if (!r.ok || j.error) throw new Error(j.error ?? `Error ${r.status}`)
        if (!j.configured) throw new Error('Labelling is not set up on this deployment')
        const local = Object.fromEntries(Object.values(saver.pending()).map((o) => [o.pairId, { label: o.label, note: o.note }]))
        const all: Record<string, Saved> = { ...(j.answers ?? {}), ...local }
        setPairs(j.pairs)
        setAnswers(all)
        setOverlap(j.overlap ?? 50)
        const first = (j.pairs as Pair[]).findIndex((p) => !all[p.id])
        setAt(first === -1 ? j.pairs.length : first)
      })
      .catch((e: Error) => setError(e.message))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, slot, code])

  const pair = pairs?.[at]
  useEffect(() => {
    shownAt.current = performance.now()
    const s = pair ? answers[pair.id] : undefined
    setChoice(s?.label ?? null)
    setNote(s?.note ?? '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pair?.id])

  const go = useCallback((k: number) => {
    setAt(k)
    requestAnimationFrame(() => root.current?.closest('.lb')?.scrollTo({ top: 0 }))
  }, [])
  const needComment = choice === 'other' && note.trim().length < 2
  const canNext = !!choice && !needComment

  const next = useCallback(() => {
    if (!pairs || !pair || !choice || needComment) return
    const saved: Saved = { label: choice, note: note.trim() }
    const all = { ...answers, [pair.id]: saved }
    setAnswers(all)
    saver.save({ labeller: name, slot, pairId: pair.id, label: choice, note: note.trim(), ms: Math.round(performance.now() - shownAt.current) })
    const k = pairs.findIndex((p, i) => i > at && !all[p.id])
    go(k === -1 ? pairs.length : k)
  }, [pairs, pair, choice, needComment, note, answers, saver, name, slot, at, go])

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (sheet) return e.key === 'Escape' && setSheet(null)
      const tag = (e.target as HTMLElement).tagName
      if (tag === 'TEXTAREA') {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) next()
        return
      }
      if (e.key === 'Enter' && tag !== 'BUTTON' && tag !== 'A') return next()
      if (tag === 'INPUT') return
      const c = CHOICES.find((c) => c.key === e.key)
      if (c) setChoice(c.value)
      else if (e.key === 'ArrowLeft') go(Math.max(0, at - 1))
      else if (e.key === 'ArrowRight' && pairs) go(Math.min(pairs.length, at + 1))
      else if (e.key === '?') setSheet('rules')
    }
    addEventListener('keydown', on)
    return () => removeEventListener('keydown', on)
  }, [next, go, at, pairs, sheet])

  if (error && !pairs)
    return (
      <div className="lb-card lb-msg">
        <p>{error}</p>
        <button className="lb-go" onClick={onSignOut}>
          Change name, code or slot
        </button>
      </div>
    )
  if (!pairs) return <div className="lb-msg lb-loading">Loading your pairs…</div>
  const done = pairs.filter((p) => answers[p.id]).length
  const doneShared = pairs.slice(0, overlap).filter((p) => answers[p.id]).length
  const saving = saver.state === 'offline' ? `Offline: ${saver.waiting} waiting, retrying` : saver.state === 'saving' || saver.waiting ? 'Saving…' : 'All saved'

  return (
    <div ref={root}>
      <header className="lb-top" ref={top}>
        <div className="lb-top-in">
          <strong className="lb-brand">
            <i aria-hidden="true" />
            Pair labelling
          </strong>
          <span className={`lb-save ${saver.state}`} role="status">
            {saving}
          </span>
          <nav className="lb-top-btns">
            <button onClick={() => setSheet('demo')}>
              <span aria-hidden="true">▶</span> Demo
            </button>
            <button onClick={() => setSheet('rules')}>Rules</button>
            <button className="lb-me" onClick={onSignOut} title="Change name or slot">
              <b>{slot}</b>
              {name}
            </button>
          </nav>
          <div className="lb-prog">
            <div className="lb-progress" role="progressbar" aria-valuemin={0} aria-valuemax={pairs.length} aria-valuenow={done} aria-label="Pairs labelled">
              <i style={{ width: `${(done / pairs.length) * 100}%` }} />
            </div>
            <span className="lb-count">
              <b>{done}</b> / {pairs.length}
              <small> · shared {doneShared}/{overlap}</small>
            </span>
          </div>
        </div>
      </header>
      {error && (
        <p className="lb-error lb-error-bar" role="alert">
          {error}
          <button onClick={() => setError(null)} aria-label="Dismiss">
            ×
          </button>
        </p>
      )}
      {pair ? (
        <main className="lb-main">
          <section className="lb-pair">
            <div className="lb-meta">
              <span>
                Pair <b>{at + 1}</b> of {pairs.length}
              </span>
              {at < overlap && <span className="lb-tag">shared with everyone</span>}
              {answers[pair.id] && <span className="lb-tag done">answered: {CHOICES.find((c) => c.value === answers[pair.id].label)?.label}</span>}
            </div>
            <Compare a={pair.a} b={pair.b} />
          </section>
          <aside className="lb-decide" aria-label="Your answer">
            <h2>Your answer</h2>
            <div className="lb-answer" role="radiogroup" aria-label="Your answer">
              {CHOICES.map((c) => (
                <button key={c.value} role="radio" aria-checked={choice === c.value} className={choice === c.value ? 'on' : ''} onClick={() => setChoice(c.value)}>
                  <i className="lb-dot" aria-hidden="true" />
                  <span>
                    <b>{c.label}</b>
                    <small>{c.hint}</small>
                  </span>
                  <kbd>{c.key}</kbd>
                </button>
              ))}
            </div>
            {choice === 'other' ? (
              <label className="lb-note need">
                <span>
                  Your comment <b>required for Other</b>
                </span>
                <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={500} autoFocus placeholder="What is going on with this pair?" />
              </label>
            ) : (
              <label className="lb-note">
                <span>
                  Note <i>optional</i>
                </span>
                <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Anything worth flagging" />
              </label>
            )}
            <div className="lb-foot">
              <button className="lb-ghost" onClick={() => go(Math.max(0, at - 1))} disabled={at === 0}>
                ← Previous
              </button>
              <button className="lb-ghost" onClick={() => go(Math.min(pairs.length, at + 1))}>
                Skip
              </button>
              <button className="lb-next" onClick={next} disabled={!canNext}>
                Next →
              </button>
            </div>
            <p className="lb-hint">{!choice ? 'Pick an answer, then tap Next.' : needComment ? 'Add a short comment to use Other.' : 'Saved when you tap Next.'}</p>
          </aside>
        </main>
      ) : (
        <div className="lb-card lb-msg">
          <h1>{done === pairs.length ? 'All done. Thank you!' : 'End of the list'}</h1>
          <p>
            {done} of {pairs.length} pairs labelled{done < pairs.length ? `; ${pairs.length - done} skipped` : ''}.
            {saver.waiting > 0 && ` ${saver.waiting} answers are still saving; keep this page open for a moment.`}
          </p>
          {done < pairs.length && (
            <button className="lb-go" onClick={() => go(pairs.findIndex((p) => !answers[p.id]))}>
              Go to the first skipped pair
            </button>
          )}
          <button className="lb-ghost" onClick={() => go(0)}>
            Review from the start
          </button>
        </div>
      )}
      {sheet && (
        <Sheet title={sheet === 'demo' ? 'How labelling works' : 'How to decide'} onClose={() => setSheet(null)}>
          {sheet === 'demo' ? (
            <>
              <DemoVideo />
              <Rules />
            </>
          ) : (
            <Guide />
          )}
        </Sheet>
      )}
    </div>
  )
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="lb-sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="lb-sheet-in">
        <header>
          <h2>{title}</h2>
          <button onClick={onClose} aria-label="Close" autoFocus>
            ×
          </button>
        </header>
        {children}
      </div>
    </div>
  )
}

function Guide() {
  return (
    <div className="lb-guide">
      <section>
        <h3>Same product</h3>
        <p>
          <b>Tickets:</b> any seller’s ticket to the same attraction is the same product (every Burj Khalifa ticket).
        </p>
        <p>
          <b>Tours and experiences:</b> the same activity run by the same operator. Two different operators’ safaris are different products, unless it is plainly one company under two names.
        </p>
      </section>
      <section>
        <h3>Same variant</h3>
        <p>Same product, and a traveller gets the same things: access level (124/125 vs 148), time slot (prime, sunset), transfer (none, one-way, return; shared or private), meal, extra attractions, quad bike or buggy, private vs shared.</p>
        <p>If one side simply doesn’t say (for example transfer) and nothing contradicts, choose same variant only if you’d expect the same; otherwise “can’t tell”.</p>
      </section>
      <section>
        <h3>Ignore</h3>
        <p>Price, cancellation, rating and confirmation are terms of the offer, not the product. Two identical tickets at different prices are the same variant; that’s exactly what we want to find.</p>
      </section>
      <section>
        <h3>Can’t tell and Other</h3>
        <p>Use the Source row to open both listings on Viator. If it is still unclear, choose “can’t tell”. If something else is off (a broken listing, a gift card, two offers that cannot be compared at all), choose “Other” and say what in the comment.</p>
        <p className="lb-keys">Keyboard: 1–5 pick an answer, Enter = Next, ← → move, ? opens this.</p>
      </section>
    </div>
  )
}

// ---- the two offers, aligned field by field

const TERMS = new Set(['Price', 'Cancellation'])

function Compare({ a, b }: { a: OfferCard; b: OfferCard }) {
  const money = (c: OfferCard) => (c.price === null ? null : `${c.price} ${c.currency}${c.priceBasis === 'group' ? ` per group${c.groupSize ? ` of up to ${c.groupSize}` : ''}` : ''}`)
  const rows: [string, string | null, string | null][] = [
    ['Operator', a.operator, b.operator],
    ['Title', a.title, b.title],
    ['Option', a.option, b.option],
    ['Duration', a.duration, b.duration],
    ['Pickup', a.pickup, b.pickup],
    ['Price', money(a), money(b)],
    ['Cancellation', a.cancellation, b.cancellation],
  ]
  return (
    <div className="lb-cmp">
      <div className="lb-row lb-head">
        <span className="lb-k" />
        <span className="lb-side a">
          <b>A</b>Offer A
        </span>
        <span className="lb-side b">
          <b>B</b>Offer B
        </span>
      </div>
      {rows.map(([k, x, y]) => {
        const same = norm(x ?? '') === norm(y ?? '')
        const term = TERMS.has(k)
        return (
          <div key={k} className={`lb-row${same ? '' : ' diff'}${term ? ' terms' : ''}`}>
            <span className="lb-k">
              {k}
              {term ? <small>offer term · ignore</small> : <Tag same={same} />}
            </span>
            <span className="lb-v a">{x ?? <em>not stated</em>}</span>
            <span className="lb-v b">{y ?? <em>not stated</em>}</span>
          </div>
        )
      })}
      <List k="Includes" a={a.inclusions} b={b.inclusions} />
      <List k="Excludes" a={a.exclusions} b={b.exclusions} />
      <div className="lb-row lb-src">
        <span className="lb-k">
          Source
          <small>check the original</small>
        </span>
        <Source side="a" card={a} />
        <Source side="b" card={b} />
      </div>
    </div>
  )
}

function Tag({ same }: { same: boolean }) {
  return <small className={same ? 'lb-same' : 'lb-differs'}>{same ? 'same' : 'differs'}</small>
}

function List({ k, a, b }: { k: string; a: string[]; b: string[] }) {
  const na = new Set(a.map(norm))
  const nb = new Set(b.map(norm))
  const same = na.size === nb.size && [...na].every((x) => nb.has(x))
  const item = (t: string, other: Set<string>) => (
    <li key={t} className={other.has(norm(t)) ? 'both' : 'only'}>
      {t}
    </li>
  )
  return (
    <div className={`lb-row lb-list${same ? '' : ' diff'}`}>
      <span className="lb-k">
        {k}
        {same ? <Tag same /> : <small>bright = only on this side</small>}
      </span>
      <span className="lb-v a">{a.length ? <ul>{a.map((t) => item(t, nb))}</ul> : <em>none stated</em>}</span>
      <span className="lb-v b">{b.length ? <ul>{b.map((t) => item(t, na))}</ul> : <em>none stated</em>}</span>
    </div>
  )
}

function Source({ side, card }: { side: 'a' | 'b'; card: OfferCard }) {
  if (!card.url)
    return (
      <span className={`lb-v ${side}`}>
        <em>no link</em>
      </span>
    )
  return (
    <span className={`lb-v ${side}`}>
      <a className={`lb-link ${side}`} href={card.url} target="_blank" rel="noopener noreferrer">
        Open {side.toUpperCase()} on Viator <span aria-hidden="true">↗</span>
      </a>
      {card.option && <small className="lb-src-hint">Then look for the option “{card.option}”.</small>}
    </span>
  )
}
