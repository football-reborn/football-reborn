// The marks of the game, the newspaper and the 14 competitions, and the app icon (docs/style-guide.md §6b), as the
// files in game/src/assets/marks that scripts/marks.ts writes. Fails on:
// - a competition of the world (8 divisions, 4 league cups, 2 continental cups; runtime-design §19.1) with no mark, or a
//   mark of the game, the wordmark, the newspaper or the icon missing;
// - an SVG that does not parse: XML that is not well formed, no root <svg> with a viewBox, a path that is not plain M, L and Z;
// - an SVG that carries text, a font, an image, a link, a style sheet, a gradient or a filter;
// - a piece of a mark under 3:1 (WCAG 2.2 SC 1.4.11) against a colour it lies on, measured on the painted mark;
// - a piece of a mark that shows less than AREA_MIN_PX px² on the mark 24 px high;
// - an icon PNG that is missing, not a PNG or not of its size.
// The mark is painted on a grid of half a unit, each sample taking the colour of the topmost path over it (even-odd rule).
//   node scripts/check-marks.ts [dir]      exit 1 with one line per failure
import fs from 'node:fs'
import path from 'node:path'

import { contrast } from '../game/src/components/crest.ts'
import { WM124 } from '../packages/engine/src/constants.ts'
import { CUPS } from '../packages/engine/src/cups.ts'
import { COMPETITIONS, ICON_PNGS, MARKS_DIR, type Part, type Ring } from './marks.ts'

/** The smallest size a mark is shown at: 24 px high, a table row. */
export const ROW_PX = 24
/** The least area a piece of a mark shows on the mark ROW_PX high, a 2 × 2 px patch. */
export const AREA_MIN_PX = 4
/** WCAG 2.2 SC 1.4.11, non-text contrast. */
export const MARK_CONTRAST = 3
/** The world's competitions: two divisions a league, then the cups. */
export const COMPETITION_COUNT = 2 * WM124.leagues + CUPS
/** The marks that are not a competition's. */
export const OTHER_MARKS = ['game.svg', 'game-wordmark.svg', 'newspaper.svg', 'icon.svg', 'icon-maskable.svg']

export interface MarkFailure { what: 'missing' | 'parse' | 'forbidden' | 'contrast' | 'area' | 'png'; name: string; detail: string }
export interface ParsedPath { part: Part | null; fill: string; rings: Ring[] }
export interface ParsedSvg { viewBox: [number, number, number, number]; paths: ParsedPath[] }

interface Node { name: string; attrs: Record<string, string>; children: Node[] }

/** A strict reader of the XML the marks are written in: elements, quoted attributes, text, comments; no DTD. */
export function parseXml(src: string): Node {
  let i = 0
  const root: Node = { name: '#root', attrs: {}, children: [] }, stack = [root]
  const err = (m: string) => { throw new Error(`${m} at offset ${i}`) }
  if (src.startsWith('<?xml')) { i = src.indexOf('?>') + 2; if (i < 2) err('unclosed XML declaration') }
  while (i < src.length) {
    if (src.startsWith('<!--', i)) { const e = src.indexOf('-->', i); if (e < 0) err('unclosed comment'); i = e + 3; continue }
    if (src.startsWith('<!', i)) err('declarations are not allowed')
    if (src.startsWith('</', i)) {
      const m = /^<\/([A-Za-z_][\w:.-]*)\s*>/.exec(src.slice(i)); if (!m) err('bad closing tag')
      const top = stack.pop()!; if (top.name !== m![1]) err(`</${m![1]}> closes <${top.name}>`)
      i += m![0].length; continue
    }
    if (src[i] === '<') {
      const m = /^<([A-Za-z_][\w:.-]*)/.exec(src.slice(i)); if (!m) err('bad tag')
      i += m![0].length
      const node: Node = { name: m![1], attrs: {}, children: [] }
      for (;;) {
        const ws = /^\s*/.exec(src.slice(i))![0]; i += ws.length
        if (src.startsWith('/>', i)) { i += 2; stack[stack.length - 1].children.push(node); break }
        if (src[i] === '>') { i++; stack[stack.length - 1].children.push(node); stack.push(node); break }
        const a = /^([A-Za-z_][\w:.-]*)\s*=\s*("([^"<]*)"|'([^'<]*)')/.exec(src.slice(i))
        if (!a || !ws) err(`bad attribute in <${node.name}>`)
        if (a![1] in node.attrs) err(`attribute ${a![1]} twice`)
        node.attrs[a![1]] = a![3] ?? a![4]; i += a![0].length
      }
      continue
    }
    const e = src.indexOf('<', i), text = src.slice(i, e < 0 ? undefined : e)
    if (text.trim() && stack.length === 1) err('text outside the root')
    if (/&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);)/i.test(text)) err('bad entity')
    i = e < 0 ? src.length : e
  }
  if (stack.length !== 1) err(`<${stack[stack.length - 1].name}> is not closed`)
  if (root.children.length !== 1) err('one root element expected')
  return root.children[0]
}

