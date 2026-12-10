// Dubai sightseeing flow in a real browser: listing -> product -> variant offers -> live recheck ->
// evidence -> "as sellers list them" -> why-grouped drawer, then mobile overflow. Screenshots to outDir.
// Run: node scripts/dev/sightseeing-flow.mjs [baseUrl] [outDir]
import puppeteer from 'puppeteer-core'
const base = process.argv[2] ?? 'http://localhost:5173'
const out = process.argv[3] ?? '.'
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true })
const errors = []
async function page(w, h, mobile = false) {
  const p = await browser.newPage()
  await p.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile })
  p.on('pageerror', (e) => errors.push(`pageerror ${e.message}`))
  p.on('console', (m) => m.type() === 'error' && errors.push(`console ${m.text()}`))
  return p
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const text = (p, sel) => p.$eval(sel, (e) => e.textContent?.trim() ?? '')

const p = await page(1440, 810)
await p.goto(`${base}/#/sightseeing/burj-khalifa`, { waitUntil: 'networkidle2' })
await p.waitForSelector('.ss-card:not(.skeleton)', { timeout: 30000 })
await wait(1500)
await p.screenshot({ path: `${out}/ss-listing.png` })
console.log('cards', await p.$$eval('.ss-card:not(.skeleton)', (x) => x.length), '|', await text(p, '.ss-before-after'))
console.log('stats', (await p.$$eval('.ss-stats div', (x) => x.map((e) => e.textContent))).join(' / '))

await p.click('.ss-card-hit')
await p.waitForSelector('.ss-variant', { timeout: 30000 })
await wait(800)
console.log('product', await text(p, '.ss-head h2'), '| variants shown', await p.$$eval('.ss-variant', (x) => x.length))
console.log('first variant', await text(p, '.ss-variant-head'), '| cheapest badge rows', await p.$$eval('tr.cheapest', (x) => x.length))
await p.screenshot({ path: `${out}/ss-product.png` })

// live recheck on the open variant
await p.click('.ss-variant.open .ss-live')
await p.waitForSelector('.ss-variant.open .ss-live-note', { timeout: 30000 })
console.log('live', await text(p, '.ss-variant.open .ss-live-note'), '| tags', (await p.$$eval('.ss-variant.open .ss-lv', (x) => x.map((e) => e.textContent))).slice(0, 4).join(', '))

// evidence for the first offer
await p.click('.ss-variant.open .ss-evidence-btn')
await p.waitForSelector('.ss-evidence', { timeout: 5000 })
console.log('evidence', (await text(p, '.ss-evidence ul')).slice(0, 200))
await p.screenshot({ path: `${out}/ss-offers.png` })

// filters
const filters = await p.$$('.ss-filters button')
if (filters.length > 2) {
  await filters[2].click()
  await wait(300)
  console.log('after level filter: variants', await p.$$eval('.ss-variant', (x) => x.length))
}

// before view
await p.click('.ss-modes button:nth-child(2)')
await p.waitForSelector('.ss-listed li', { timeout: 5000 })
console.log('listed rows', await p.$$eval('.ss-listed li', (x) => x.length), '|', (await text(p, '.ss-listed .ss-banner')).slice(0, 160))
await p.screenshot({ path: `${out}/ss-listed.png` })

// why drawer
await p.click('.ss-why-btn')
await p.waitForSelector('.ss-drawer', { timeout: 5000 })
await wait(400)
console.log('drawer', (await text(p, '.ss-drawer p')).slice(0, 160))
await p.screenshot({ path: `${out}/ss-why.png` })
await p.keyboard.press('Escape')

// an experience with merged listings (decisions in the drawer)
await p.goto(`${base}/#/sightseeing/desert-safari`, { waitUntil: 'networkidle2' })
await p.waitForSelector('.ss-card:not(.skeleton)', { timeout: 30000 })
const merged = await p.$$('.ss-card-tag')
console.log('desert-safari cards with merged listings', merged.length)
if (merged.length) {
  const card = await merged[0].evaluateHandle((e) => e.closest('.ss-card-hit'))
  await card.click()
  await p.waitForSelector('.ss-why-btn', { timeout: 30000 })
  await p.click('.ss-why-btn')
  await p.waitForSelector('.ss-drawer', { timeout: 5000 })
  console.log('decisions', await p.$$eval('.ss-links li', (x) => x.length), '|', (await p.$$eval('.ss-stage', (x) => x.map((e) => e.textContent))).slice(0, 5).join(', '))
  await p.screenshot({ path: `${out}/ss-why-merged.png` })
}

// mobile
const m = await page(390, 844, true)
await m.goto(`${base}/#/sightseeing/burj-khalifa`, { waitUntil: 'networkidle2' })
await m.waitForSelector('.ss-card:not(.skeleton)', { timeout: 30000 })
await m.click('.ss-card-hit')
await m.waitForSelector('.ss-variant', { timeout: 30000 })
await wait(800)
const overflow = await m.evaluate(() => [...document.querySelectorAll('.ss *')].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1).map((e) => e.className).slice(0, 5))
console.log('mobile overflow', overflow.length ? overflow : 'none')
await m.screenshot({ path: `${out}/ss-mobile.png` })

console.log('errors', errors.length ? errors : 'none')
await browser.close()
