// the service worker of the build that goes online and the files it keeps. keptFiles names every file the game needs,
// by its address, with its SHA-256; serviceWorker fills game/build-tools/sw.js with the release's version and the list;
// writeServiceWorker writes dir/sw.js. The Vite plugin offline() writes it in closeBundle of the online build only, after
// the public folder and every file are written. As a command it checks a build folder's sw.js and manifest against the
// folder: exit 0 clean, 1 naming each problem, 2 no such folder (scripts/check-public-build.sh runs it).
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import type { Plugin } from 'vite'

import { buildInfo } from './build-info.ts'
import { isOnlineBuild } from './origins.ts'

const GAME_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const TEMPLATE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'sw.js')
/** The pages served without.html, by the file that holds them. */
const PAGES: Record<string, string> = {
  'index.html': '/',
  'match-page.html': '/match-page',
  'intro-page.html': '/intro-page',
  'licences.html': '/licences',
}

/** Whether the build file `rel` (from the build folder, with /) is left out of the kept set. The APK and its version.json
 * under /android/ and apps.json, which the deploy adds after sw.js is written, are served by the network, never kept. */
function leftOut(rel: string): boolean {
  if (rel === 'sw.js' || rel === 'build.txt' || rel === '_headers' || rel === 'apps.json' || rel === 'bench.html') return true
  return rel.startsWith('assets/bench-') || rel.startsWith('android/')
}

/** Every file the game needs under `dir`, by address, with its SHA-256 hex; sorted by address. */
export function keptFiles(dir: string): Record<string, string> {
  const out: Record<string, string> = {}
  const walk = (relDir: string): void => {
    for (const entry of fs.readdirSync(path.join(dir, relDir), { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue
      const rel = relDir ? `${relDir}/${entry.name}` : entry.name
      if (entry.isDirectory()) { walk(rel); continue }
      if (!entry.isFile() || leftOut(rel)) continue
      const address = PAGES[rel] ?? `/${rel}`
      out[address] = createHash('sha256').update(fs.readFileSync(path.join(dir, rel))).digest('hex')
    }
  }
  walk('')
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
}

/** The text of sw.js: the template's code without its comment lines, with `version` and `files` written in. */
export function serviceWorker(version: string, files: Record<string, string>): string {
  const lines = fs.readFileSync(TEMPLATE, 'utf8').split('\n').filter((line) => !/^\s*(\/\/|\/\*|\*)/.test(line))
  const text = lines.join('\n')
    .replace('__VERSION__', JSON.stringify(version))
    .replace('__FILES__', JSON.stringify(files))
  return text.endsWith('\n') ? text : `${text}\n`
}

/** The file list sw.js names, or null when it names none. */
export function serviceWorkerFiles(text: string): Record<string, string> | null {
  const line = /^const FILES = (.*)$/m.exec(text)?.[1]
  if (!line) return null
  try {
    const files = JSON.parse(line) as unknown
    return files && typeof files === 'object' && !Array.isArray(files) ? files as Record<string, string> : null
  } catch {
    return null
  }
}

/** Writes `dir/sw.js` for the release `version`; returns the kept file list it names. */
export function writeServiceWorker(dir: string, version: string): Record<string, string> {
  const files = keptFiles(dir)
  fs.writeFileSync(path.join(dir, 'sw.js'), serviceWorker(version, files))
  return files
}

/** the online build's service worker, written once every file of the build is there. The worker's sub-build writes none. */
export function offline(): Plugin {
  return {
    name: 'fr-offline',
    apply: 'build',
    closeBundle() {
      if (!isOnlineBuild()) return
      const config = (this.environment as unknown as { config?: { root?: string; build?: { outDir?: string }; isWorker?: boolean } }).config
      if (!config || config.isWorker) return
      const outDir = path.resolve(config.root ?? GAME_DIR, config.build?.outDir ?? 'dist')
      writeServiceWorker(outDir, buildInfo(GAME_DIR).commit)
    },
  }
}

/** Every problem of `dir`'s service worker and manifest: missing files, a listed file the folder lacks or with another hash, a kept file the list leaves out. */
export function checkBuild(dir: string): string[] {
  const problems: string[] = []
  const sw = path.join(dir, 'sw.js')
  if (!fs.existsSync(sw)) problems.push('sw.js is missing')
  if (!fs.existsSync(path.join(dir, 'manifest.webmanifest'))) problems.push('manifest.webmanifest is missing')
  if (problems.length) return problems
  const listed = serviceWorkerFiles(fs.readFileSync(sw, 'utf8'))
  if (!listed) return ['sw.js names no file list']
  const kept = keptFiles(dir)
  for (const [address, hash] of Object.entries(listed)) {
    if (!(address in kept)) problems.push(`sw.js names ${address}, which the folder lacks`)
    else if (kept[address] !== hash) problems.push(`${address}: sw.js has ${hash}, the folder has ${kept[address]}`)
  }
  for (const address of Object.keys(kept)) if (!(address in listed)) problems.push(`sw.js does not name ${address}`)
  return problems
}

if (fileURLToPath(import.meta.url) === path.resolve(process.argv[1] ?? '')) {
  const dir = process.argv[2]
  if (!dir || !fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) {
    console.error('usage: node game/build-tools/offline.ts <build folder>')
    process.exit(2)
  }
  const problems = checkBuild(dir)
  if (problems.length) {
    console.error(`offline: the build's service worker does not match its files:\n${problems.map((p) => `  ${p}`).join('\n')}`)
    process.exit(1)
  }
  console.log(`offline: ${dir} carries sw.js for ${Object.keys(keptFiles(dir)).length} files and manifest.webmanifest`)
}
