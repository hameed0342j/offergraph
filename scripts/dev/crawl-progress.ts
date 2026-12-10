// How far the Viator Dubai detail crawl has got (stage 2 targets vs cached details).
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { APP_DIR } from '../lib/env'
import { poisIn, TARGET_POIS } from '../../src/data/dubai/poi'
const RAW = join(APP_DIR, 'data', 'raw', 'viator')
const titles = new Map<string, string>()
for (const f of readdirSync(join(RAW, 'search'))) for (const p of JSON.parse(readFileSync(join(RAW, 'search', f), 'utf8')).products ?? []) titles.set(p.productCode, p.title)
const targets = [...titles].filter(([, t]) => poisIn(t).some((p) => TARGET_POIS.includes(p.id)))
const done = targets.filter(([c]) => existsSync(join(RAW, 'products', `${c}.json`))).length
console.log(`search: ${titles.size} products; targets ${targets.length}; details cached ${done} (${((done / targets.length) * 100).toFixed(0)}%)`)
