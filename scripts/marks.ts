// The marks of the game, the newspaper and the 14 competitions, and the app icon (docs/style-guide.md §6b).
// Every mark is drawn here as flat polygons in the guide's tokens and written as a hand-readable SVG of plain `M … L … Z` paths,
// one path a colour, with no text, no font, no image and no gradient. Each mark sits on its own plate, cut as the guide's panel
// (the top-right corner sliced) and edged by the crest's two-band rim, so it reads on a light page as on the dark one.
//   node scripts/marks.ts            writes game/src/assets/marks/*.svg
//   node scripts/marks.ts --png      also renders the icon's PNGs with headless Chromium (CHROME overrides the path)
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export type Ring = number[]
export type Part = 'rim' | 'field' | 'mark'
export interface Piece { part: Part; fill: string; rings: Ring[] }
export interface Mark { file: string; title: string; viewBox: [number, number]; pieces: Piece[] }

/** The guide's tokens the marks use (§2). */
export const T = {
  bg: '#0e0b09', shade: '#140f0c', line: '#55453a', text: '#f2e8d8', muted: '#bba98f',
  accent: '#ffae2e', onAccent: '#1a1006', rust: '#a4581e',
} as const
/** The page colours a mark must read on: the dark page and the lightest token, `text`. */
export const PAGES = { dark: T.bg, light: T.text } as const

/** The four blocs in league order (WM-124), with the colour of the intro's machines (§8) and the Latin genitive of the names. */
export const BLOCS = [
  { name: 'Mare Nostrum', gen: 'Maris Nostri', colour: '#f2711c', oxide: '#7a3a16' },
  { name: 'Oceanus', gen: 'Oceani', colour: '#14c8b4', oxide: '#2c5e55' },
  { name: 'Septentrio', gen: 'Septentrionis', colour: '#e8264a', oxide: '#6a2228' },
  { name: 'Novus Orbis', gen: 'Novi Orbis', colour: '#e8c81e', oxide: '#7a6420' },
] as const

const slug = (s: string) => s.toLowerCase().replace(/[^a-z]+/g, '-')

/** The 14 competitions by engine id (runtime-design §19.1): 2 × league + tier, 8 + league for a league cup, 12 and 13. */
export const COMPETITIONS: { id: number; name: string; file: string }[] = [
  ...BLOCS.flatMap((b, l) => ['Prima', 'Secunda'].map((t, tier) => ({ id: 2 * l + tier, name: `Liga ${t} ${b.gen}` }))),
  ...BLOCS.map((b, l) => ({ id: 8 + l, name: `Calix ${b.gen}` })),
  { id: 12, name: 'Calix Victorum' },
  { id: 13, name: 'Calix Bellatorum' },
].map((c) => ({ ...c, file: `${slug(c.name)}.svg` }))

// ── geometry ──

const area = (r: Ring) => { let a = 0; for (let i = 0, n = r.length / 2; i < n; i++) { const j = (i + 1) % n; a += r[2 * i] * r[2 * j + 1] - r[2 * j] * r[2 * i + 1] } return a / 2 }

/** A convex ring moved inwards by d on every edge, its corners mitred. */
export function inset(r: Ring, d: number): Ring {
  const n = r.length / 2, s = Math.sign(area(r)), lines: [number, number, number, number][] = []
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, dx = r[2 * j] - r[2 * i], dy = r[2 * j + 1] - r[2 * i + 1], len = Math.hypot(dx, dy)
    const nx = (-dy / len) * s, ny = (dx / len) * s
    lines.push([r[2 * i] + nx * d, r[2 * i + 1] + ny * d, dx, dy])
  }
  const out: Ring = []
  for (let i = 0; i < n; i++) {
    const [x1, y1, dx1, dy1] = lines[(i + n - 1) % n], [x2, y2, dx2, dy2] = lines[i]
    const den = dx1 * dy2 - dy1 * dx2, t = ((x2 - x1) * dy2 - (y2 - y1) * dx2) / den
    out.push(x1 + dx1 * t, y1 + dy1 * t)
  }
  return out
}

