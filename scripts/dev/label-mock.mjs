// Shared by the label-page checks and the demo recording: answers /api/label from the local demo pairs
// (data/raw/label-demo.json) through request interception, so nothing touches Redis or the team code.
import { readFileSync } from 'node:fs'

export function demoQueue(perSlot = 225) {
  const demo = JSON.parse(readFileSync('data/raw/label-demo.json', 'utf8'))
  return Array.from({ length: perSlot }, (_, k) => {
    const d = demo[k % demo.length]
    return { id: `p${String(901 + k).padStart(4, '0')}`, a: d.a, b: d.b }
  })
}

/** intercept /api/label on every frame of `page` (and serve `pages` by path); returns the POSTed answers */
export async function mockLabelApi(page, { pairs, status, answers = {}, pages = {} }) {
  const posted = []
  await page.setRequestInterception(true)
  page.on('request', (req) => {
    const url = new URL(req.url())
    if (pages[url.pathname]) return req.respond({ status: 200, contentType: 'text/html; charset=utf-8', body: pages[url.pathname] })
    if (!url.pathname.startsWith('/api/label')) return req.continue()
    const json = (body, status = 200) => req.respond({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (req.method() === 'POST') {
      const b = JSON.parse(req.postData() ?? '{}')
      if (b.label === 'other' && !(b.note ?? '').trim()) return json({ error: '"Other" needs a short comment' }, 400)
      posted.push(b)
      return json({ ok: true })
    }
    if (url.searchParams.has('status')) return json(status)
    return json({ configured: true, version: 'v1', overlap: 50, pairs, answers })
  })
  return posted
}

export const demoStatus = {
  configured: true,
  perSlot: 225,
  overlap: 50,
  slots: { A: [{ name: 'hameed', done: 5 }], B: [{ name: 'sayeed', done: 11 }], C: [], D: [] },
}

export const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
