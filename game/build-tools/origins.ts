// every font and script the game loads comes from its own server. The online build's analytics script is appended at
// run time after consent, so no build's HTML or CSS names another origin. vite.config.ts fails the build on any other origin in
// the built HTML and CSS; GitHub's API for the DNA banks is fetched at run time by the worker and is named in no HTML or CSS.
// node game/build-tools/origins.ts <build folder> the same check on a build already made: exit 0 clean, 1 naming each load
import fs from 'node:fs'
import path from 'node:path'

/** The build that goes online: scripts/game.sh with GAME_SERVE=build (deploy.yml), never one with a local almanac. */
export const isOnlineBuild = (env: NodeJS.ProcessEnv = process.env): boolean => env.GAME_SERVE === 'build' && !env.LOCAL_ALMANAC_DIR

/** the Android app's web bundle: scripts/game.sh with GAME_SERVE=app, never one with a local almanac. */
export const isAppBuild = (env: NodeJS.ProcessEnv = process.env): boolean => env.GAME_SERVE === 'app' && !env.LOCAL_ALMANAC_DIR

/** The online editor's origin: the one page beside the game's own whose almanac the game takes (src/stores/editor-almanac.ts). */
export const EDITOR_ORIGIN = 'https://editor.footballreborn.com'
const LOCAL_ORIGIN = /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$/

/**
 * The editor's origin a build takes almanacs from: EDITOR_ORIGIN; `LOCAL_EDITOR_ORIGIN`, an address of this computer, in a dev
 * server or a preview; none in the app build. Throws on a local one in a build that is published, or on any other address.
 */
export function editorOrigin(env: NodeJS.ProcessEnv = process.env): string {
  const local = env.LOCAL_EDITOR_ORIGIN
  if (local) {
    if (env.GAME_SERVE === 'build' || env.GAME_SERVE === 'app') throw new Error('LOCAL_EDITOR_ORIGIN is for local tests; a published build takes no local origin')
    if (!LOCAL_ORIGIN.test(local)) throw new Error('LOCAL_EDITOR_ORIGIN must be http://127.0.0.1:<port> or http://localhost:<port>')
    return local
  }
  return isAppBuild(env) ? '' : EDITOR_ORIGIN
}

/**
 * The origin whose `/shelf` page lists the almanacs the player keeps in the online editor in the same browser: the editor's
 * origin in the build that goes online and where `LOCAL_EDITOR_ORIGIN` is set, none in a dev server, a preview or the app.
 */
export function shelfOrigin(env: NodeJS.ProcessEnv = process.env): string {
  if (isAppBuild(env)) return ''
  if (!isOnlineBuild(env) && !env.LOCAL_EDITOR_ORIGIN) return ''
  return editorOrigin(env)
}

/** A URL that leaves the page's own server: a scheme with a host, or a protocol-relative one. data:, blob: and paths stay. */
const foreign = (url: string): boolean => /^\s*(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(url)

/** The URLs a stylesheet loads: url(…) and @import. */
function cssLoads(css: string): string[] {
  const out: string[] = []
  for (const m of css.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"\s]*))\s*\)/gi)) out.push(m[1] ?? m[2] ?? m[3] ?? '')
  for (const m of css.matchAll(/@import\s+(?:"([^"]*)"|'([^']*)')/gi)) out.push(m[1] ?? m[2] ?? '')
  return out
}

const LOADING_TAGS = /<(script|link|iframe|img|source|audio|video|embed|track)\b([^>]*)>/gi
const attr = (attrs: string, name: string): string | null => {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(attrs)
  return m ? (m[1] ?? m[2] ?? m[3] ?? '') : null
}

/** What a page loads from its tags (src and href, a link's href of any rel), its <style> blocks and its style attributes. */
function htmlLoads(html: string): { tag: string; url: string }[] {
  const out: { tag: string; url: string }[] = []
  for (const m of html.matchAll(LOADING_TAGS)) {
    const tag = m[1]!.toLowerCase(), attrs = m[2]!
    for (const name of ['src', 'href']) {
      const url = attr(attrs, name)
      if (url !== null) out.push({ tag, url })
    }
  }
  for (const m of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) for (const url of cssLoads(m[1]!)) out.push({ tag: 'style', url })
  for (const m of html.matchAll(/\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) for (const url of cssLoads(m[1] ?? m[2] ?? '')) out.push({ tag: 'style', url })
  return out
}

/** Each load of `text` (the file `name`,.html or.css) from another origin than the page's own. */
export function foreignLoads(name: string, text: string): string[] {
  const loads = name.endsWith('.css') ? cssLoads(text).map((url) => ({ tag: 'css', url })) : htmlLoads(text)
  return loads.filter((l) => foreign(l.url)).map((l) => `${name}: ${l.url}`)
}

/** foreignLoads over every.html and.css file under a build folder, named relative to it. */
export function foreignLoadsIn(dir: string): string[] {
  const files = fs.readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && /\.(html|css)$/.test(e.name))
    .map((e) => path.relative(dir, path.join(e.parentPath, e.name)))
    .sort()
  return files.flatMap((f) => foreignLoads(f, fs.readFileSync(path.join(dir, f), 'utf8')))
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = process.argv[2]
  if (!dir || !fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) {
    console.error('usage: node game/build-tools/origins.ts <build folder>')
    process.exit(2)
  }
  const found = foreignLoadsIn(dir)
  if (found.length) {
    console.error(`origins: the build loads from another origin than its own:\n${found.map((f) => `  ${f}`).join('\n')}`)
    process.exit(1)
  }
  console.log(`origins: ${dir} loads fonts and scripts from its own origin only`)
}