/** The part of a ring on the side of the line a·x + b·y ≤ c (Sutherland–Hodgman). */
function clip(r: Ring, a: number, b: number, c: number): Ring {
  const out: Ring = [], n = r.length / 2, f = (i: number) => a * r[2 * i] + b * r[2 * i + 1] - c
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, fi = f(i), fj = f(j)
    if (fi <= 0) out.push(r[2 * i], r[2 * i + 1])
    if ((fi < 0 && fj > 0) || (fi > 0 && fj < 0)) {
      const t = fi / (fi - fj)
      out.push(r[2 * i] + (r[2 * j] - r[2 * i]) * t, r[2 * i + 1] + (r[2 * j + 1] - r[2 * i + 1]) * t)
    }
  }
  return out
}

/** A regular polygon of n corners, radius r round (cx, cy), the first corner at angle a0 (degrees, y down). */
function regular(n: number, cx: number, cy: number, r: number, a0: number): Ring {
  const out: Ring = []
  for (let k = 0; k < n; k++) { const a = ((a0 + (360 * k) / n) * Math.PI) / 180; out.push(cx + r * Math.cos(a), cy + r * Math.sin(a)) }
  return out
}

/** Rings drawn in a box of `size` units, scaled by s and moved so the box's centre lands on (cx, cy). */
const place = (rings: Ring[], size: number, s: number, cx: number, cy: number): Ring[] =>
  rings.map((r) => r.map((v, i) => (i % 2 === 0 ? cx + (v - size / 2) * s : cy + (v - size / 2) * s)))
const move = (rings: Ring[], dx: number, dy: number, s = 1): Ring[] => rings.map((r) => r.map((v, i) => (i % 2 === 0 ? dx + v * s : dy + v * s)))

// ── letters: capitals 10 units wide and 16 high, strokes 3.5, corners chamfered 3, as the guide's cut plates ──

const W = 10, H = 16, S = 3.5, C = 3
const GLYPHS: Record<string, Ring[]> = {
  F: [[C, 0, W, 0, W, S, S, S, S, 6.25, W - 1, 6.25, W - 1, 9.75, S, 9.75, S, H, 0, H, 0, C]],
  E: [[C, 0, W, 0, W, S, S, S, S, 6.25, W - 1, 6.25, W - 1, 9.75, S, 9.75, S, H - S, W, H - S, W, H, 0, H, 0, C]],
  L: [[0, 0, S, 0, S, H - S, W, H - S, W, H, C, H, 0, H - C]],
  T: [[0, 0, W, 0, W, S, (W + S) / 2, S, (W + S) / 2, H, (W - S) / 2, H, (W - S) / 2, S, 0, S]],
  O: [[C, 0, W - C, 0, W, C, W, H - C, W - C, H, C, H, 0, H - C, 0, C], [S, S, W - S, S, W - S, H - S, S, H - S]],
  A: [[0, H, 0, C, C, 0, W - C, 0, W, C, W, H, W - S, H, W - S, 9.75, S, 9.75, S, H], [S, S, W - S, S, W - S, 6.5, S, 6.5]],
  B: [[0, 0, W - C, 0, W, C, W, 6.5, W - 1.5, 8, W, 9.5, W, H - C, W - C, H, 0, H], [S, S, W - S, S, W - S, 6.5, S, 6.5], [S, 9.5, W - S, 9.5, W - S, H - S, S, H - S]],
  R: [[0, H, 0, 0, W - C, 0, W, C, W, 7.5, W - 2.5, 10, W, 12.5, W, H, W - S, H, W - S, 13, 4, 10, S, 10, S, H], [S, S, W - S, S, W - S, 6.5, S, 6.5]],
  N: [[0, H, 0, 0, S, 0, W - S, H - 6, W - S, 0, W, 0, W, H, W - S, H, S, 6, S, H]],
}
const GAP = 1.5, SPACE = 5

/** A word's rings from (0, 0), and its width in letter units. */
function word(s: string): { rings: Ring[]; width: number } {
  const rings: Ring[] = []
  let x = 0
  for (const ch of s) {
    if (ch === ' ') { x += SPACE - GAP; continue }
    rings.push(...move(GLYPHS[ch], x, 0))
    x += W + GAP
  }
  return { rings, width: x - GAP }
}

// ── signs, each in a 100-unit box ──

