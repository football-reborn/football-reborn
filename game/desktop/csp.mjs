// Inline script hashes for the shell's Content-Security-Policy: the built intro and match pages carry large inline scripts, which
// the policy allows by the sha256 of their exact text. build.sh computes them into csp.json; main.mjs reads that file, or computes
// the list from the bundle when started from source.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi

/** Every non-empty inline script body under `dir`, as a quoted CSP `'sha256-…'` source, sorted. */
export function inlineScriptHashes(dir) {
  const hashes = new Set()
  const walk = (folder) => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const full = path.join(folder, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.isFile() && entry.name.endsWith('.html')) {
        const html = fs.readFileSync(full, 'utf8')
        for (const match of html.matchAll(SCRIPT)) {
          const attrs = match[1] ?? ''
          const body = match[2] ?? ''
          if (!body || /\bsrc\s*=/i.test(attrs)) continue
          hashes.add(`'sha256-${createHash('sha256').update(body, 'utf8').digest('base64')}'`)
        }
      }
    }
  }
  walk(dir)
  return [...hashes].sort()
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2]
  if (!dir || !fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) {
    console.error('usage: node csp.mjs <bundle folder>')
    process.exit(2)
  }
  process.stdout.write(JSON.stringify(inlineScriptHashes(dir)))
}
