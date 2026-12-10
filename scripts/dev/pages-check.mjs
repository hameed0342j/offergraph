// Visit every page of a deployment and report console errors, page errors and failed requests.
// Run: node scripts/dev/pages-check.mjs [baseUrl]
import puppeteer from 'puppeteer-core'
const base = process.argv[2] ?? 'https://offergraph-ecru.vercel.app'
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true })
const pages = ['', 'sightseeing', 'live', 'compare', 'hotels', 'network', 'benchmark']
for (const pg of pages) {
  const p = await browser.newPage()
  await p.setViewport({ width: 1440, height: 900 })
  const problems = []
  p.on('console', (m) => m.type() === 'error' && problems.push(m.text().slice(0, 160)))
  p.on('pageerror', (e) => problems.push('pageerror: ' + e.message))
  p.on('response', (r) => r.status() >= 400 && problems.push(`http ${r.status()} ${r.url().slice(0, 100)}`))
  await p.goto(`${base}/#/${pg}`, { waitUntil: 'networkidle2', timeout: 60000 })
  await new Promise((r) => setTimeout(r, 3500))
  const nav = await p.$eval('.pill-btn.on', (e) => e.textContent).catch(() => '?')
  console.log(`#/${pg || '(offers)'} active=${nav} problems=${problems.length ? JSON.stringify(problems) : 'none'}`)
  await p.close()
}
await browser.close()
