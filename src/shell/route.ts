import { useEffect, useState } from 'react'

export type Page = 'home' | 'offers' | 'sightseeing' | 'live' | 'compare' | 'hotels' | 'network' | 'benchmark'

/** Primary destinations (top bar on desktop, bottom bar on mobile). */
export const PRIMARY: { id: Page; label: string; short: string }[] = [
  { id: 'sightseeing', label: 'Dubai catalog', short: 'Dubai' },
  { id: 'benchmark', label: 'Proof', short: 'Proof' },
  { id: 'live', label: 'Live India', short: 'Live' },
]

/** The Singapore pages run on a labelled synthetic feed: grouped as "Demo". */
export const DEMO: { id: Page; label: string; note: string }[] = [
  { id: 'offers', label: 'Offer flow', note: 'Request to ranked offers on a map' },
  { id: 'compare', label: 'Compare variants', note: 'Raw supplier feed vs variants' },
  { id: 'hotels', label: 'Hotels', note: 'Property and room matching' },
  { id: 'network', label: 'Rollout network', note: 'Indian outbound markets' },
]

export const PAGES: { id: Page; label: string }[] = [
  { id: 'home', label: 'Home' },
  ...PRIMARY.map(({ id, label }) => ({ id, label })),
  ...DEMO.map(({ id, label }) => ({ id, label })),
]

export const isDemo = (p: Page) => DEMO.some((d) => d.id === p)

function read(): Page {
  // sub-paths belong to the page: #/sightseeing/burj-khalifa/<product>
  const h = window.location.hash.replace(/^#\/?/, '').split(/[/?]/)[0]
  return (PAGES.find((p) => p.id === h)?.id ?? 'home') as Page
}

export function go(p: Page) {
  window.location.hash = p === 'home' ? '/' : `/${p}`
}

export function usePage(): Page {
  const [p, setP] = useState<Page>(read)
  useEffect(() => {
    const on = () => setP(read())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return p
}
