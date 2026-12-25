// the pages the build emits carry no comment. The match and intro pages are cut from the mockups, and the bench page is
// written by hand: their HTML, CSS and script comments hold development notes, which stay in the sources and leave every build.
// Each HTML comment is dropped; each inline <style> and each classic or module <script> is printed again by esbuild with its
// whitespace minified, which drops every comment (esbuild's printer keeps some, such as those inside an object literal, unless it
// minifies whitespace); names and syntax stay as written, so the pages' globals that the game and the tests reach keep their names.
// A script of another type (the match page's JSON) is kept as it is, and so is a script with no body.
import { transformWithEsbuild } from 'vite'

const PARTS = /<!--[\s\S]*?-->|<(script|style)\b([^>]*)>([\s\S]*?)<\/\1\s*>/gi
const SCRIPT_TYPES = new Set(['', 'module', 'text/javascript', 'application/javascript'])

const typeOf = (attrs: string): string => (/\stype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs)?.slice(1).find((v) => v !== undefined) ?? '').trim().toLowerCase()

async function printed(code: string, loader: 'js' | 'css', name: string): Promise<string> {
  const out = await transformWithEsbuild(code, name, { loader, legalComments: 'none', charset: 'utf8', target: 'esnext', minifyWhitespace: true })
  return out.code
}

/** `html` with no HTML comment and no comment in its inline styles and scripts; `name` names the page in esbuild's errors. */
export async function withoutComments(html: string, name: string): Promise<string> {
  const parts: (string | Promise<string>)[] = []
  let at = 0
  for (const m of html.matchAll(PARTS)) {
    parts.push(html.slice(at, m.index))
    at = m.index + m[0].length
    const [whole, tag, attrs = '', body = ''] = m
    if (!tag) continue
    const kind = tag.toLowerCase()
    if (!body.trim() || (kind === 'script' && !SCRIPT_TYPES.has(typeOf(attrs)))) { parts.push(whole); continue }
    const loader = kind === 'style' ? 'css' : 'js'
    parts.push(printed(body, loader, `${name}#${kind}${parts.length}.${loader}`).then((code) => `<${tag}${attrs}>${code}</${tag}>`))
  }
  parts.push(html.slice(at))
  return (await Promise.all(parts)).join('')
}
