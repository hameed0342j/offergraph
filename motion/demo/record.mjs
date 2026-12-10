// Record the narrated product demo.
//   1. the dev server must be running (npx vite --config vite.proxy.config.ts, port 5174)
//   2. node motion/demo/record.mjs            -> motion/out/offergraph-demo.mp4 (captions only)
//                                               motion/out/offergraph-demo-voice.mp4 (Windows voice)
//                                               motion/out/offergraph-demo.srt (the script, timed)
// Narration uses the Windows speech engine (System.Speech); encoding uses the ffmpeg in imageio-ffmpeg.
import puppeteer from 'puppeteer-core'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CHAPTERS, STEPS } from './steps.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const out = resolve(here, '../out')
const tmp = resolve(out, 'demo-tmp')
const BASE = process.env.BASE || 'http://localhost:5174'
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const VOICE = process.env.VOICE || 'Microsoft Zira Desktop'
if (existsSync(tmp)) rmSync(tmp, { recursive: true })
mkdirSync(tmp, { recursive: true })
const ff = execFileSync('python', ['-I', '-c', 'import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())']).toString().trim()

// ---------- 1. narration: one WAV per step, and its length
const ps = [`Add-Type -AssemblyName System.Speech`, `$s = New-Object System.Speech.Synthesis.SpeechSynthesizer`, `$s.SelectVoice('${VOICE}')`, `$s.Rate = 1`]
STEPS.forEach((st, i) => {
  const f = resolve(tmp, `say${i}.txt`)
  writeFileSync(f, st.say, 'utf8')
  ps.push(`$s.SetOutputToWaveFile('${resolve(tmp, `say${i}.wav`)}')`, `$s.Speak([IO.File]::ReadAllText('${f}'))`)
})
ps.push(`$s.SetOutputToNull()`)
writeFileSync(resolve(tmp, 'tts.ps1'), ps.join('\n'), 'utf8')
execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', resolve(tmp, 'tts.ps1')])
const wavMs = (f) => { const b = readFileSync(f); const rate = b.readUInt32LE(28); let o = 12; while (o < b.length) { const id = b.toString('ascii', o, o + 4), n = b.readUInt32LE(o + 4); if (id === 'data') return (n / rate) * 1000; o += 8 + n } return 0 }
const dur = STEPS.map((_, i) => wavMs(resolve(tmp, `say${i}.wav`)))
console.log('narration', Math.round(dur.reduce((a, b) => a + b) / 1000), 's')

// ---------- 2. drive the site and record
const b = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--hide-scrollbars', '--autoplay-policy=no-user-gesture-required'], defaultViewport: { width: 1920, height: 1080 } })
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => errs.push(e.message))
await p.goto(`${BASE}/motion/demo/demo.html`, { waitUntil: 'networkidle0', timeout: 60000 })
const site = () => p.frames().find((f) => f !== p.mainFrame())
await p.evaluate((c) => window.demo.chapters(c), CHAPTERS)
await new Promise((r) => setTimeout(r, 2500))

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const rectOf = async (sel, text) => site().evaluate((sel, text) => {
  const all = sel.split(',').flatMap((s) => [...document.querySelectorAll(s.trim())])
  const el = text ? all.find((e) => e.textContent.trim().includes(text)) : all.find((e) => { const r = e.getBoundingClientRect(); return r.width && r.height })
  if (!el) return null
  const r = el.getBoundingClientRect()
  return { x: r.left, y: r.top, w: r.width, h: r.height }
}, sel, text ?? null)
const h = {
  wait,
  hideCard: () => p.evaluate(() => window.demo.hideCard()),
  key: async (k) => { await site().evaluate((k) => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })), k); await p.keyboard.press(k) },
  scroll: async (sel) => { await site().evaluate((sel) => document.querySelector(sel)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), sel); await wait(900) },
  // move the cursor to an element and draw a highlight ring around it
  point: async (sel, text) => {
    const r = await rectOf(sel, text)
    if (!r) return console.log('  (not found)', sel)
    const vis = { x: Math.max(8, r.x), y: Math.max(8, r.y), w: Math.min(r.w, 1424 - Math.max(8, r.x)), h: Math.min(r.h, 794 - Math.max(8, r.y)) }
    await p.evaluate((v) => { window.demo.move(v.x + Math.min(v.w * 0.5, 160), v.y + Math.min(v.h * 0.5, 60)); window.demo.ring(v) }, vis)
    await wait(800)
  },
  click: async (sel) => h.clickText(sel, null),
  clickText: async (sel, text) => {
    const r = await rectOf(sel, text)
    if (!r) return console.log('  (not found)', sel, text ?? '')
    const x = r.x + Math.min(r.w / 2, 120), y = r.y + r.h / 2
    await p.evaluate((x, y) => { window.demo.ring(null); window.demo.move(x, y) }, x, y)
    await wait(750)
    await p.evaluate((x, y) => window.demo.click(x, y), x, y)
    await site().evaluate((sel, text) => {
      const all = [...document.querySelectorAll(sel)]
      const el = text ? all.find((e) => e.textContent.trim().includes(text)) : all.find((e) => { const r = e.getBoundingClientRect(); return r.width && r.height })
      el?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
    }, sel, text)
    await wait(350)
  },
}