/** Mare Nostrum: the sun on the sea, the upper half of an octagon over one slanted bar. */
const sunSea: Ring[] = [
  [4, 62, ...regular(8, 50, 62, 46, 22.5).reduce<[number, number][]>((a, v, i, r) => (i % 2 === 0 && r[i + 1] < 62 ? [...a, [v, r[i + 1]]] : a), [])
    .sort((p, q) => p[0] - q[0]).flat(), 96, 62],
  [8, 72, 98, 72, 92, 88, 2, 88],
]
/** Oceanus: two zigzag waves. */
const wave = (y: number): Ring => [6, y + 14, 28, y, 50, y + 14, 72, y, 94, y + 14, 94, y + 28, 72, y + 14, 50, y + 28, 28, y + 14, 6, y + 28]
const waves: Ring[] = [wave(14), wave(52)]
/** Septentrio: the north star, four points. */
const northStar: Ring[] = [[50, 2, 62, 38, 98, 50, 62, 62, 50, 98, 38, 62, 2, 50, 38, 38]]
/** Novus Orbis: a globe, an octagon parted by its equator and its meridian. */
const globe: Ring[] = (() => {
  const outer = regular(8, 50, 50, 48, 22.5), inner = regular(8, 50, 50, 34, 22.5), b = 6
  const q = (sx: number, sy: number) => clip(clip(inner, -sx, 0, -sx * 50 - b), 0, -sy, -sy * 50 - b)
  return [outer, q(1, 1), q(-1, 1), q(1, -1), q(-1, -1)]
})()
const SIGNS = [sunSea, waves, northStar, globe]

/** Calix Victorum's charge: a five-pointed star. */
const star5: Ring[] = [(() => { const r: Ring = []; for (let k = 0; k < 10; k++) { const a = ((-90 + 36 * k) * Math.PI) / 180, d = k % 2 ? 21 : 50; r.push(50 + d * Math.cos(a), 54 + d * Math.sin(a)) } return r })()]
/** Calix Bellatorum's charge: two blades crossed in saltire. */
const saltire: Ring[] = [(() => {
  const a = 11, l = 48, cross = [-a, -l, a, -l, a, -a, l, -a, l, a, a, a, a, l, -a, l, -a, a, -l, a, -l, -a, -a, -a], c = Math.SQRT1_2
  return cross.reduce<number[]>((r, v, i) => (i % 2 ? [...r, 50 + (cross[i - 1] - v) * c, 50 + (cross[i - 1] + v) * c] : r), [])
})()]

/** The calix, a chalice in a 100-unit box: an octagonal bowl, a stem and a foot. */
const CUP: Ring = [16, 6, 84, 6, 84, 28, 72, 46, 57, 53, 57, 68, 72, 72, 78, 86, 22, 86, 28, 72, 43, 68, 43, 53, 28, 46, 16, 28]

// ── the plate ──

/** The plate of every square mark, the guide's panel: the top-right corner sliced. */
export const PLATE: Ring = [0, 0, 80, 0, 100, 20, 100, 100, 0, 100]
/** The crest's rim (§6): `bg` 4.5 units, then `line` 3.5, then the field. */
function plate(outer: Ring, field: string, rim: string = T.line): Piece[] {
  return [
    { part: 'rim', fill: T.bg, rings: [outer] },
    { part: 'rim', fill: rim, rings: [inset(outer, 4.5)] },
    { part: 'field', fill: field, rings: [inset(outer, 8)] },
  ]
}

function division(league: number, tier: number): Piece[] {
  // a dark plate, the bloc's colour oxidised on a Liga Prima's rim, full colour only on the sign
  const b = BLOCS[league], prima = tier === 0
  const pips: Ring[] = prima ? [[34, 80, 70, 80, 66, 88, 30, 88]] : [[25, 80, 47, 80, 43, 88, 21, 88], [57, 80, 79, 80, 75, 88, 53, 88]]
  return [...plate(PLATE, T.shade, prima ? b.oxide : T.line), { part: 'mark', fill: b.colour, rings: [...place(SIGNS[league], 100, 0.54, 50, 44), ...pips] }]
}