const FORBIDDEN_ELEMENTS = new Set(['text', 'tspan', 'textPath', 'font', 'font-face', 'image', 'use', 'style', 'script', 'foreignObject',
  'linearGradient', 'radialGradient', 'pattern', 'filter', 'mask', 'a'])

/** The SVG's viewBox and paths; throws on what is not a mark's plain flat polygons, with a `forbidden:` prefix for a banned feature. */
export function parseSvg(src: string): ParsedSvg {
  const root = parseXml(src)
  if (root.name !== 'svg') throw new Error('the root is not <svg>')
  const vb = (root.attrs.viewBox ?? '').trim().split(/[\s,]+/).map(Number)
  if (vb.length !== 4 || vb.some((v) => !Number.isFinite(v)) || vb[2] <= 0 || vb[3] <= 0) throw new Error('no viewBox of four numbers')
  const paths: ParsedPath[] = []
  const walk = (n: Node) => {
    if (FORBIDDEN_ELEMENTS.has(n.name)) throw new Error(`forbidden: <${n.name}>`)
    for (const k of Object.keys(n.attrs)) if (/href$|^font|^style$|^filter$|^mask$/.test(k)) throw new Error(`forbidden: ${k} on <${n.name}>`)
    if (n.name === 'path') {
      const fill = n.attrs.fill ?? ''
      if (!/^#[0-9a-f]{6}$/i.test(fill)) throw new Error(`a path's fill ${JSON.stringify(fill)} is not #rrggbb`)
      if (n.attrs['fill-rule'] !== 'evenodd') throw new Error('a path without fill-rule="evenodd"')
      const toks = (n.attrs.d ?? '').trim().split(/\s+|(?=[MLZ])|(?<=[MLZ])/).filter(Boolean)
      const rings: Ring[] = []
      let cur: Ring | null = null
      for (let t = 0; t < toks.length; t++) {
        const k = toks[t]
        if (k === 'M' || k === 'L') {
          const x = Number(toks[t + 1]), y = Number(toks[t + 2])
          if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error(`a path's ${k} needs two numbers`)
          if (k === 'M') { if (cur) throw new Error('a ring not closed by Z'); cur = [] } else if (!cur) throw new Error('L before M')
          cur!.push(x, y); t += 2
        } else if (k === 'Z') { if (!cur || cur.length < 6) throw new Error('a ring of fewer than three points'); rings.push(cur); cur = null }
        else throw new Error(`path command ${JSON.stringify(k)} is not M, L or Z`)
      }
      if (cur || !rings.length) throw new Error('a path with no closed ring')
      const part = n.attrs['data-part']
      paths.push({ part: part === 'rim' || part === 'field' || part === 'mark' ? part : null, fill: fill.toLowerCase(), rings })
    } else if (!['svg', 'title', 'desc', 'g'].includes(n.name)) throw new Error(`element <${n.name}> is not allowed`)
    n.children.forEach(walk)
  }
  walk(root)
  if (!paths.length) throw new Error('no path')
  return { viewBox: vb as ParsedSvg['viewBox'], paths }
}

function inside(rings: Ring[], x: number, y: number): boolean {
  let odd = false
  for (const r of rings) {
    for (let i = 0, n = r.length / 2, j = n - 1; i < n; j = i++) {
      const xi = r[2 * i], yi = r[2 * i + 1], xj = r[2 * j], yj = r[2 * j + 1]
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) odd = !odd
    }
  }
  return odd
}

const STEP = 0.5
/** Each mark piece's least contrast against a colour under it and its visible area at ROW_PX high. */
export function measure(svg: ParsedSvg): { index: number; fill: string; lowest: { ratio: number; under: string } | null; px: number }[] {
  const [x0, y0, w, h] = svg.viewBox, out = svg.paths.map((p, index) => ({ index, fill: p.fill, lowest: null as { ratio: number; under: string } | null, samples: 0 }))
  for (let y = y0 + STEP / 2; y < y0 + h; y += STEP) {
    for (let x = x0 + STEP / 2; x < x0 + w; x += STEP) {
      let top = -1, under = -1
      for (let i = svg.paths.length - 1; i >= 0; i--) {
        if (!inside(svg.paths[i].rings, x, y)) continue
        if (top < 0) top = i; else { under = i; break }
      }
      if (top < 0) continue
      const o = out[top]; o.samples++
      if (under >= 0) {
        const r = contrast(svg.paths[top].fill, svg.paths[under].fill)
        if (!o.lowest || r < o.lowest.ratio) o.lowest = { ratio: r, under: svg.paths[under].fill }
      }
    }
  }
  const px = (ROW_PX / h) ** 2 * STEP * STEP
  return out.filter((o) => svg.paths[o.index].part === 'mark').map((o) => ({ index: o.index, fill: o.fill, lowest: o.lowest, px: o.samples * px }))
}

