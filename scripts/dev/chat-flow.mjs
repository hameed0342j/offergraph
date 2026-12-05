// End-to-end check of the Nexconn features on a deployed site: traveller and agent desk in separate browser
// profiles, offer card, text both ways, typing status, history after reload, video call, Chat UI inbox.
import puppeteer from 'puppeteer-core'
const base = process.argv[2] ?? 'https://offergraph-ecru.vercel.app'
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required']
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a)

const bA = await puppeteer.launch({ executablePath: chrome, headless: true, args })
const bT = await puppeteer.launch({ executablePath: chrome, headless: true, args })
const errors = []
const watch = (p, who) => {
  p.on('pageerror', (e) => errors.push(`${who}: ${e.message}`))
  p.on('console', (m) => m.type() === 'error' && errors.push(`${who} console: ${m.text().slice(0, 160)}`))
}
const agent = await bA.newPage()
const trav = await bT.newPage()
watch(agent, 'agent')
watch(trav, 'traveller')
await agent.setViewport({ width: 1280, height: 850 })
await trav.setViewport({ width: 1280, height: 850 })

await agent.goto(`${base}/?agent#/live`, { waitUntil: 'networkidle2' })
await agent.waitForSelector('.chat-state.ready', { timeout: 30000 })
log('agent desk connected')

await trav.goto(`${base}/#/live`, { waitUntil: 'networkidle2' })
await trav.waitForSelector('.lcard:not(.skeleton) .lcard-ask', { timeout: 40000 })
const title = await trav.evaluate(() => document.querySelector('.lcard:not(.skeleton) .lcard-title, .lcard:not(.skeleton) h3')?.textContent?.trim())
await trav.click('.lcard:not(.skeleton) .lcard-ask')
await trav.waitForSelector('.chat-state.ready', { timeout: 30000 })
await trav.waitForSelector('.chat-msg.mine .chat-offer', { timeout: 20000 })
log('traveller connected, offer card sent:', title?.slice(0, 60))

await agent.waitForSelector('.chat-msg.theirs .chat-offer', { timeout: 20000 })
log('agent received offer card:', await agent.evaluate(() => document.querySelector('.chat-msg.theirs .chat-offer b')?.textContent?.slice(0, 60)))

await agent.type('.chat-input input', 'Yes, pickup is included. Shall I hold it for Saturday?', { delay: 15 })
const typingSeen = await trav.waitForSelector('.chat-typing', { timeout: 8000 }).then(() => true, () => false)
log('traveller saw agent typing:', typingSeen)
await agent.click('.chat-input button')
await trav.waitForFunction(() => [...document.querySelectorAll('.chat-msg.theirs p')].some((p) => p.textContent.includes('pickup is included')), { timeout: 15000 })
log('traveller received agent reply')

await trav.type('.chat-input input', 'Yes please, 2 adults.', { delay: 10 })
await trav.click('.chat-input button')
await agent.waitForFunction(() => [...document.querySelectorAll('.chat-msg.theirs p')].some((p) => p.textContent.includes('2 adults')), { timeout: 15000 })
log('agent received traveller reply')

// history: reload the traveller page and reopen the chat
await trav.reload({ waitUntil: 'networkidle2' })
await trav.waitForSelector('.chat-fab', { timeout: 20000 })
await trav.click('.chat-fab')
await trav.waitForFunction(() => document.querySelectorAll('.chat-msg').length >= 3, { timeout: 20000 })
log('history after reload:', await trav.evaluate(() => document.querySelectorAll('.chat-msg').length), 'messages')
await trav.screenshot({ path: '../cook/stills/r08/chat-traveller.png' })
await agent.screenshot({ path: '../cook/stills/r08/chat-agent.png' })

// video call: traveller calls, agent accepts
const callBtn = await trav.$('.chat-call')
if (callBtn) {
  await callBtn.click()
  const incoming = await agent.waitForFunction(() => [...document.querySelectorAll('.chat-video-bar button')].some((b) => /accept/i.test(b.textContent)), { timeout: 20000 }).then(() => true, () => false)
  log('agent got incoming call:', incoming, '| traveller bar:', await trav.evaluate(() => document.querySelector('.chat-video-bar')?.textContent?.trim() ?? document.querySelector('.chat-note, .chat-video')?.textContent?.trim()))
  if (incoming) {
    await agent.evaluate(() => [...document.querySelectorAll('.chat-video-bar button')].find((b) => /accept/i.test(b.textContent))?.click())
    await wait(6000)
    const v = (p) => p.evaluate(() => { const r = document.querySelector('.chat-remote'); return { playing: !!r && r.readyState >= 2, w: r?.videoWidth ?? 0, bar: document.querySelector('.chat-video-bar')?.textContent?.trim() } })
    log('call state traveller', JSON.stringify(await v(trav)), '| agent', JSON.stringify(await v(agent)))
    await trav.screenshot({ path: '../cook/stills/r08/call-traveller.png' })
    await trav.evaluate(() => document.querySelector('.chat-video-bar button.end')?.click())
  }
} else log('no video call button')

// Chat UI inbox
const inbox = await bA.newPage()
watch(inbox, 'inbox')
await inbox.setViewport({ width: 1280, height: 850 })
await inbox.goto(`${base}/?inbox`, { waitUntil: 'networkidle2' })
await wait(8000)
const inboxText = await inbox.evaluate(() => document.body.innerText.slice(0, 300).replace(/\s+/g, ' '))
log('inbox text:', inboxText)
await inbox.screenshot({ path: '../cook/stills/r08/inbox.png' })

console.log(errors.length ? 'errors:\n  ' + [...new Set(errors)].slice(0, 12).join('\n  ') : 'no page errors')
await bA.close()
await bT.close()