function leagueCup(league: number): Piece[] {
  // a pewter cup on a dark plate, the bloc's oxide on the rim and its sign in full colour on the bowl
  const b = BLOCS[league]
  return [
    ...plate(PLATE, T.shade, b.oxide),
    { part: 'mark', fill: T.muted, rings: place([CUP], 100, 0.76, 50, 52) },
    { part: 'mark', fill: T.shade, rings: place(SIGNS[league], 100, 0.25, 50, 52 + (26 - 50) * 0.76) },
  ]
}

function continental(cup: 0 | 1): Piece[] {
  const metal = cup === 0 ? T.accent : T.muted, charge = cup === 0 ? star5 : saltire
  const chips = BLOCS.map((b, l): Piece => { const x = 22 + l * 14.5; return { part: 'mark', fill: b.colour, rings: [[x + 2, 80, x + 13, 80, x + 11, 88, x, 88]] } })
  return [
    ...plate(PLATE, T.shade),
    { part: 'mark', fill: metal, rings: place([CUP], 100, 0.7, 50, 42) },
    { part: 'mark', fill: T.onAccent, rings: place(charge, 100, 0.28, 50, 42 + (27 - 50) * 0.7) },
    ...chips,
  ]
}

function newspaper(): Piece[] {
  return [
    ...plate(PLATE, T.shade),
    { part: 'mark', fill: T.text, rings: [[20, 14, 66, 14, 80, 28, 80, 86, 20, 86]] },
    { part: 'mark', fill: T.bg, rings: [[27, 21, 62, 21, 62, 35, 27, 35]] },
    { part: 'mark', fill: T.rust, rings: [[27, 42, 73, 42, 73, 51, 27, 51]] },
    { part: 'mark', fill: T.line, rings: [[27, 57, 73, 57, 73, 62, 27, 62], [27, 67, 73, 67, 73, 72, 27, 72], [27, 77, 58, 77, 58, 82, 27, 82]] },
  ]
}

/** The monogram FR, letters `h` units high, centred on (cx, cy), in the wordmark's two colours: F in `text`, R in `accent`. */
function monogram(h: number, cx: number, cy: number): Piece[] {
  const { width } = word('FR'), s = h / H, x = cx - (width * s) / 2, y = cy - h / 2
  return [
    { part: 'mark', fill: T.text, rings: move(word('F').rings, x, y, s) },
    { part: 'mark', fill: T.accent, rings: move(word('R').rings, x + (W + GAP) * s, y, s) },
  ]
}

function game(): Piece[] {
  return [...plate(PLATE, T.shade), ...monogram(52, 50, 52)]
}

/** The wordmark on a plate slanted as the guide's buttons: FOOTBALL in `text`, REBORN in `accent`. */
function wordmark(): Mark {
  const a = word('FOOTBALL'), b = word('REBORN'), pad = 14, h = 34, w = a.width + SPACE + b.width + 2 * pad
  const outer: Ring = [8, 0, w, 0, w - 8, h, 0, h], y = (h - H) / 2
  return {
    file: 'game-wordmark.svg', title: 'Football Reborn', viewBox: [w, h],
    pieces: [
      ...plate(outer, T.shade),
      { part: 'mark', fill: T.text, rings: move(a.rings, pad, y) },
      { part: 'mark', fill: T.accent, rings: move(b.rings, pad + a.width + SPACE, y) },
    ],
  }
}

/** The app icon to be masked: `bg` to the edges and the monogram inside the central circle of radius 40 (the maskable safe zone). */
function maskable(): Mark {
  return {
    file: 'icon-maskable.svg', title: 'Football Reborn', viewBox: [100, 100],
    pieces: [{ part: 'field', fill: T.bg, rings: [[0, 0, 100, 0, 100, 100, 0, 100]] }, ...monogram(40, 50, 50)],
  }
}

export function allMarks(): Mark[] {
  const square = (file: string, title: string, pieces: Piece[]): Mark => ({ file, title, viewBox: [100, 100], pieces })
  return [
    square('game.svg', 'Football Reborn', game()),
    wordmark(),
    square('newspaper.svg', 'The newspaper', newspaper()),
    ...COMPETITIONS.map((c) => square(c.file, c.name,
      c.id < 8 ? division(c.id >> 1, c.id & 1) : c.id < 12 ? leagueCup(c.id - 8) : continental((c.id - 12) as 0 | 1))),
    square('icon.svg', 'Football Reborn', game()),
    maskable(),
  ]
}

