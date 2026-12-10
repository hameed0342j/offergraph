// Record the labelling demo video from the real label page. The app runs in an iframe inside a "stage"
// (a phone frame or a browser window) with captions and a tap marker around it; Puppeteer drives it
// through four real demo pairs served by request interception (label-mock.mjs): no Redis, no team code.
// Output: public/label/demo-<mobile|desktop>.mp4 and .jpg (gitignored: the video shows supplier content).
// Run (dev server up): node scripts/dev/label-demo-video.mjs <mobile|desktop> [baseUrl]
import puppeteer from 'puppeteer-core'
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import { CHROME, demoQueue, demoStatus, mockLabelApi } from './label-mock.mjs'

const kind = process.argv[2] === 'desktop' ? 'desktop' : 'mobile'
const base = process.argv[3] ?? 'http://localhost:5173'
const OUT = 'public/label'
mkdirSync(OUT, { recursive: true })
const mobile = kind === 'mobile'

// stage geometry in CSS px; recorded at deviceScaleFactor 2 (mobile, 1080x1920) or 1.5 (desktop, 1920x1200)
const vp = mobile ? { width: 540, height: 960, deviceScaleFactor: 2 } : { width: 1440, height: 900, deviceScaleFactor: 4 / 3 }
const dev = mobile ? { x: 87, y: 26, w: 366, h: 720 } : { x: 40, y: 16, w: 1360, h: 748 }
const capTop = mobile ? 768 : 788

const stage = `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;height:100%;overflow:hidden;color:#f3f4f1;font-family:'Segoe UI Variable Display','Segoe UI',system-ui,sans-serif;-webkit-font-smoothing:antialiased}
body{background:radial-gradient(520px 420px at 0% 0%,rgba(108,184,255,.16),transparent 70%),radial-gradient(520px 420px at 100% 6%,rgba(245,183,78,.13),transparent 70%),#040504}
.dev{position:absolute;left:${dev.x}px;top:${dev.y}px;width:${dev.w}px;height:${dev.h}px;box-sizing:border-box;background:#121512;
  ${mobile ? 'padding:6px;border-radius:38px;' : 'padding:30px 0 0;border-radius:14px;'}box-shadow:0 0 0 1px rgba(255,255,255,.12),0 30px 90px rgba(0,0,0,.7);overflow:hidden}
.dev iframe{display:block;width:100%;height:100%;border:0;background:#040504;${mobile ? 'border-radius:32px;' : ''}}
.bar{position:absolute;top:0;left:0;right:0;height:30px;display:flex;align-items:center;gap:7px;padding:0 14px}
.bar i{width:10px;height:10px;border-radius:50%;background:#3a3d3a}.bar span{margin:0 auto;font-size:12px;color:#8a8d88;background:#1c1f1c;padding:3px 40px;border-radius:7px}
.cap{position:absolute;left:${mobile ? 30 : 180}px;right:${mobile ? 30 : 180}px;top:${capTop}px;text-align:center;transition:opacity .35s,transform .35s}
.cap.out{opacity:0;transform:translateY(6px)}
.k{font-size:${mobile ? 12 : 12.5}px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#deff47;margin-bottom:${mobile ? 9 : 8}px}
.t{font-size:${mobile ? 21 : 23}px;line-height:1.36;font-weight:500;text-wrap:balance}
.t b{color:#deff47;font-weight:600}.t .a{color:#6cb8ff;font-weight:600}.t .b{color:#f5b74e;font-weight:600}
.f{position:absolute;left:50%;top:50%;width:38px;height:38px;margin:-19px 0 0 -19px;border-radius:50%;background:rgba(255,255,255,.3);border:2px solid rgba(255,255,255,.92);
  box-shadow:0 6px 18px rgba(0,0,0,.45);opacity:0;pointer-events:none;z-index:10;transition:left .65s cubic-bezier(.22,1,.36,1),top .65s cubic-bezier(.22,1,.36,1),opacity .3s,transform .15s}
.f.on{opacity:1}.f.down{transform:scale(.82)}
.r{position:absolute;width:38px;height:38px;margin:-19px 0 0 -19px;border-radius:50%;border:3px solid #deff47;pointer-events:none;z-index:9;animation:r .65s ease-out forwards}
@keyframes r{to{transform:scale(2.3);opacity:0}}
.card{position:absolute;inset:0;z-index:20;display:grid;place-content:center;text-align:center;gap:14px;padding:40px;background:rgba(4,5,4,.9);backdrop-filter:blur(6px);transition:opacity .6s}
.card.out{opacity:0;pointer-events:none}
.card h1{margin:0;font-size:${mobile ? 36 : 46}px;letter-spacing:-.02em;line-height:1.1}
.card p{margin:0;font-size:${mobile ? 19 : 21}px;color:#a9aca6}
.card .sw{display:flex;gap:10px;justify-content:center;margin-bottom:6px}.card .sw i{width:46px;height:46px;border-radius:12px;display:grid;place-items:center;font-style:normal;font-weight:700;font-size:22px}
.brand{position:absolute;bottom:${mobile ? 16 : 14}px;left:0;right:0;text-align:center;font-size:12px;color:#5d605b;letter-spacing:.06em}
</style></head><body>
<div class="dev">${mobile ? '' : '<div class="bar"><i></i><i></i><i></i><span>offergraph-ecru.vercel.app/?label</span></div>'}<iframe src="/?label"></iframe></div>
<div class="cap out"><div class="k"></div><div class="t"></div></div>
<div class="f"></div>
<div class="card"><div class="sw"><i style="background:#6cb8ff;color:#04101d">A</i><i style="background:#f5b74e;color:#1c1102">B</i></div><h1>How to label offer pairs</h1><p>Real Dubai listings · about 90 seconds</p></div>
${mobile ? '<div class="brand">OfferGraph · pair labelling</div>' : ''}
</body></html>`

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--hide-scrollbars'] })
const page = await browser.newPage()
await page.setViewport(vp)
// the stage is served from the app's own origin, so the iframe is same-origin and shares the interception
await mockLabelApi(page, { pairs: demoQueue(), status: demoStatus, pages: { '/__demo-stage': stage } })
await page.evaluateOnNewDocument(() => {
  if (location.pathname === '/__demo-stage') return
  localStorage.setItem('og-label', JSON.stringify({ name: 'demo', code: 'demo', slot: 'A' }))
  localStorage.setItem('og-label-intro:demo', '1')
  localStorage.removeItem('og-label-pending:demo')
})
await page.goto(`${base}/__demo-stage`, { waitUntil: 'load' })
const frame = await (await page.waitForSelector('iframe')).contentFrame()
await frame.waitForSelector('.lb-cmp', { timeout: 30000 })
await frame.addStyleTag({ content: '.demo-hl{outline:2px solid rgba(255,255,255,.95)!important;outline-offset:-2px;transition:outline-color .3s} .lb{scrollbar-width:none}' })
await new Promise((r) => setTimeout(r, 1200))

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const ROW = { head: 1, operator: 2, title: 3, option: 4, duration: 5, pickup: 6, price: 7, cancellation: 8, includes: 9, excludes: 10, source: 11 }
const row = (k) => `.lb-cmp > .lb-row:nth-child(${ROW[k]})`
const ans = (n) => `.lb-answer button:nth-child(${n})`

