// the Licences page the game serves at /licences.html, linked from Start's footer: the licences of the fonts the game bundles
// (game/src/styles/fonts/, each with its SIL Open Font License) and of the npm packages whose code is in the build, each with the
// copyright notice and licence text its package carries, as those licences ask. The build lists the packages its bundles hold (the
// main page's and the worker's modules under node_modules, Vite's own helpers when the build holds them, Tailwind CSS, which writes
// the stylesheet); the dev server lists the game's dependencies and their own, with the two build tools.
import fs from 'node:fs'
import path from 'node:path'

export interface FontLicence { family: string; copyright: string; text: string }
export interface PackageLicence { name: string; version: string; licence: string; text: string }

/** "IBMPlexMono" → "IBM Plex Mono", "BlackOpsOne" → "Black Ops One". */
const spaced = (id: string): string => id.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')

/** The bundled fonts, one per `<Family>-OFL.txt` of the fonts folder: the family, its copyright lines and the whole licence. */
export function fontLicences(fontsDir: string): FontLicence[] {
  return fs.readdirSync(fontsDir).filter((f) => f.endsWith('-OFL.txt')).sort().map((f) => {
    const text = fs.readFileSync(path.join(fontsDir, f), 'utf8').replace(/\r\n/g, '\n').trim()
    // the notice's first sentence: IBM Plex Mono's repeats it for each of its files
    const notice = text.split(/\n\s*\n/)[0]!.replace(/\s+/g, ' ').trim()
    const copyright = /^.*?reserved\./.exec(notice)?.[0] ?? notice
    return { family: spaced(f.slice(0, -'-OFL.txt'.length)), copyright, text }
  })
}

/** The package's folder: the nearest node_modules/<name> (or node_modules/@scope/<name>) at or above `from`. */
function packageDir(name: string, from: string): string | null {
  for (let dir = from; ; dir = path.dirname(dir)) {
    const candidate = path.join(dir, 'node_modules', name, 'package.json')
    if (fs.existsSync(candidate)) return path.dirname(candidate)
    if (path.dirname(dir) === dir) return null
  }
}

/** The licence text a package ships: LICENSE, LICENCE or COPYING, in any case and with or without an extension. Vite's
 * LICENSE.md goes on to list its own bundled dependencies, none of which reach the game's pages; only Vite's part is kept. */
function licenceText(dir: string): string {
  const file = fs.readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.(md|txt))?$/i.test(f))
  if (!file) return ''
  const text = fs.readFileSync(path.join(dir, file), 'utf8').replace(/\r\n/g, '\n')
  return text.split(/\n# Licenses of bundled dependencies/)[0]!.trim()
}

/** One package's licence, read from its folder; null when it is not installed where `from` resolves. */
export function packageLicence(name: string, from: string): PackageLicence | null {
  const dir = packageDir(name, from)
  if (!dir) return null
  const pj = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')) as { version: string; license?: string }
  return { name, version: pj.version, licence: pj.license ?? 'see its licence', text: licenceText(dir) }
}

/** The package a module of a bundle belongs to, from its path's last node_modules folder; null for the game's own modules. */
export function packageOfModule(id: string): string | null {
  const m = /.*[\\/]node_modules[\\/]((?:@[^\\/]+[\\/])?[^\\/]+)/.exec(id.replace(/^\0/, ''))
  return m ? m[1]!.replace(/\\/g, '/') : null
}

/** The game's runtime dependencies and theirs, the game's own workspace packages left out (the dev server's list). */
export function dependencyClosure(gameDir: string): string[] {
  const seen = new Set<string>()
  const visit = (name: string, from: string) => {
    if (seen.has(name) || name.startsWith('@football-reborn/')) return
    const dir = packageDir(name, from)
    if (!dir) return
    seen.add(name)
    const pj = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')) as { dependencies?: Record<string, string> }
    for (const dep of Object.keys(pj.dependencies ?? {})) visit(dep, dir)
  }
  const own = JSON.parse(fs.readFileSync(path.join(gameDir, 'package.json'), 'utf8')) as { dependencies?: Record<string, string> }
  for (const dep of Object.keys(own.dependencies ?? {})) visit(dep, gameDir)
  return [...seen].sort()
}

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** The page: the game's palette and faces (the bundled files the build names), one section for the fonts, one for the packages. */
export function licencesHtml(fonts: FontLicence[], packages: PackageLicence[], faces: { sans: string; mono: string } | null): string {
  const face = (family: string, file: string, more: string) =>
    `@font-face{font-family:'${family}';font-style:normal;font-display:swap;${more}src:url('${file}') format('woff2')}`
  const fontFaces = faces ? `${face('Saira', faces.sans, 'font-weight:100 900;font-stretch:50% 125%;')}\n${face('IBM Plex Mono', faces.mono, 'font-weight:500;')}` : ''
  const fontItems = fonts.map((f) => `<li data-testid="licence-font"><h3>${esc(f.family)}</h3><p>${esc(f.copyright)}</p><p class="muted">SIL Open Font License, Version 1.1</p>` +
    `<details><summary>Licence text</summary><pre>${esc(f.text)}</pre></details></li>`).join('\n')
  const packageItems = packages.map((p) => `<li data-testid="licence-package"><h3>${esc(p.name)} <span class="muted">${esc(p.version)}</span></h3><p class="muted">${esc(p.licence)}</p>` +
    (p.text ? `<details><summary>Licence text</summary><pre>${esc(p.text)}</pre></details>` : '') + '</li>').join('\n')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="dark">
<link rel="icon" href="data:,">
<title>Licences · Football Reborn</title>
<style>
${fontFaces}
html,body{margin:0;background:#0e0b09;color:#f2e8d8}
body{font-family:'Saira','Arial Narrow',Arial,sans-serif;font-size:15px;font-weight:500;font-stretch:87.5%;line-height:1.4}
main{max-width:640px;margin:0 auto;padding:16px 16px 32px;box-sizing:border-box}
h1{font-size:22px;font-weight:700;font-stretch:62.5%;text-transform:uppercase;letter-spacing:.03em;line-height:1.1;margin:8px 0 12px}
h2{font-size:12px;font-weight:600;font-stretch:100%;text-transform:uppercase;letter-spacing:.08em;color:#bba98f;margin:24px 0 4px}
h3{font-size:15px;font-weight:700;margin:0}
ul{list-style:none;margin:0;padding:0}
li{border-bottom:1px solid #55453a;padding:10px 0}
p{margin:4px 0}
.muted{color:#bba98f;font-weight:500}
summary{color:#ffae2e;cursor:pointer;min-height:44px;display:flex;align-items:center}
summary:focus-visible{outline:none;color:#2fe8f2}
pre{font-family:'IBM Plex Mono',ui-monospace,Menlo,Consolas,monospace;font-size:12px;white-space:pre-wrap;overflow-wrap:anywhere;background:#1d1712;padding:10px 12px;margin:4px 0 0}
</style>
</head>
<body>
<main data-testid="screen-licences">
<h1>Licences</h1>
<p>The open-source licences of the fonts and the software packages that Football Reborn bundles, each with its copyright notice and licence text.</p>
<h2>Fonts</h2>
<ul>
${fontItems}
</ul>
<h2>Software packages</h2>
<p>The Windows and Linux apps also hold Electron and Chromium: their licences are the files LICENSE.electron.txt and LICENSES.chromium.html in the app's folder.</p>
<ul>
${packageItems}
</ul>
</main>
</body>
</html>
`
}