const rec = await p.screencast({ path: resolve(tmp, 'screen.webm'), ffmpegPath: ff })
const t0 = Date.now()
const marks = []
let chap = -1
for (const [i, st] of STEPS.entries()) {
  if (st.card) await p.evaluate((html) => window.demo.card(html), st.card)
  if (st.ch !== undefined) chap = st.ch
  await p.evaluate((ci, chs, text, frac) => window.demo.step(Math.max(0, ci), chs, text, frac), chap, CHAPTERS, st.text, (i + 1) / STEPS.length)
  if (st.live) {
    await wait(320)
    for (const [k, sel] of Object.entries(st.live)) {
      const v = await site().evaluate((sel) => document.querySelector(sel)?.textContent.trim() ?? '', sel)
      await p.evaluate((k, v) => document.querySelectorAll(`[data-live="${k}"]`).forEach((e) => (e.textContent = v)), k, v)
      st.text = st.text.replace(`<span data-live="${k}"></span>`, v)
    }
  }
  const start = Date.now()
  marks.push({ at: start - t0, ms: dur[i], text: st.text.replace(/<[^>]+>/g, '') })
  console.log(`step ${i}  ${((start - t0) / 1000).toFixed(1)}s`)
  if (st.act) await st.act(h)
  const left = dur[i] + 900 - (Date.now() - start)
  if (left > 0) await wait(left)
}
await wait(1200)
const total = Date.now() - t0
await rec.stop()
await b.close()

// ---------- 3. encode: captions-only MP4, voice MP4, SRT
const silent = resolve(out, 'offergraph-demo.mp4')
execFileSync(ff, ['-y', '-loglevel', 'error', '-i', resolve(tmp, 'screen.webm'), '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', '30', '-movflags', '+faststart', silent])
const args = ['-y', '-loglevel', 'error', '-i', silent]
STEPS.forEach((_, i) => args.push('-i', resolve(tmp, `say${i}.wav`)))
const filt = STEPS.map((_, i) => `[${i + 1}:a]adelay=${Math.round(marks[i].at + 250)}:all=1,volume=1.3[a${i}]`).join(';') + ';' + STEPS.map((_, i) => `[a${i}]`).join('') + `amix=inputs=${STEPS.length}:normalize=0[a]`
args.push('-filter_complex', filt, '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', resolve(out, 'offergraph-demo-voice.mp4'))
execFileSync(ff, args)
const ts = (ms) => { const d = new Date(Math.max(0, ms)); return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}:${String(d.getUTCSeconds()).padStart(2, '0')},${String(d.getUTCMilliseconds()).padStart(3, '0')}` }
writeFileSync(resolve(out, 'offergraph-demo.srt'), marks.map((m, i) => `${i + 1}\n${ts(m.at)} --> ${ts((marks[i + 1]?.at ?? total) - 100)}\n${m.text}\n`).join('\n'))
rmSync(tmp, { recursive: true })
console.log('length', (total / 1000).toFixed(1), 's; page errors:', errs.length ? errs : 'none')
