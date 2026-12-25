// runtime-design §12.10: the sponsor's name printed on the pre-match shirt. The print colour is the first of the kit's trim,
// shorts, socks and sleeves that reaches 3:1 against every colour under it (the shirt, and the pattern's colour when it has one),
// else the first of white and black that reaches 3:1 against every one. On a striped shirt, and on a halved or sashed one where no
// single colour does, a band in the shirt colour lies behind the name, which takes the first colour reaching 3:1 against it; on a
// hooped shirt the name lies inside the middle hoop, which is the shirt colour. The name is laid out on one line or two split at
// the space nearest the middle, the font size capped so the lines fit the chest.
import type { Kit } from '../../pages/match/kits.mjs'

/** The white and black of kits.mjs, the fallbacks of the print. */
const PRINT_WHITE = '#f1efe7'
const PRINT_BLACK = '#1a1822'
/** The least contrast a print colour must keep against every colour under it (WCAG 2, SC 1.4.11). */
const PRINT_CONTRAST = 3
/** The line height of the printed lines, as a multiple of the font size. */
export const PRINT_LINE_HEIGHT = 1.2

function channel(v: number): number {
  const c = v / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

/** WCAG 2's relative luminance of a `#rrggbb` colour. */
function luminance(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16)
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

/** WCAG 2's contrast ratio of two `#rrggbb` colours, from 1 to 21. */
export function contrast(a: string, b: string): number {
  const la = luminance(a), lb = luminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

/** The first print colour that reaches 3:1 against every background, else white or black if one does, else null. */
function pick(kit: Kit, backgrounds: readonly string[]): string | null {
  for (const colour of [kit.trim, kit.shorts, kit.socks, kit.sleeve]) {
    if (backgrounds.every((bg) => contrast(colour, bg) >= PRINT_CONTRAST)) return colour
  }
  for (const colour of [PRINT_WHITE, PRINT_BLACK]) {
    if (backgrounds.every((bg) => contrast(colour, bg) >= PRINT_CONTRAST)) return colour
  }
  return null
}

/** White or black, whichever has the higher contrast with `background`. */
function fallback(background: string): string {
  return contrast(PRINT_WHITE, background) >= contrast(PRINT_BLACK, background) ? PRINT_WHITE : PRINT_BLACK
}

/** The colour of the sponsor's name printed on `kit`'s shirt, and of the band behind it, null for none. */
export function printColours(kit: Kit): { print: string; band: string | null } {
  const alone = kit.pat === 'plain' || kit.pat === 'hoops'   // the name lies on the shirt colour alone
  const both = alone || kit.pat === 'stripes' ? null : pick(kit, [kit.shirt, kit.p2])
  if (both !== null) return { print: both, band: null }
  return { print: pick(kit, [kit.shirt]) ?? fallback(kit.shirt), band: alone ? null : kit.shirt }
}

/** The chest the name is printed in, in the shirt's viewBox units. */
export interface PrintBox { width: number; height: number }
/** The printed lines and the font size they share. */
export interface PrintLayout { lines: string[]; size: number }

function fitSize(lines: readonly string[], measure: (text: string) => number, box: PrintBox): number {
  const width = Math.max(...lines.map(measure))
  const byWidth = width > 0 ? box.width / width : Infinity
  const byHeight = box.height / (lines.length * PRINT_LINE_HEIGHT)
  return Math.min(byWidth, byHeight)
}

/** The name on one line, or two split at the space nearest the middle when that gives a font size at least 1.2 times the one line's. */
export function printLines(name: string, measure: (text: string) => number, box: PrintBox): PrintLayout {
  const one = fitSize([name], measure, box)
  const middle = name.length / 2
  let splitAt = -1
  let nearest = Infinity
  for (let i = 0; i < name.length; i++) {
    if (name[i] !== ' ') continue
    const d = Math.abs(i - middle)
    if (d < nearest) { nearest = d; splitAt = i }
  }
  if (splitAt < 0) return { lines: [name], size: one }
  const lines = [name.slice(0, splitAt).trim(), name.slice(splitAt + 1).trim()]
  if (lines.some((line) => line.length === 0)) return { lines: [name], size: one }
  const two = fitSize(lines, measure, box)
  return two >= 1.2 * one ? { lines, size: two } : { lines: [name], size: one }
}

/** A box in pixels or viewBox units. */
export interface Box { x: number; y: number; width: number; height: number }
/** The transparency of a logo and the box its ink fills, null when it has none. */
export interface LogoInk { transparent: boolean; ink: Box | null }
/** The share of a logo's pixels under half opacity at which it is printed from its shape. */
export const LOGO_TRANSPARENT_SHARE = 0.1
/** How far a pixel's r, g or b must differ from the top-left pixel's to be ink on an opaque logo. */
export const LOGO_INK_DIFF = 32

/** The ink of an RGBA row-major logo: transparent when a tenth of its pixels are under half opacity, its ink box or null. */
export function logoInk(data: ArrayLike<number>, width: number, height: number): LogoInk {
  const total = width * height
  if (total <= 0) return { transparent: false, ink: null }
  let low = 0
  for (let i = 3; i < total * 4; i += 4) if (data[i] < 128) low++
  const transparent = low / total >= LOGO_TRANSPARENT_SHARE
  const r0 = data[0], g0 = data[1], b0 = data[2]
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      if (data[i + 3] < 128) continue
      if (!transparent) {
        const diff = Math.abs(data[i] - r0) > LOGO_INK_DIFF || Math.abs(data[i + 1] - g0) > LOGO_INK_DIFF || Math.abs(data[i + 2] - b0) > LOGO_INK_DIFF
        if (!diff) continue
      }
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
  }
  if (minX === Infinity) return { transparent, ink: null }
  return { transparent, ink: { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 } }
}

/** The ink box grown by a tenth of its height on every side, clipped to the logo, or the whole logo when ink is null. */
export function logoCrop(ink: Box | null, width: number, height: number): Box {
  if (ink === null) return { x: 0, y: 0, width, height }
  const margin = ink.height / 10
  const x = Math.max(0, ink.x - margin)
  const y = Math.max(0, ink.y - margin)
  const right = Math.min(width, ink.x + ink.width + margin)
  const bottom = Math.min(height, ink.y + ink.height + margin)
  return { x, y, width: right - x, height: bottom - y }
}

/** The crop scaled to fit the chest and centred on its centre. */
export function logoPlace(crop: Box, chest: { cx: number; cy: number; width: number; height: number }): Box {
  const scale = Math.min(chest.width / crop.width, chest.height / crop.height)
  const w = crop.width * scale, h = crop.height * scale
  return { x: chest.cx - w / 2, y: chest.cy - h / 2, width: w, height: h }
}

/** The share of border pixels that must lie near one colour for the background to be keyed out. */
export const LOGO_BORDER_SHARE = 0.9
/** The RGB distance within which a pixel counts as the background's colour. */
export const LOGO_BORDER_NEAR = 24
/** The RGB distance at or under which a pixel turns transparent when the background is keyed out. */
export const LOGO_KEY_CLEAR = 36
/** The RGB distance at or over which a pixel keeps its opacity when the background is keyed out. */
export const LOGO_KEY_SOLID = 72
/** The share of non-background pixels between NEAR and SOLID at which the key is refused. */
export const LOGO_KEY_LOST = 0.25

/** The background colour of an RGBA row-major logo when its border is mostly one colour, else null. */
export function logoBackground(data: ArrayLike<number>, width: number, height: number): [number, number, number] | null {
  if (width <= 0 || height <= 0) return null
  const bins = new Map<number, { n: number; r: number; g: number; b: number }>()
  let border = 0
  const visit = (x: number, y: number) => {
    border++
    const i = (y * width + x) * 4
    const r = data[i], g = data[i + 1], b = data[i + 2]
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
    const bin = bins.get(key)
    if (bin) { bin.n++; bin.r += r; bin.g += g; bin.b += b }
    else bins.set(key, { n: 1, r, g, b })
  }
  for (let x = 0; x < width; x++) visit(x, 0)
  if (height > 1) for (let x = 0; x < width; x++) visit(x, height - 1)
  for (let y = 1; y < height - 1; y++) {
    visit(0, y)
    if (width > 1) visit(width - 1, y)
  }
  let best: { n: number; r: number; g: number; b: number } | null = null
  for (const bin of bins.values()) if (best === null || bin.n > best.n) best = bin
  if (best === null) return null
  const candidate: [number, number, number] = [Math.round(best.r / best.n), Math.round(best.g / best.n), Math.round(best.b / best.n)]
  let near = 0
  const [cr, cg, cb] = candidate
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (y !== 0 && y !== height - 1 && x !== 0 && x !== width - 1) continue
      const i = (y * width + x) * 4
      if (data[i + 3] < 128) continue
      const dr = data[i] - cr, dg = data[i + 1] - cg, db = data[i + 2] - cb
      if (Math.sqrt(dr * dr + dg * dg + db * db) <= LOGO_BORDER_NEAR) near++
    }
  }
  return near / border >= LOGO_BORDER_SHARE ? candidate : null
}

