// The match page, /match-page.html in the game: page.html with its styles, its script files and the shared parts put in.
// game/vite.config.ts serves and emits it from `{ hosted: true }`.
import fs from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'

const here = (p) => new URL(p, import.meta.url)
const read = (p) => fs.readFileSync(here(p), 'utf8')
/** The page's script, joined in this order into one scope: a file reads the names of those before it, and at run time all of them. */
export const SCRIPTS = ['setup.js', 'timeline.js', 'players.js', 'state.js', 'draw.js', 'camera.js', 'ui.js', 'sound.js', 'host.js']
/** The files the page is made of, for a watcher. */
export const PAGE_SOURCES = ['./page.html', './page.css', ...SCRIPTS.map((f) => `./${f}`), './audio.json', './kits.mjs', '../shared/names-switch.js', '../shared/lang-pages.js', '../shared/look-shapes.ts', '../../src/styles/index.css'].map(here)

/** The game's Saira faces and its IBM Plex Mono at 500 (its figures), read from the game's stylesheet, each font file put in as a
 *  data URL so the page needs no request. */
export function gameFaces() {
  const all = read('../../src/styles/index.css').match(/@font-face\s*\{[^}]*\}/g) || []
  const faces = all.filter((f) => /font-family:\s*'Saira'/.test(f) || (/font-family:\s*'IBM Plex Mono'/.test(f) && /font-weight:\s*500\b/.test(f)))
  if (faces.length < 4) throw new Error('game/src/styles/index.css lacks the Saira or IBM Plex Mono 500 @font-face')
  return faces.map((f) => f.replace(/url\('\.\/fonts\/([^']+)'\)/g, (_, file) => `url(data:font/woff2;base64,${fs.readFileSync(here(`../../src/styles/fonts/${file}`)).toString('base64')})`)).join('\n')
}

/** A file's code inside one function, so none of its names meets the page's: `name` holds the `names` it returns. */
const scoped = (name, code, names) => `const ${name} = (() => {\n${code.replace(/^export /gm, '')}\nreturn { ${names} }\n})()`

export function assemblePage(data) {
  // in this order: the styles and the script hold the marks that follow
  const parts = {
    '/*__CSS__*/\n': read('./page.css'),
    '/*__SCRIPT__*/\n': SCRIPTS.map((f) => read(`./${f}`)).join(''),
    '/*__FONTS__*/': gameFaces(),
    __DATA__: JSON.stringify(data).replace(/</g, '\\u003c'),
    // the crowd recordings made by make-audio.py, base64 Opus, decoded when sound is first switched on
    __AUDIO__: JSON.stringify(JSON.parse(read('./audio.json'))),
    '/*__LOOK__*/': scoped('E_LOOK', stripTypeScriptTypes(read('../shared/look-shapes.ts')), 'headLayers, mixHex, HAIR_HEX, hairHexOf, SHORT_K, closeCut, LOOK_BEARD, skinFills, refereeTone, CLONE_LOOK, lookOf'),
    '/*__SWITCH__*/': read('../shared/names-switch.js'),
    '/*__LANG__*/': read('../shared/lang-pages.js'),
    '/*__KITS__*/': scoped('E_KITS', read('./kits.mjs'), 'matchKit, COLOURS'),
  }
  let html = read('./page.html')
  for (const [mark, text] of Object.entries(parts)) {
    if (!html.includes(mark)) throw new Error(`the match page has no ${mark.trim()}`)
    html = html.replace(mark, () => text)
  }
  return html
}
