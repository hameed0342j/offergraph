// Reads app/.env and app/.env.local into process.env for Node scripts (values are never printed).
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

export const APP_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

export function loadEnv() {
  for (const f of ['.env', '.env.local']) {
    let text = ''
    try {
      text = readFileSync(join(APP_DIR, f), 'utf8')
    } catch {
      continue
    }
    for (const line of text.split(/\r?\n/)) {
      const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line)
      if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].trim().replace(/^(['"])(.*)\1$/, '$2')
    }
  }
}
