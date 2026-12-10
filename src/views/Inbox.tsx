// Agent inbox built with Nexconn Chat UI (drop-in components). Open the site with ?inbox: it connects as the
// agent desk and shows every traveller conversation in the ready-made Chat UI layout.
import { useEffect, useRef, useState } from 'react'

export const INBOX_MODE = new URLSearchParams(location.search).has('inbox')

export function AgentInbox() {
  const host = useRef<HTMLDivElement>(null)
  const [state, setState] = useState('Connecting to Nexconn…')

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const res = await fetch('/api/chat-token', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ role: 'agent' }) })
        const t = (await res.json()) as { appKey?: string; token?: string; error?: string }
        if (!t.appKey || !t.token) throw new Error(t.error ?? 'Chat is not configured')
        const { NCEngine, AreaCode } = await import('@nexconn/chat')
        const { NCChatUIApplication } = await import('@nexconn/chatui')
        NCEngine.initialize({ appKey: t.appKey, areaCode: AreaCode.SG })
        const app = NCChatUIApplication.initialize({
          hooks: {
            reqUserProfiles: async (ids: string[]) =>
              ids.map((userId) => ({
                userId,
                name: userId === 'og-agent' ? 'OfferGraph agent desk' : `Traveller ${userId.slice(2, 6)}`,
                avatarUrl: '',
              })),
            reqGroupProfiles: async () => [],
            reqSystemProfiles: async () => [],
            reqGroupMembers: async () => [],
          },
          language: 'en_US',
        })
        if (!app) throw new Error('Chat UI failed to start')
        app.ready()
        const r = await NCEngine.connect({ token: t.token })
        if (!r.isOk) throw new Error(`Could not connect (${r.code})`)
        if (cancelled || !host.current) return
        host.current.innerHTML = '<nc-chat-ui-app-provider style="display:block;height:100%"></nc-chat-ui-app-provider>'
        setState('')
      } catch (e) {
        setState(e instanceof Error ? e.message : 'Could not start the inbox')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <main style={{ height: '100vh', display: 'flex', flexDirection: 'column', background: '#fff', color: '#14171f' }}>
      {/* brand bar; the inbox below is Nexconn's own drop-in UI and keeps its light theme */}
      <header style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 20px', background: '#040504', color: '#f3f4f1', font: "800 16px 'Figtree Variable', 'Inter Variable', sans-serif", letterSpacing: '-0.02em' }}>
        <span style={{ padding: '4px 12px', borderRadius: 999, background: '#deff47', color: '#11160a', fontSize: 13 }}>Agent inbox</span>
        OfferGraph
        <span style={{ fontWeight: 500, color: '#8f928b', fontSize: 14 }}>· Nexconn Chat UI{state && ` · ${state}`}</span>
      </header>
      <div ref={host} style={{ flex: 1, minHeight: 0 }} />
    </main>
  )
}