// ── SVG ──

const num = (v: number) => String(Math.round(v * 100) / 100)
const d = (rings: Ring[]) => rings.map((r) => `M${r.map(num).reduce<string[]>((a, v, i) => (i % 2 ? [...a.slice(0, -1), `${a[a.length - 1]} ${v}`] : [...a, v]), []).join(' L')} Z`).join(' ')

export function markSvg(m: Mark): string {
  const [w, h] = m.viewBox
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${num(w)} ${num(h)}" role="img" aria-label="${m.title}">`,
    `  <title>${m.title}</title>`,
    ...m.pieces.map((p) => `  <path data-part="${p.part}" fill="${p.fill}" fill-rule="evenodd" d="${d(p.rings)}"/>`),
    '</svg>',
    '',
  ].join('\n')
}

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const MARKS_DIR = path.join(ROOT, 'game/src/assets/marks')
/** The icon's PNGs: [file, svg, px]. */
export const ICON_PNGS: [string, string, number][] = [
  ['icon-192.png', 'icon.svg', 192], ['icon-512.png', 'icon.svg', 512],
  ['icon-maskable-192.png', 'icon-maskable.svg', 192], ['icon-maskable-512.png', 'icon-maskable.svg', 512],
]

function chrome(): string {
  if (process.env.CHROME) return process.env.CHROME
  const base = path.join(os.homedir(), '.cache/ms-playwright')
  const dir = fs.readdirSync(base).filter((d) => d.startsWith('chromium_headless_shell-')).sort().pop()
  if (!dir) throw new Error('no headless Chromium under ~/.cache/ms-playwright; set CHROME')
  const sub = fs.readdirSync(path.join(base, dir)).find((d) => d.startsWith('chrome-'))!
  return path.join(base, dir, sub, 'chrome-headless-shell')
}

function renderPngs(): void {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR ?? os.tmpdir(), 'marks-'))
  try {
    for (const [png, svg, px] of ICON_PNGS) {
      const html = path.join(tmp, `${png}.html`)
      fs.writeFileSync(html, `<!doctype html><html><head><style>html,body{margin:0;background:transparent}img{display:block;width:${px}px;height:${px}px}</style></head><body><img src="file://${path.join(MARKS_DIR, svg)}"></body></html>`)
      execFileSync(chrome(), ['--headless', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--default-background-color=00000000',
        `--window-size=${px},${px}`, `--screenshot=${path.join(MARKS_DIR, png)}`, `file://${html}`], { stdio: 'ignore' })
    }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
}

// ── the contact sheet ──

export const SHEET = path.join(ROOT, 'build/marks.html')

