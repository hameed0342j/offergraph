// Screenshots of every labelling screen on a phone and a desktop, with the API mocked (label-mock.mjs).
// Reports console errors, horizontal overflow, and the answers the page POSTed.
// Run: node scripts/dev/label-shots.mjs [baseUrl] [outDir]
import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'
import { CHROME, demoQueue, demoStatus, mockLabelApi } from './label-mock.mjs'

const base = process.argv[2] ?? 'http://localhost:5173'
const out = process.argv[3] ?? 'label-shots'
mkdirSync(out, { recursive: true })
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

for (const [kind, vp] of [
  ['mobile', { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
  ['desktop', { width: 1440, height: 900, deviceScaleFactor: 1 }],
]) {
  const page = await browser.newPage()
  await page.setViewport(vp)
  const errors = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 160)))
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
  const posted = await mockLabelApi(page, { pairs: demoQueue(), status: demoStatus })
  await page.evaluateOnNewDocument(() => localStorage.clear())
  await page.goto(`${base}/?label`, { waitUntil: 'networkidle2' })
  const shot = (n) => page.screenshot({ path: `${out}/${kind}-${n}.png` })
  const overflow = () => page.evaluate(() => [...document.querySelectorAll('.lb *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.className || e.tagName).slice(0, 5))

  await page.type('input[autocomplete=nickname]', 'Tester')
  await page.type('input[type=password]', 'demo-code')
  await shot('1-name')
  await page.click('.lb-go')
  await page.waitForSelector('.lb-slots')
  await page.click('.lb-slot:nth-child(2)')
  await shot('2-slot-taken')
  await page.click('.lb-slot:nth-child(3)')
  await shot('3-slot')
  await page.click('.lb-row-btns .lb-go')
  await page.waitForSelector('.lb-intro')
  await sleep(300)
  await shot('4-intro')
  await page.click('.lb-intro .lb-go')
  await page.waitForSelector('.lb-cmp')
  await sleep(300)
  await shot('5-pair')
  const o1 = await overflow()
  // scroll down to the source row and the answers
  await page.evaluate(() => document.querySelector('.lb-src').scrollIntoView({ block: 'start' }))
  await sleep(200)
  await shot('6-source')
  await page.click('.lb-answer button:nth-child(5)')
  const nextDisabled = await page.$eval('.lb-next', (b) => b.disabled)
  await page.type('.lb-note textarea', 'Option A looks like a gift voucher')
  await page.evaluate(() => document.querySelector('.lb-decide').scrollIntoView({ block: 'end' }))
  await sleep(200)
  await shot('7-other')
  await page.click('.lb-next')
  await sleep(300)
  const meta1 = await page.$eval('.lb-meta', (e) => e.textContent)
  const scrollTop = await page.$eval('.lb', (e) => e.scrollTop)
  await page.click('.lb-answer button:nth-child(1)')
  await page.click('.lb-next')
  await sleep(200)
  await page.click('.lb-foot .lb-ghost:first-child')
  await sleep(200)
  const back = await page.$eval('.lb-answer button.on', (e) => e.textContent).catch(() => 'none')
  // sticky A/B header while scrolled
  await page.evaluate(() => document.querySelector('.lb').scrollTo({ top: 420 }))
  await sleep(200)
  await shot('8-sticky')
  const sticky = await page.evaluate(() => Math.round(document.querySelector('.lb-head').getBoundingClientRect().top - document.querySelector('.lb-top').getBoundingClientRect().bottom))
  await page.click('.lb-top-btns button:nth-child(2)')
  await sleep(300)
  await shot('9-rules')
  await page.keyboard.press('Escape')
  await page.click('.lb-top-btns button:nth-child(1)')
  await sleep(300)
  await shot('10-demo')
  console.log(`${kind}: overflow ${JSON.stringify(o1)} | next disabled before comment: ${nextDisabled} | after Next: "${meta1}" scrollTop ${scrollTop} | back shows: ${back} | A/B header gap under top bar: ${sticky}px`)
  console.log(`${kind}: posted ${JSON.stringify(posted.map((p) => [p.pairId, p.slot, p.label, p.note]))} | errors ${errors.length ? JSON.stringify(errors) : 'none'}`)
  await page.close()
}
await browser.close()
