// Screenshot the Benchmark page (real-data tab) at desktop and mobile widths; report page errors.
// Run: node scripts/dev/bench-shot.mjs [baseUrl] [outDir]
import puppeteer from 'puppeteer-core'
const base = process.argv[2] ?? 'http://localhost:5173'
const out = process.argv[3] ?? '.'
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true })
const errors = []
for (const [w, h, name] of [[1440, 900, 'desktop'], [390, 844, 'mobile']]) {
  const p = await browser.newPage()
  await p.setViewport({ width: w, height: h, isMobile: w < 500 })
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await p.goto(`${base}/#/benchmark`, { waitUntil: 'networkidle2' })
  await p.waitForSelector('.rb-table', { timeout: 20000 })
  await new Promise((r) => setTimeout(r, 2500))
  await p.screenshot({ path: `${out}/bench-${name}.png`, fullPage: false })
  const overflow = await p.evaluate(() => [...document.querySelectorAll('.rb *')].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1 && !e.closest('.rb-scroll')).map((e) => e.className).slice(0, 6))
  console.log(name, 'panels', await p.$$eval('.rb .panel', (x) => x.length), 'overflow', overflow)
}
console.log('errors', errors.length ? errors : 'none')
await browser.close()