/** build/marks.html: every mark at 24 and 128 px high on the dark page and on `text`, and the icon's files. */
export function sheetHtml(marks: Mark[], pngs: Record<string, string>): string {
  const by = new Map(marks.map((m) => [m.file, m]))
  const inline = (m: Mark, h: number) => markSvg(m).trim().replace('<svg ', `<svg height="${h}" width="${num((m.viewBox[0] / m.viewBox[1]) * h)}" `)
  const cell = (m: Mark) => `<figure class="mk" data-testid="mark-${m.file.replace('.svg', '')}"><figcaption>${m.title}<small>${m.file}</small></figcaption>
${(['dark', 'light'] as const).map((pg) => `<div class="row ${pg}"><span class="s24">${inline(m, 24)}</span><span class="s128">${inline(m, 128)}</span></div>`).join('\n')}</figure>`
  const group = (title: string, files: string[]) => `<section><h2>${title}</h2><div class="grid">${files.map((f) => cell(by.get(f)!)).join('\n')}</div></section>`
  const icons = ICON_PNGS.map(([png, , px]) => `<figure class="ic"><figcaption>${png}<small>${px} × ${px}</small></figcaption><div class="row dark"><img src="data:image/png;base64,${pngs[png]}" width="${Math.min(px, 192)}" height="${Math.min(px, 192)}" alt="${png}"></div></figure>`).join('\n')
  const masked = ['circle', 'squircle'].map((k) => `<figure class="ic"><figcaption>maskable under a ${k} mask</figcaption><div class="row dark"><img class="${k}" src="data:image/png;base64,${pngs['icon-maskable-512.png']}" width="128" height="128" alt=""></div></figure>`).join('\n')
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Football Reborn marks</title>
<!-- Written by node scripts/marks.ts; do not edit by hand. The marks are the SVG files of game/src/assets/marks, inlined. -->
<style>
:root{--bg:${T.bg};--surface:#1d1712;--line:${T.line};--text:${T.text};--muted:${T.muted};--accent:${T.accent}}
*{box-sizing:border-box}html{background:var(--bg)}
body{margin:0;padding:16px;background:var(--bg);color:var(--text);font:500 15px/1.4 'Saira','Arial Narrow',Arial,sans-serif}
main{max-width:1200px;margin:0 auto}
h1{font-size:22px;line-height:1.1;letter-spacing:.03em;text-transform:uppercase;margin:0 0 4px}
h2{font-size:12px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);margin:24px 0 8px}
p{margin:0 0 8px;color:var(--muted);max-width:70ch}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(178px,1fr));gap:8px}
figure{margin:0;background:var(--surface);clip-path:polygon(0 0,calc(100% - 14px) 0,100% 14px,100% 100%,0 100%);padding:8px;min-width:0}
figcaption{font-size:12px;font-weight:600;letter-spacing:.04em;margin-bottom:6px;overflow-wrap:anywhere}
figcaption small{display:block;font-weight:500;color:var(--muted);letter-spacing:0}
.row{display:flex;align-items:center;gap:12px;padding:8px;overflow:hidden}
.row.dark{background:var(--bg)}.row.light{background:var(--text)}
.row svg{display:block;flex:none;max-width:100%;height:auto}
.s24 svg{height:24px}.s128{min-width:0;flex:1}.s128 svg{max-height:128px}
.wide .grid{grid-template-columns:1fr}
img{display:block;max-width:100%;height:auto}
img.circle{clip-path:circle(40% at 50% 50%)}img.squircle{clip-path:inset(4% round 24%)}
</style></head><body><main>
<h1>Marks</h1>
<p>The game, the newspaper and the 14 competitions, each drawn as flat polygons on its own plate, at 24 px and 128 px high, on the dark page (<code>bg</code>) and on the light <code>text</code>. The app icon follows, as the PNGs the game installs.</p>
${group('The game', ['game.svg'])}
<div class="wide">${group('The wordmark', ['game-wordmark.svg'])}</div>
${group('The newspaper', ['newspaper.svg'])}
${group('Liga Prima and Liga Secunda of each league', COMPETITIONS.filter((c) => c.id < 8).map((c) => c.file))}
${group('The league cups', COMPETITIONS.filter((c) => c.id >= 8 && c.id < 12).map((c) => c.file))}
${group('The continental cups', COMPETITIONS.filter((c) => c.id >= 12).map((c) => c.file))}
${group('The app icon, SVG', ['icon.svg', 'icon-maskable.svg'])}
<section><h2>The app icon, PNG</h2><div class="grid">${icons}
${masked}</div></section>
</main></body></html>
`
}

if (import.meta.main) {
  fs.mkdirSync(MARKS_DIR, { recursive: true })
  const marks = allMarks()
  for (const m of marks) fs.writeFileSync(path.join(MARKS_DIR, m.file), markSvg(m))
  console.log(`marks: ${marks.length} SVGs in ${path.relative(ROOT, MARKS_DIR)}`)
  if (process.argv.includes('--png')) { renderPngs(); console.log(`marks: ${ICON_PNGS.length} PNGs`) }
  const pngs: Record<string, string> = {}
  for (const [png] of ICON_PNGS) { const f = path.join(MARKS_DIR, png); if (fs.existsSync(f)) pngs[png] = fs.readFileSync(f).toString('base64') }
  fs.mkdirSync(path.dirname(SHEET), { recursive: true })
  fs.writeFileSync(SHEET, sheetHtml(marks, pngs))
  console.log(`marks: ${path.relative(ROOT, SHEET)}`)
}
