// USD conversion for supplier prices. AED is pegged (3.6725); others use ECB reference rates
// (frankfurter.dev), fetched once and cached in data/raw/fx.json with their date.
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { APP_DIR } from './env'

export interface Fx {
  date: string
  source: string
  perUsd: Record<string, number> // units of currency per 1 USD
}
const FILE = join(APP_DIR, 'data', 'raw', 'fx.json')

export async function loadFx(): Promise<Fx> {
  if (existsSync(FILE)) return JSON.parse(readFileSync(FILE, 'utf8'))
  const r = await fetch('https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR,GBP,SGD,INR,AUD,CAD,CHF,JPY')
  if (!r.ok) throw new Error(`fx ${r.status}`)
  const j = (await r.json()) as { date: string; rates: Record<string, number> }
  const fx: Fx = { date: j.date, source: 'ECB reference rates via frankfurter.dev; AED at the 3.6725 peg', perUsd: { USD: 1, AED: 3.6725, ...j.rates } }
  mkdirSync(join(APP_DIR, 'data', 'raw'), { recursive: true })
  writeFileSync(FILE, JSON.stringify(fx, null, 1))
  return fx
}

export function toUsd(amount: number | null, currency: string, fx: Fx): number | null {
  if (amount === null) return null
  const rate = fx.perUsd[currency]
  return rate ? Math.round((amount / rate) * 100) / 100 : null
}