async function caption(k, t) {
  await page.evaluate(() => document.querySelector('.cap').classList.add('out'))
  await sleep(330)
  await page.evaluate((k, t) => {
    document.querySelector('.k').textContent = k
    document.querySelector('.t').innerHTML = t
    document.querySelector('.cap').classList.remove('out')
  }, k, t)
}
const card = (show, h, p) =>
  page.evaluate((show, h, p) => {
    const c = document.querySelector('.card')
    if (h) c.querySelector('h1').textContent = h
    if (p) c.querySelector('p').textContent = p
    c.classList.toggle('out', !show)
  }, show, h, p)
async function hl(...keys) {
  await frame.evaluate((sels) => {
    document.querySelectorAll('.demo-hl').forEach((e) => e.classList.remove('demo-hl'))
    sels.forEach((s) => document.querySelector(s)?.classList.add('demo-hl'))
  }, keys.map((k) => (k.startsWith('.') ? k : row(k))))
}
async function show(sel, block = 'center') {
  await frame.evaluate((s, b) => document.querySelector(s)?.scrollIntoView({ behavior: 'smooth', block: b }), sel, block)
  await sleep(750)
}
async function point(sel) {
  const box = await (await frame.$(sel)).boundingBox() // page coordinates, iframe offset included
  await page.evaluate((x, y) => {
    const f = document.querySelector('.f')
    f.style.left = `${x}px`
    f.style.top = `${y}px`
    f.classList.add('on')
  }, box.x + box.width / 2, box.y + Math.min(box.height / 2, 28))
  await sleep(700)
  return box
}
async function tap(sel, { visible = true } = {}) {
  if (visible) await show(sel)
  const box = await point(sel)
  await page.evaluate((x, y) => {
    const f = document.querySelector('.f')
    f.classList.add('down')
    const r = document.createElement('div')
    r.className = 'r'
    r.style.left = `${x}px`
    r.style.top = `${y}px`
    document.body.append(r)
    setTimeout(() => (f.classList.remove('down'), r.remove()), 650)
  }, box.x + box.width / 2, box.y + Math.min(box.height / 2, 28))
  await (await frame.$(sel)).click()
  await sleep(450)
}
const hideFinger = () => page.evaluate(() => document.querySelector('.f').classList.remove('on'))
const toTop = async () => {
  await frame.evaluate(() => document.querySelector('.lb').scrollTo({ top: 0, behavior: 'smooth' }))
  await sleep(600)
}