/** The checks of one SVG file's text. */
export function checkSvg(name: string, src: string): MarkFailure[] {
  let svg: ParsedSvg
  try { svg = parseSvg(src) } catch (e) {
    const m = (e as Error).message
    return [m.startsWith('forbidden: ') ? { what: 'forbidden', name, detail: m.slice(11) } : { what: 'parse', name, detail: m }]
  }
  const out: MarkFailure[] = []
  for (const p of measure(svg)) {
    if (p.lowest && p.lowest.ratio < MARK_CONTRAST) out.push({ what: 'contrast', name, detail: `path ${p.index} ${p.fill} on ${p.lowest.under} at ${p.lowest.ratio.toFixed(2)}:1, under ${MARK_CONTRAST}:1` })
    if (p.px < AREA_MIN_PX) out.push({ what: 'area', name, detail: `path ${p.index} ${p.fill} shows ${p.px.toFixed(1)} px² at ${ROW_PX} px high, under ${AREA_MIN_PX}` })
  }
  return out
}

/** A PNG's width and height from its IHDR, or null when the bytes are not a PNG. */
export function pngSize(buf: Buffer): [number, number] | null {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  if (buf.length < 24 || sig.some((b, i) => buf[i] !== b) || buf.toString('latin1', 12, 16) !== 'IHDR') return null
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)]
}

export interface MarksResult { checked: number; failures: MarkFailure[]; lowest: { ratio: number; name: string } | null; smallest: { px: number; name: string } | null }

/** Every competition of the world has a mark; every mark of `dir` parses and reads; the icon's PNGs are there at their sizes. */
export function checkMarks(dir: string, competitions: { id: number; name: string; file: string }[] = COMPETITIONS): MarksResult {
  const res: MarksResult = { checked: 0, failures: [], lowest: null, smallest: null }
  const byId = new Map(competitions.map((c) => [c.id, c]))
  const files: [string, string][] = OTHER_MARKS.map((f) => [f, f])
  for (let id = 0; id < COMPETITION_COUNT; id++) {
    const c = byId.get(id)
    if (!c) { res.failures.push({ what: 'missing', name: `competition ${id}`, detail: 'no mark named for it' }); continue }
    files.push([c.name, c.file])
  }
  for (const [name, file] of files) {
    const f = path.join(dir, file)
    if (!fs.existsSync(f)) { res.failures.push({ what: 'missing', name, detail: `no ${file}` }); continue }
    const src = fs.readFileSync(f, 'utf8')
    res.checked++
    res.failures.push(...checkSvg(name, src))
    let svg: ParsedSvg | null = null
    try { svg = parseSvg(src) } catch { /* reported above */ }
    for (const p of svg ? measure(svg) : []) {
      if (p.lowest && (!res.lowest || p.lowest.ratio < res.lowest.ratio)) res.lowest = { ratio: p.lowest.ratio, name: `${name} (${p.fill} on ${p.lowest.under})` }
      if (!res.smallest || p.px < res.smallest.px) res.smallest = { px: p.px, name: `${name} (${p.fill})` }
    }
  }
  for (const [png, , px] of ICON_PNGS) {
    const f = path.join(dir, png)
    if (!fs.existsSync(f)) { res.failures.push({ what: 'png', name: png, detail: 'missing' }); continue }
    const size = pngSize(fs.readFileSync(f))
    if (!size) res.failures.push({ what: 'png', name: png, detail: 'not a PNG' })
    else if (size[0] !== px || size[1] !== px) res.failures.push({ what: 'png', name: png, detail: `${size[0]} × ${size[1]}, not ${px} × ${px}` })
  }
  return res
}

if (import.meta.main) {
  const dir = process.argv[2] ? path.resolve(process.argv[2]) : MARKS_DIR
  const res = checkMarks(dir)
  for (const f of res.failures) console.error(`${f.what} ${f.name}: ${f.detail}`)
  console.log(`check-marks: ${res.checked} SVGs read, ${COMPETITION_COUNT} competitions, ${ICON_PNGS.length} icon PNGs`)
  if (res.lowest) console.log(`  lowest contrast ${res.lowest.ratio.toFixed(2)}:1, ${res.lowest.name}`)
  if (res.smallest) console.log(`  smallest piece ${res.smallest.px.toFixed(1)} px² at ${ROW_PX} px high, ${res.smallest.name}`)
  console.log(`check-marks: ${res.failures.length} failure(s)`)
  process.exitCode = res.failures.length ? 1 : 0
}