/** The RGBA pixels with the background keyed out and its edge faded, or null when the key is refused. */
export function logoKey(data: ArrayLike<number>, width: number, height: number, bg: [number, number, number]): Uint8ClampedArray | null {
  const total = width * height
  if (total <= 0) return null
  const [br, bgc, bb] = bg
  let between = 0, ink = 0
  for (let i = 0; i < total * 4; i += 4) {
    const dr = data[i] - br, dg = data[i + 1] - bgc, db = data[i + 2] - bb
    const d = Math.sqrt(dr * dr + dg * dg + db * db)
    if (d >= LOGO_KEY_SOLID) ink++
    else if (d > LOGO_BORDER_NEAR) between++
  }
  if (ink === 0 || between / (between + ink) > LOGO_KEY_LOST) return null
  const out = new Uint8ClampedArray(total * 4)
  const span = LOGO_KEY_SOLID - LOGO_KEY_CLEAR
  for (let i = 0; i < total * 4; i += 4) {
    const dr = data[i] - br, dg = data[i + 1] - bgc, db = data[i + 2] - bb
    const d = Math.sqrt(dr * dr + dg * dg + db * db)
    const keep = Math.min(1, Math.max(0, (d - LOGO_KEY_CLEAR) / span))
    out[i] = data[i]
    out[i + 1] = data[i + 1]
    out[i + 2] = data[i + 2]
    out[i + 3] = Math.round(data[i + 3] * keep)
  }
  return out
}
