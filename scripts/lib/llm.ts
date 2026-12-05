// Node transports for the arbiter: Gemini (free tier, GEMINI_API_KEY) and Claude (ANTHROPIC_API_KEY),
// plus a disk cache under data/raw/llm so offline builds pay for each pair once.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ARBITER_SCHEMA, type ArbiterCache, type CallResult } from '../../src/engine/match/arbiter'
import type { ArbiterAnswer } from '../../src/engine/match/cascade'
import { APP_DIR } from './env'

export const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'
export const CLAUDE_MODEL = 'claude-haiku-5-5'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function callGemini(system: string, user: string): Promise<CallResult> {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY ?? '' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: { responseMimeType: 'application/json', responseJsonSchema: ARBITER_SCHEMA, maxOutputTokens: 4096, temperature: 0 },
      }),
      signal: AbortSignal.timeout(60_000),
    })
    if ((r.status === 429 || r.status >= 500) && attempt < 6) {
      const wait = Number(r.headers.get('retry-after')) * 1000 || Math.min(60_000, 2000 * 2 ** attempt)
      console.warn(`gemini ${r.status}, retry in ${Math.round(wait / 1000)} s`)
      await sleep(wait)
      continue
    }
    if (!r.ok) throw new Error(`gemini ${r.status}: ${(await r.text()).slice(0, 200)}`)
    const j = (await r.json()) as {
      candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[]
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number }
    }
    const text = (j.candidates?.[0]?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join('')
    const u = j.usageMetadata ?? {}
    return { text, inputTokens: u.promptTokenCount ?? 0, outputTokens: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) }
  }
}

export function diskCache(name = 'arbiter'): ArbiterCache {
  const dir = join(APP_DIR, 'data', 'raw', 'llm', name)
  mkdirSync(dir, { recursive: true })
  return {
    async get(keys) {
      return keys.map((k) => {
        const f = join(dir, `${k}.json`)
        return existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as ArbiterAnswer) : null
      })
    },
    async set(entries) {
      for (const [k, v] of entries) writeFileSync(join(dir, `${k}.json`), JSON.stringify(v))
    },
  }
}
