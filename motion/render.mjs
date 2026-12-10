// Render reel.html frame by frame with headless Chrome, then encode an H.264 MP4.
//   node motion/render.mjs 1920 1080 motion/out/offergraph-reel-16x9.mp4
//   node motion/render.mjs 1080 1920 motion/out/offergraph-reel-9x16.mp4
//   node motion/render.mjs 1920 1080 stills 0.9 2.6 4.1     (PNG stills at those seconds, for checking)
// Encoding uses the ffmpeg binary shipped with the Python package imageio-ffmpeg.
import puppeteer from 'puppeteer-core'
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync, existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const [w = '1920', h = '1080', out = 'motion/out/reel.mp4', ...times] = process.argv.slice(2)
const FPS = 30
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'

const b = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--allow-file-access-from-files', '--hide-scrollbars'] })
const p = await b.newPage()
await p.setViewport({ width: +w, height: +h, deviceScaleFactor: 1 })
const errs = []
p.on('pageerror', (e) => errs.push(e.message))
await p.goto(pathToFileURL(resolve(here, 'reel.html')).href + `?w=${w}&h=${h}&render=1`, { waitUntil: 'load' })
await p.evaluate(() => window.ready)
const dur = await p.evaluate(() => window.DUR)
const stage = await p.$('#stage')

if (out === 'stills') {
  const dir = resolve(here, 'out/stills'); mkdirSync(dir, { recursive: true })
  for (const t of times.map(Number)) {
    await p.evaluate((t) => window.render(t), t)
    await stage.screenshot({ path: `${dir}/${w}x${h}-${t.toFixed(2)}.png` })
  }
} else {
  const tmp = resolve(here, `out/frames-${w}x${h}`)
  if (existsSync(tmp)) rmSync(tmp, { recursive: true })
  mkdirSync(tmp, { recursive: true })
  const n = Math.round(dur * FPS)
  for (let i = 0; i < n; i++) {
    await p.evaluate((t) => window.render(t), i / FPS)
    await stage.screenshot({ path: `${tmp}/f${String(i).padStart(4, '0')}.png` })
    if (i % 60 === 0) process.stdout.write(`frame ${i}/${n}\n`)
  }
  const ff = execFileSync('python', ['-I', '-c', 'import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())']).toString().trim()
  mkdirSync(dirname(resolve(out)), { recursive: true })
  execFileSync(ff, ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', `${tmp}/f%04d.png`, '-c:v', 'libx264', '-preset', 'slow', '-crf', '15', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', resolve(out)])
  rmSync(tmp, { recursive: true })
  console.log('wrote', resolve(out))
}
if (errs.length) console.log('page errors:', errs)
await b.close()
