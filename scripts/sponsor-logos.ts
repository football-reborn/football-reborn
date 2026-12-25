// The game's default list of shirt sponsors (runtime-design §12.10) and the invented companies' logos.
//   node scripts/sponsor-logos.ts           writes game/src/sponsors/default-list.json and game/src/assets/sponsors/<slug>.svg
//   node scripts/sponsor-logos.ts --check   exits 1 when a written file differs from what the script would write
// The 48 slots are WM-239's brand indices. The default list leaves out FREE_SLOTS, free for a publisher's own sponsors; the game
// shows the setting's invented companies (game/src/i18n/sponsors.ts) there, in text. The other 43 have a logo drawn here: a flat
// mark on one plate, in the palette of docs/style-guide.md. Each invented company has a mark of its own shape, the trade guiding
// the shape it gets (cold, water, movement and so on); outputs() refuses to write two marks of one shape once their fills are
// ignored.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { SPONSOR_NAMES } from '../game/src/i18n/sponsors.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ASSETS = path.join(ROOT, 'game/src/assets/sponsors')
const LIST = path.join(ROOT, 'game/src/sponsors/default-list.json')

/** Slots the default list leaves out, free for a publisher's own sponsors; the game shows the setting's invented company there, in text. */
export const FREE_SLOTS: readonly number[] = [3, 13, 23, 33, 43]

const PLATE = '#1d1712', TEXT = '#f2e8d8', MUTED = '#bba98f'

type Family = 'cold' | 'sun' | 'water' | 'move' | 'dome' | 'signal' | 'metal' | 'shield' | 'cross' | 'leaf' | 'weave' | 'gear' | 'battery' | 'shade'

/** The mark's family by the trade the name ends with. */
const TRADES: [RegExp, Family][] = [
  [/Cooling|Ice|Coolant|Coolers/, 'cold'], [/Energy|Power|Solar|Fusion|Heat/, 'sun'],
  [/Water|Hydro|Desalination|Purifiers|Filters|Pumps|Systems/, 'water'], [/Lines|Freight|Haulage|Transit|Cargo|Shipping|Air|Colonial/, 'move'],
  [/Habitats|Domes|Greenhouses/, 'dome'], [/Signal|Relay|Orbital|Arrays|Optics/, 'signal'], [/Metals|Alloys|Mining|Salt/, 'metal'],
  [/Insurance|Credit/, 'shield'], [/Medical/, 'cross'], [/Foods|Seeds/, 'leaf'], [/Textiles/, 'weave'], [/Robotics|Drives/, 'gear'],
  [/Batteries/, 'battery'], [/Shade/, 'shade'],
]

/** Each family's colours from the style guide, taken in turn by the family's marks. */
const COLOURS: Record<Family, string[]> = {
  cold: ['#7fbcdc', '#2fe8f2'], sun: ['#ffae2e', '#ecc42a', '#ff8a3d'], water: ['#3a72c8', '#2fe8f2', '#7fbcdc'],
  move: ['#c87a28', '#ff8a3d', '#a4581e'], dome: ['#9bd65e', '#50b04a'], signal: ['#8054c0', '#2fe8f2', '#ec729c'],
  metal: ['#a59c8c', '#c87a28'], shield: ['#3a72c8', '#ecc42a'], cross: ['#ff4b3a'], leaf: ['#9bd65e', '#50b04a'],
  weave: ['#ec729c'], gear: ['#ffae2e', '#a59c8c'], battery: ['#9bd65e'], shade: ['#8054c0'],
}

const poly = (fill: string, pts: number[]) => `<polygon fill="${fill}" points="${pts.join(' ')}"/>`
const ring = (cx: number, cy: number, r1: number, r2: number, n: number, turn = 0) =>
  Array.from({ length: n * 2 }, (_, i) => {
    const a = turn + (Math.PI * i) / n, r = i % 2 ? r2 : r1
    return [Math.round((cx + r * Math.sin(a)) * 10) / 10, Math.round((cy - r * Math.cos(a)) * 10) / 10]
  }).flat()