const file = `${OUT}/demo-${kind}`
const raw = `${file}.raw.mp4`
const rec = await page.screencast({ path: raw, fps: 30 })
await sleep(2600)
await card(false)
await sleep(500)

// 1. the screen
await hl('head')
await caption('The screen', 'Each screen shows two real listings from Dubai. <span class="a">Offer A is blue</span>, <span class="b">offer B is amber</span>.')
await sleep(3400)
await page.screenshot({ path: `${file}.jpg`, type: 'jpeg', quality: 84 })
await show(row('option'))
await hl('option')
await caption('Read the option first', 'The option is what the traveller actually buys.')
await sleep(2900)
await hl('title', 'option')
await caption('Read the option first', 'Here B’s title says “Optional Transfers”, but its option is just a prime-time ticket.')
await sleep(4200)
await show(row('price'))
await hl('price', 'cancellation')
await caption('Ignore price', '“differs” marks rows where A and B disagree. <b>Price and cancellation</b> are terms of the offer: ignore them.')
await sleep(4400)
await show(row('includes'), 'start')
await hl('includes')
await caption('Includes and excludes', 'Bright items appear on one side only. Dim ones are on both.')
await sleep(3600)
await show(row('source'))
await hl('source')
await caption('Check the source', 'Not sure? Open either listing on Viator from the <b>Source</b> row.')
await point(`${row('source')} .lb-link.a`)
await sleep(3200)
await hl()
await hideFinger()

// 2. answer and Next
await caption('Answer', 'Both are a 124th-floor prime-time ticket, nothing else. Different sellers, different prices, same thing: <b>Same variant</b>.')
await tap(ans(1))
await sleep(3000)
await caption('Then Next', 'Pick an answer, then tap <b>Next</b>. Each answer is saved straight away.')
await tap('.lb-next')
await hideFinger()
await toTop()

// 3. other variant
await show(row('option'))
await hl('option')
await caption('Example 2', 'Same attraction, different inclusions: A is Level 148 with a coffee, B is levels 124–125.')
await sleep(4300)
await hl()
await caption('Example 2', 'That is the same product in another variant: <b>Same product, other variant</b>.')
await tap(ans(2))
await sleep(1600)
await tap('.lb-next')
await hideFinger()
await toTop()

// 4. different operators
await hl('operator', 'title')
await caption('Example 3', 'Two evening desert safaris that look alike, but run by different operators.')
await sleep(4000)
await hl()
await caption('Example 3', 'Tours by different operators are different products: <b>Different product</b>.')
await tap(ans(3))
await sleep(1600)
await tap('.lb-next')
await hideFinger()
await toTop()

// 5. can't tell, and Other
await show(row('option'))
await hl('option')
await caption('Example 4', 'A is a Dubai Mall visit with Burj entry, but never says which floor.')
await sleep(4000)
await hl()
await caption('Other', 'Something else wrong with a pair? Choose <b>Other</b> and say what in a comment.')
await tap(ans(5))
await frame.type('.lb-note textarea', 'A is a mall tour, not just a ticket', { delay: 45 })
await sleep(1400)
await caption('Can’t tell', 'Here the text simply isn’t enough to decide: <b>Can’t tell</b>.')
await tap(ans(4))
await sleep(1800)
await tap('.lb-next')
await hideFinger()

// 6. going back
await caption('Go back', 'Made a mistake? <b>Previous</b> takes you back, with your answer kept so you can change it.')
await tap('.lb-foot .lb-ghost:first-child')
await sleep(2200)
await show(ans(4))
await sleep(1500)
await hideFinger()
await toTop()

// 7. help, and the end
await caption('Help', 'The rules and this demo are always at the top. Everyone starts with the same 50 shared pairs.')
await point('.lb-top-btns button:nth-child(1)')
await sleep(1400)
await point('.lb-top-btns button:nth-child(2)')
await sleep(2600)
await hideFinger()
await card(true, 'That’s it. Thank you!', 'Tap “Start labelling” to begin')
await sleep(3200)
await rec.stop()
await browser.close()

// H.264, yuv420p and faststart so it plays inline on every phone; full-resolution frames
const size = mobile ? '1080:1920' : '1920:1200'
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw, '-vf', `scale=${size}:flags=lanczos,format=yuv420p`, '-c:v', 'libx264', '-preset', 'slow', '-crf', mobile ? '24' : '23', '-movflags', '+faststart', '-an', `${file}.mp4`])
rmSync(raw)
const probe = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration,size:stream=width,height', '-of', 'csv=p=0', `${file}.mp4`]).toString().trim().replace(/\s+/g, ' ')
console.log(`${file}.mp4 ${probe}`)
