// Pair labelling for the matching evaluation (?label). Two offers side by side, aligned field by field;
// the model's own answer is never shown, so it cannot sway the labeller. Keys 1-4 answer, arrows move.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { OfferCard } from '../engine/match/card'
import './label.css'

export const LABEL_MODE = new URLSearchParams(location.search).has('label')

type Answer = 'same-variant' | 'same-product' | 'different' | 'cant-tell'
interface Pair {
  id: string
  a: OfferCard
  b: OfferCard
}
interface Saved {
  label: Answer
  note?: string
}

const CHOICES: { key: string; value: Answer; label: string; hint: string }[] = [
  { key: '1', value: 'same-variant', label: 'Same variant', hint: 'Same product, same inclusions' },
  { key: '2', value: 'same-product', label: 'Same product, other variant', hint: 'Inclusions differ' },
  { key: '3', value: 'different', label: 'Different product', hint: 'Other activity or operator' },
  { key: '4', value: 'cant-tell', label: "Can't tell", hint: 'Text is not enough' },
]

const store = {
  get: () => JSON.parse(localStorage.getItem('og-label') ?? '{}') as { name?: string; code?: string; slot?: 'A' | 'B' },
  set: (v: { name: string; code: string; slot: 'A' | 'B' }) => localStorage.setItem('og-label', JSON.stringify(v)),
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

export function LabelPage() {
  const [who, setWho] = useState(store.get)
  const ready = !!(who.name && who.code && who.slot)
  return <div className="lb">{ready ? <Queue name={who.name!} code={who.code!} slot={who.slot!} onSignOut={() => setWho({})} /> : <SignIn onDone={(v) => (store.set(v), setWho(v))} />}</div>
}

function SignIn({ onDone }: { onDone: (v: { name: string; code: string; slot: 'A' | 'B' }) => void }) {
  const prev = store.get()
  const [name, setName] = useState(prev.name ?? '')
  const [code, setCode] = useState(prev.code ?? '')
  const [slot, setSlot] = useState<'A' | 'B'>(prev.slot ?? 'A')
  return (
    <form
      className="lb-sign"
      onSubmit={(e) => {
        e.preventDefault()
        if (name.trim() && code.trim()) onDone({ name: name.trim().toLowerCase(), code: code.trim(), slot })
      }}
    >
      <h1>Label offer pairs</h1>
      <p>Each pair is two real Dubai listings. Decide if they sell the same product, and if so the same variant. About 225 pairs each, roughly an hour; progress is saved after every answer.</p>
      <label>
        Your name
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={24} autoFocus placeholder="e.g. hameed" />
      </label>
      <label>
        Team code
        <input value={code} onChange={(e) => setCode(e.target.value)} type="password" autoComplete="off" />
      </label>
      <fieldset>
        <legend>Your half</legend>
        {(['A', 'B'] as const).map((s) => (
          <button type="button" key={s} className={slot === s ? 'on' : ''} onClick={() => setSlot(s)}>
            Labeller {s}
          </button>
        ))}
      </fieldset>
      <p className="lb-small">Two people take A and B. The first 50 pairs are the same for both, so we can measure how often people agree.</p>
      <button className="lb-go" type="submit">
        Start
      </button>
    </form>
  )
}

function Queue({ name, code, slot, onSignOut }: { name: string; code: string; slot: 'A' | 'B'; onSignOut: () => void }) {
  const [pairs, setPairs] = useState<Pair[] | null>(null)
  const [answers, setAnswers] = useState<Record<string, Saved>>({})
  const [overlap, setOverlap] = useState(50)
  const [at, setAt] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [guide, setGuide] = useState(false)
  const shownAt = useRef(performance.now())
  const headers = useMemo(() => ({ 'content-type': 'application/json', 'x-label-code': code }), [code])

  useEffect(() => {
    fetch(`/api/label?labeller=${encodeURIComponent(name)}&slot=${slot}`, { headers })
      .then(async (r) => {
        const j = await r.json()
        if (!r.ok || j.error) throw new Error(j.error ?? `Error ${r.status}`)
        if (!j.configured) throw new Error('Labelling is not set up on this deployment')
        setPairs(j.pairs)
        setAnswers(j.answers ?? {})
        setOverlap(j.overlap ?? 50)
        const first = (j.pairs as Pair[]).findIndex((p) => !j.answers?.[p.id])
        setAt(first === -1 ? j.pairs.length : first)
        setGuide(Object.keys(j.answers ?? {}).length === 0)
      })
      .catch((e: Error) => setError(e.message))
  }, [name, slot, headers])

  const pair = pairs?.[at]
  useEffect(() => {
    shownAt.current = performance.now()
    setNote(pair ? answers[pair.id]?.note ?? '' : '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pair?.id])

  const answer = useCallback(
    (label: Answer) => {
      if (!pairs || !pair) return
      const ms = performance.now() - shownAt.current
      setAnswers((s) => ({ ...s, [pair.id]: { label, note } }))
      fetch('/api/label', { method: 'POST', headers, body: JSON.stringify({ labeller: name, slot, pairId: pair.id, label, note, ms }) })
        .then(async (r) => {
          if (!r.ok) throw new Error((await r.json()).error ?? `Error ${r.status}`)
        })
        .catch((e: Error) => setError(`Not saved: ${e.message}`))
      const next = pairs.findIndex((p, k) => k > at && !answers[p.id])
      setAt(next === -1 ? pairs.length : next)
    },
    [pairs, pair, note, headers, name, slot, at, answers],
  )

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'TEXTAREA' || (e.target as HTMLElement).tagName === 'INPUT') return
      const c = CHOICES.find((c) => c.key === e.key)
      if (c) answer(c.value)
      else if (e.key === 'ArrowLeft') setAt((v) => Math.max(0, v - 1))
      else if (e.key === 'ArrowRight' && pairs) setAt((v) => Math.min(pairs.length, v + 1))
      else if (e.key === '?') setGuide((g) => !g)
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [answer, pairs])

  if (error && !pairs)
    return (
      <div className="lb-msg">
        <p>{error}</p>
        <button onClick={onSignOut}>Change name or code</button>
      </div>
    )
  if (!pairs) return <div className="lb-msg">Loading pairs…</div>
  const done = Object.keys(answers).filter((id) => pairs.some((p) => p.id === id)).length
  const doneOverlap = pairs.slice(0, overlap).filter((p) => answers[p.id]).length

  return (
    <>
      <header className="lb-top">
        <strong>Pair labelling</strong>
        <div className="lb-progress" aria-label={`${done} of ${pairs.length} labelled`}>
          <i style={{ width: `${(done / pairs.length) * 100}%` }} />
        </div>
        <span className="lb-count">
          {done} / {pairs.length}
          <small>
            {' '}
            · shared {doneOverlap}/{overlap}
          </small>
        </span>
        <button onClick={() => setGuide((g) => !g)} aria-expanded={guide}>
          How to decide
        </button>
        <button onClick={onSignOut}>
          {name} · {slot}
        </button>
      </header>
      {error && (
        <p className="lb-error" role="alert">
          {error}{' '}
          <button onClick={() => setError(null)} aria-label="Dismiss">
            ×
          </button>
        </p>
      )}
      {guide && <Guide />}
      {pair ? (
        <main className="lb-main">
          <div className="lb-meta">
            Pair {at + 1} of {pairs.length}
            {at < overlap && <span className="lb-tag">shared</span>}
            {answers[pair.id] && <span className="lb-tag">answered: {CHOICES.find((c) => c.value === answers[pair.id].label)?.label}</span>}
          </div>
          <Compare a={pair.a} b={pair.b} />
          <div className="lb-answer">
            {CHOICES.map((c) => (
              <button key={c.value} className={answers[pair.id]?.label === c.value ? 'on' : ''} onClick={() => answer(c.value)}>
                <kbd>{c.key}</kbd>
                <span>{c.label}</span>
                <small>{c.hint}</small>
              </button>
            ))}
          </div>
          <div className="lb-foot">
            <button onClick={() => setAt((v) => Math.max(0, v - 1))} disabled={at === 0}>
              ← Previous
            </button>
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional note (saved with your answer)" maxLength={300} />
            <button onClick={() => setAt((v) => Math.min(pairs.length, v + 1))}>Skip →</button>
          </div>
        </main>
      ) : (
        <div className="lb-msg">
          <p>
            All {pairs.length} pairs labelled. Thank you{done < pairs.length ? `, though ${pairs.length - done} were skipped` : ''}.
          </p>
          {done < pairs.length && <button onClick={() => setAt(pairs.findIndex((p) => !answers[p.id]))}>Go to the first skipped pair</button>}
        </div>
      )}
    </>
  )
}

function Guide() {
  return (
    <aside className="lb-guide">
      <div>
        <h2>Same product</h2>
        <p>
          <b>Tickets:</b> any seller's ticket to the same attraction is the same product (every Burj Khalifa ticket).
        </p>
        <p>
          <b>Tours and experiences:</b> the same activity run by the same operator. Two different operators' safaris are different products, unless it is plainly one company under two names.
        </p>
      </div>
      <div>
        <h2>Same variant</h2>
        <p>Same product and a traveller gets the same things: access level (124/125 vs 148), time slot (prime, sunset), transfer (none, one-way, return; shared or private), meal, extra attractions, quad bike or buggy, private vs shared.</p>
        <p>If one side simply doesn't say (for example transfer), and nothing contradicts, choose same variant only if you'd expect the same; otherwise "can't tell".</p>
      </div>
      <div>
        <h2>Ignore</h2>
        <p>Price, cancellation, rating and confirmation are terms of the offer, not the product. Two identical tickets at different prices are the same variant; that's exactly what we want to find.</p>
      </div>
    </aside>
  )
}

const TERMS = new Set(['Price', 'Cancellation'])

function Compare({ a, b }: { a: OfferCard; b: OfferCard }) {
  const rows: [string, string | null, string | null][] = [
    ['Operator', a.operator, b.operator],
    ['Title', a.title, b.title],
    ['Option', a.option, b.option],
    ['Duration', a.duration, b.duration],
    ['Pickup', a.pickup, b.pickup],
    ['Price', a.price === null ? null : `${a.price} ${a.currency}`, b.price === null ? null : `${b.price} ${b.currency}`],
    ['Cancellation', a.cancellation, b.cancellation],
  ]
  return (
    <div className="lb-cmp">
      <div className="lb-row lb-head">
        <span />
        <span>A</span>
        <span>B</span>
      </div>
      {rows.map(([k, x, y]) => {
        const differs = norm(x ?? '') !== norm(y ?? '')
        return (
          <div key={k} className={`lb-row${differs ? ' diff' : ''}${TERMS.has(k) ? ' terms' : ''}`}>
            <span>
              {k}
              {TERMS.has(k) && <small>offer term, ignore</small>}
            </span>
            <span>{x ?? <em>not stated</em>}</span>
            <span>{y ?? <em>not stated</em>}</span>
          </div>
        )
      })}
      <List k="Includes" a={a.inclusions} b={b.inclusions} />
      <List k="Excludes" a={a.exclusions} b={b.exclusions} />
    </div>
  )
}

function List({ k, a, b }: { k: string; a: string[]; b: string[] }) {
  const na = new Set(a.map(norm))
  const nb = new Set(b.map(norm))
  const item = (t: string, other: Set<string>) => (
    <li key={t} className={other.has(norm(t)) ? '' : 'only'}>
      {t}
    </li>
  )
  return (
    <div className="lb-row lb-list">
      <span>
        {k}
        <small>highlighted: only on one side</small>
      </span>
      <ul>{a.length ? a.map((t) => item(t, nb)) : <em>none stated</em>}</ul>
      <ul>{b.length ? b.map((t) => item(t, na)) : <em>none stated</em>}</ul>
    </div>
  )
}