/** The mark, drawn in a 64×64 box: the family's shapes in turn, so every company of a trade has a silhouette of its own. */
function mark(family: Family, i: number, c: string): string {
  const shapes: Record<Family, (() => string)[]> = {
    cold: [
      () => poly(c, [32, 2, 58, 17, 58, 47, 32, 62, 6, 47, 6, 17]) + poly(PLATE, [32, 18, 44, 25, 44, 39, 32, 46, 20, 39, 20, 25]),
      () => poly(c, ring(32, 32, 31, 14, 6)),
      () => poly(c, [32, 2, 60, 32, 32, 62, 4, 32]) + poly(PLATE, [32, 16, 46, 32, 32, 48, 18, 32]),
      () => poly(c, [8, 6, 22, 6, 15, 30]) + poly(c, [25, 6, 39, 6, 32, 44]) + poly(c, [42, 6, 56, 6, 49, 34]),
      () => poly(c, ring(32, 32, 31, 10, 4)),
    ],
    sun: [
      () => poly(c, ring(32, 36, 27, 27, 6)) + poly(PLATE, ring(32, 36, 17, 17, 6))
        + poly(PLATE, [25, 2, 39, 2, 39, 30, 25, 30]) + poly(c, [29, 4, 35, 4, 35, 36, 29, 36]),
      () => poly(c, [36, 2, 12, 36, 28, 36, 22, 62, 52, 24, 34, 24]),
      () => poly(c, ring(32, 32, 31, 20, 12)),
      () => poly(c, [12, 33, 14, 30, 7, 23, 4, 28]) + poly(c, [20, 26, 23, 25, 20, 15, 15, 18])
        + poly(c, [30, 23, 34, 23, 35, 13, 29, 13]) + poly(c, [41, 25, 44, 26, 49, 18, 44, 15])
        + poly(c, [50, 30, 52, 33, 60, 28, 57, 23])
        + poly(c, [8, 48, 10, 39, 16, 31, 24, 26, 32, 24, 40, 26, 48, 31, 54, 39, 56, 48])
        + poly(c, [2, 46, 62, 46, 62, 52, 2, 52]),
      () => poly(c, [14, 60, 10, 48, 12, 36, 18, 20, 25, 34, 32, 2, 39, 34, 46, 20, 52, 36, 54, 48, 50, 60, 32, 62]),
    ],
    water: [
      () => poly(c, [32, 2, 50, 28, 56, 42, 50, 54, 40, 61, 24, 61, 14, 54, 8, 42, 14, 28]),
      () => poly(c, [20, 4, 32, 24, 36, 36, 32, 48, 20, 56, 8, 48, 4, 36, 8, 24]) + poly(c, [46, 22, 56, 38, 60, 48, 56, 56, 46, 62, 36, 56, 32, 48, 36, 38]),
      () => poly(c, [32, 2, 53, 11, 62, 32, 53, 53, 32, 62, 11, 53, 2, 32, 11, 11])
        + poly(PLATE, [32, 9, 49, 16, 55, 32, 49, 48, 32, 55, 15, 48, 9, 32, 15, 16])
        + poly(c, [32, 18, 45, 23, 49, 32, 45, 41, 32, 46, 19, 41, 15, 32, 19, 23])
        + poly(PLATE, [32, 24, 41, 27, 43, 32, 41, 37, 32, 40, 23, 37, 21, 32, 23, 27])
        + poly(c, [32, 28, 36, 32, 32, 36, 28, 32]),
      () => poly(c, [4, 6, 60, 6, 42, 36, 36, 36, 36, 60, 28, 60, 28, 36, 22, 36]),
      () => poly(c, [4, 18, 12, 10, 20, 18, 28, 26, 36, 18, 44, 10, 52, 18, 60, 10, 60, 20, 52, 28, 44, 20, 36, 28, 28, 36, 20, 28, 12, 20, 4, 28])
        + poly(c, [4, 40, 12, 32, 20, 40, 28, 48, 36, 40, 44, 32, 52, 40, 60, 32, 60, 42, 52, 50, 44, 42, 36, 50, 28, 58, 20, 50, 12, 42, 4, 50]),
      () => poly(c, [32, 2, 50, 28, 56, 42, 50, 54, 40, 61, 24, 61, 14, 54, 8, 42, 14, 28])
        + poly(PLATE, [32, 18, 46, 34, 48, 42, 44, 50, 38, 55, 26, 55, 20, 50, 16, 42, 18, 34]),
      () => poly(c, [12, 12, 22, 26, 25, 34, 22, 42, 12, 50, 2, 42, 0, 34, 2, 26])
        + poly(c, [32, 10, 42, 24, 45, 32, 42, 40, 32, 48, 22, 40, 19, 32, 22, 24])
        + poly(c, [52, 16, 62, 30, 64, 38, 62, 46, 52, 54, 42, 46, 40, 38, 42, 30]),
      () => poly(c, [4, 54, 10, 38, 22, 24, 38, 14, 52, 16, 44, 26, 50, 32, 58, 26, 60, 40, 52, 54, 38, 62, 20, 62]),
    ],
    move: [
      () => poly(c, [4, 8, 24, 8, 48, 32, 24, 56, 4, 56, 28, 32]) + poly(c, [30, 8, 40, 8, 64, 32, 40, 56, 30, 56, 54, 32]),
      () => poly(c, [4, 14, 60, 14, 60, 50, 4, 50])
        + poly(PLATE, [12, 20, 18, 20, 18, 44, 12, 44]) + poly(PLATE, [24, 20, 30, 20, 30, 44, 24, 44])
        + poly(PLATE, [36, 20, 42, 20, 42, 44, 36, 44]) + poly(PLATE, [48, 20, 54, 20, 54, 44, 48, 44]),
      () => poly(c, [32, 4, 38, 24, 60, 36, 60, 44, 38, 38, 36, 54, 46, 60, 46, 64, 32, 60, 18, 64, 18, 60, 28, 54, 26, 38, 4, 44, 4, 36, 26, 24]),
      () => poly(c, [6, 62, 14, 62, 31, 8, 25, 8]) + poly(c, [50, 62, 58, 62, 39, 8, 33, 8])
        + poly(c, [18, 18, 46, 18, 46, 24, 18, 24]) + poly(c, [12, 34, 52, 34, 52, 40, 12, 40])
        + poly(c, [7, 50, 57, 50, 57, 56, 7, 56]),
      () => poly(c, [4, 12, 34, 12, 34, 4, 60, 20, 34, 36, 34, 28, 4, 28]) + poly(c, [60, 36, 30, 36, 30, 28, 4, 44, 30, 60, 30, 52, 60, 52]),
    ],
    dome: [
      () => poly(c, [4, 50, 8, 30, 20, 14, 32, 8, 44, 14, 56, 30, 60, 50]) + poly(c, [0, 54, 64, 54, 64, 62, 0, 62]) + poly(PLATE, [26, 50, 26, 36, 38, 36, 38, 50]),
      () => poly(c, [4, 58, 4, 30, 32, 6, 60, 30, 60, 58]) + poly(PLATE, [12, 50, 12, 30, 32, 14, 52, 30, 52, 50])
        + poly(c, [30, 50, 30, 14, 34, 14, 34, 50]) + poly(c, [12, 34, 52, 34, 52, 38, 12, 38]),
      () => poly(c, [4, 60, 6, 34, 18, 16, 32, 8, 46, 16, 58, 34, 60, 60])
        + poly(PLATE, [12, 56, 14, 36, 22, 22, 32, 16, 42, 22, 50, 36, 52, 56]) + poly(c, [0, 58, 64, 58, 64, 64, 0, 64]),
    ],
    signal: [
      () => poly(c, [4, 44, 18, 44, 18, 62, 4, 62]) + poly(c, [25, 26, 39, 26, 39, 62, 25, 62]) + poly(c, [46, 6, 60, 6, 60, 62, 46, 62]),
      () => poly(c, [4, 32, 16, 18, 32, 12, 48, 18, 60, 32, 48, 46, 32, 52, 16, 46])
        + poly(PLATE, [32, 20, 44, 24, 48, 32, 44, 40, 32, 44, 20, 40, 16, 32, 20, 24])
        + poly(c, [32, 28, 36, 30, 38, 32, 36, 34, 32, 36, 28, 34, 26, 32, 28, 30]),
      () => poly(c, [4, 10, 30, 32, 4, 54]) + poly(c, [60, 10, 34, 32, 60, 54]) + poly(c, [29, 10, 35, 10, 35, 54, 29, 54]),
      () => poly(c, ring(32, 32, 24, 24, 6)) + poly(PLATE, [63, 28, 57, 14, 1, 36, 7, 50])
        + poly(c, [61, 25, 58, 17, 3, 39, 6, 47]),
    ],
    metal: [
      () => poly(c, [32, 4, 60, 18, 32, 32, 4, 18]) + poly('#55453a', [4, 18, 32, 32, 32, 62, 4, 48]) + poly('#33281e', [60, 18, 60, 48, 32, 62, 32, 32]),
      () => poly(c, [32, 4, 44, 16, 32, 28, 20, 16]) + poly(c, [16, 32, 30, 46, 16, 60, 2, 46]) + poly(c, [48, 32, 62, 46, 48, 60, 34, 46]),
      () => poly(c, [4, 58, 22, 20, 34, 42, 44, 26, 60, 58]) + poly(PLATE, [22, 20, 28, 32, 16, 32]) + poly(PLATE, [44, 26, 50, 38, 38, 38]),
      () => poly(c, [18, 8, 46, 8, 52, 22, 12, 22]) + poly(c, [10, 26, 54, 26, 60, 40, 4, 40]) + poly(c, [6, 44, 58, 44, 64, 58, 0, 58]),
    ],
    leaf: [
      () => poly(c, [6, 60, 8, 34, 20, 16, 40, 6, 60, 4, 56, 26, 44, 46, 24, 56]) + poly(PLATE, [10, 58, 46, 18, 50, 20, 14, 60]),
      () => poly(c, [32, 2, 46, 16, 50, 32, 44, 48, 32, 62, 20, 48, 14, 32, 18, 16])
        + poly(PLATE, [32, 14, 38, 20, 32, 26, 26, 20]) + poly(PLATE, [32, 28, 38, 34, 32, 40, 26, 34])
        + poly(PLATE, [32, 42, 38, 48, 32, 54, 26, 48]),
    ],
    weave: [
      () => poly(c, [4, 32, 22, 8, 40, 32, 22, 56]) + poly(c, [24, 32, 42, 8, 60, 32, 42, 56]) + poly(PLATE, [20, 56, 44, 12, 48, 14, 24, 58]),
    ],
    shield: [
      () => poly(c, [6, 6, 58, 6, 58, 34, 46, 52, 32, 62, 18, 52, 6, 34]) + poly(PLATE, [32, 14, 50, 14, 50, 32, 32, 52]),
    ],
    cross: [
      () => poly(c, [22, 4, 42, 4, 42, 22, 60, 22, 60, 42, 42, 42, 42, 60, 22, 60, 22, 42, 4, 42, 4, 22, 22, 22]),
    ],
    gear: [
      () => poly(c, [16, 14, 48, 14, 56, 22, 56, 52, 48, 60, 16, 60, 8, 52, 8, 22])
        + poly(c, [30, 12, 34, 12, 34, 18, 30, 18]) + poly(c, [27, 2, 37, 2, 37, 12, 27, 12])
        + poly(PLATE, [18, 26, 28, 26, 28, 38, 18, 38]) + poly(PLATE, [36, 26, 46, 26, 46, 38, 36, 38])
        + poly(PLATE, [22, 46, 42, 46, 42, 52, 22, 52]),
      () => poly(c, ring(32, 32, 31, 24, 10, Math.PI / 10)) + poly(PLATE, ring(32, 32, 12, 12, 8)),
    ],
    battery: [
      () => poly(c, [6, 14, 52, 14, 52, 24, 60, 24, 60, 40, 52, 40, 52, 50, 6, 50]) + poly(PLATE, [32, 18, 20, 34, 30, 34, 26, 46, 40, 28, 30, 28]),
    ],
    shade: [
      () => poly(c, [4, 40, 6, 28, 12, 18, 22, 10, 32, 8, 42, 10, 52, 18, 58, 28, 60, 40]) + poly(c, [30, 40, 34, 40, 34, 62, 30, 62]),
    ],
  }
  const familyShapes = shapes[family]
  return familyShapes[i % familyShapes.length]()
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
/** Room for the name, past the mark; a line wider than this is drawn narrower. */
const ROOM = 288
const fitted = (text: string, size: number, spacing: number) =>
  text.length * (size * 0.6 + spacing) > ROOM ? ` textLength="${ROOM}" lengthAdjust="spacingAndGlyphs"` : ''

/** The invented company's logo: its mark and its name on the plate, 400×100. */
export function inventedLogo(slot: number, nth: Map<Family, number>): string {
  const name = SPONSOR_NAMES[slot]
  const family = TRADES.find(([re]) => re.test(name))?.[1]
  if (!family) throw new Error(`no mark for ${name}`)
  const i = nth.get(family) ?? 0
  nth.set(family, i + 1)
  const colour = COLOURS[family][i % COLOURS[family].length]
  const [brand, ...trade] = name.split(' ')
  const second = trade.join(' ').toUpperCase()
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="100" viewBox="0 0 400 100">`
    + `<rect width="400" height="100" fill="${PLATE}"/>`
    + `<g transform="translate(18 18)">${mark(family, i, colour)}</g>`
    + `<g font-family="Arial,Helvetica,sans-serif" font-weight="700">`
    + `<text x="98" y="52" font-size="36" fill="${TEXT}"${fitted(brand, 36, 0)}>${escape(brand)}</text>`
    + `<text x="99" y="77" font-size="15" letter-spacing="2.5" fill="${MUTED}"${fitted(second, 15, 2.5)}>${escape(second)}</text>`
    + `</g></svg>\n`
}

export const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** Every file the script writes, by its path: the 43 SVGs and the list. */
export function outputs(): Map<string, string> {
  const files = new Map<string, string>()
  const nth = new Map<Family, number>()
  const shapes = new Map<string, string>()
  const rows: string[] = []
  for (let slot = 0; slot < SPONSOR_NAMES.length; slot++) {
    if (FREE_SLOTS.includes(slot)) continue
    const name = SPONSOR_NAMES[slot]
    const file = `${slug(name)}.svg`
    const logo = inventedLogo(slot, nth)
    const markGroup = logo.match(/<g transform="translate\(18 18\)">(.*?)<\/g>/)?.[1]
    if (markGroup === undefined) throw new Error(`no mark for ${name}`)
    const shape = markGroup.replace(/fill="[^"]*"/g, '')
    const other = shapes.get(shape)
    if (other !== undefined) throw new Error(`two marks of one shape: ${other} and ${name}`)
    shapes.set(shape, name)
    files.set(path.join(ASSETS, file), logo)
    rows.push(JSON.stringify({ slot, name, logo: `/sponsors/${file}` }))
  }
  files.set(LIST, `{\n  "version": 1,\n  "sponsors": [\n    ${rows.join(',\n    ')}\n  ]\n}\n`)
  return files
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check')
  let differ = 0
  for (const [file, text] of outputs()) {
    const now = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null
    if (now === text) continue
    if (check) { console.error(`differs: ${path.relative(ROOT, file)}`); differ++ }
    else { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text) }
  }
  process.exit(differ ? 1 : 0)
}
