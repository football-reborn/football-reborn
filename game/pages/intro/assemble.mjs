// The game's intro page, /intro-page.html: page.html with the bundled faces, the page's language and the look's code put
// in. game/vite.config.ts serves and emits it. Continue posts { fr: 'intro-done' } to the game, which opens Start.
import fs from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'

const here = (p) => new URL(p, import.meta.url)
const FONTS = '../../src/styles/fonts/'
const LOOK = '../shared/look-shapes.ts'
const LANG = '../shared/lang-pages.js'
const LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'
const LATIN_EXT = 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF'
/** Oxanium 400 to 700 for the text, Black Ops One for the title (TITLE_FACE in page.html). */
const FACES = [
  ['Oxanium', '400 700', 'oxanium-latin-wght-400-700.woff2', LATIN],
  ['Oxanium', '400 700', 'oxanium-latin-ext-wght-400-700.woff2', LATIN_EXT],
  ['Black Ops One', '400', 'black-ops-one-latin-400-normal.woff2', LATIN],
  ['Black Ops One', '400', 'black-ops-one-latin-ext-400-normal.woff2', LATIN_EXT],
]
/** The files the page is made of, for a watcher. */
export const PAGE_SOURCES = ['./page.html', LANG, LOOK, ...FACES.map((f) => FONTS + f[2])].map(here)

const faces = () => FACES.map(([family, weight, file, range]) => `@font-face{font-family:'${family}';font-style:normal;font-display:swap;font-weight:${weight};` +
  `src:url(data:font/woff2;base64,${fs.readFileSync(here(FONTS + file)).toString('base64')}) format('woff2');unicode-range:${range}}`).join('\n')

export function assembleIntro() {
  const look = stripTypeScriptTypes(fs.readFileSync(here(LOOK), 'utf8')).replace(/^export /gm, '')
  const parts = {
    '/*__FONTS__*/': faces(),
    '/*__LANG__*/': fs.readFileSync(here(LANG), 'utf8'),
    // inside one function, so none of its names meets the page's
    '/*__LOOK__*/': `const E_LOOK = (() => {\n${look}\nreturn { headLayers, mixHex, CLONE_LOOK, lookOf, skinFills, LOOK_EDGE }\n})()`,
  }
  let html = fs.readFileSync(here('./page.html'), 'utf8')
  for (const [mark, text] of Object.entries(parts)) {
    if (!html.includes(mark)) throw new Error(`intro/page.html has no ${mark}`)
    html = html.replace(mark, () => text)
  }
  return html
}
