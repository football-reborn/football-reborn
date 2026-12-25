// WM-234: a coach's style on the sliders, his discipline and his game reading, for every coach of the pack. WM-300
// adds mentality, the sixth slider of WM-53 (1 very defensive … 5 very attacking, 3 neutral, Open Football Almanac 1.1). A
// characteristic the content pack stores (a page's sentence states it) gives his level; a slider it does not store reads the
// neutral middle (DEC-102), and a discipline or reading it does not store is drawn from the coach's id, so the runtime coach
// carries the same fields whatever their origin, and nothing in the runtime pack says which.
import { COACH_CHARACTERISTICS } from './schema.ts'

type Doc = Record<string, unknown>
const absent = (v: unknown) => v === undefined || v === null || v === ''
export const SLIDER_KINDS = ['tempo', 'width', 'pressing', 'lineHeight', 'passingStyle', 'mentality'] as const

/**
 * why a coach's stored characteristics are refused, or null: each row a kind of COACH_CHARACTERISTICS once, a whole level on
 * its scale (1–5 for a slider, −2…+2 for discipline and reading), a source (a web page or `editor`) and, from a page, its sentence.
 */
export function characteristicsError(c: Doc): string | null {
  const rows = c.characteristics
  if (absent(rows)) return null
  if (!Array.isArray(rows)) return 'characteristics is a list'
  const seen = new Set<unknown>()
  for (const r of rows as Doc[]) {
    if (typeof r !== 'object' || r === null) return 'a characteristic is a row { kind, level, source, quote }'
    if (!(COACH_CHARACTERISTICS as readonly unknown[]).includes(r.kind)) return `${String(r.kind)} is not one of ${COACH_CHARACTERISTICS.join(', ')}`
    const slider = (SLIDER_KINDS as readonly unknown[]).includes(r.kind)
    const level = r.level
    if (typeof level !== 'number' || !Number.isInteger(level) || (slider ? level < 1 || level > 5 : level < -2 || level > 2)) return `${String(r.kind)} level ${String(level)} is off its scale`
    if (seen.has(r.kind)) return `${String(r.kind)} is stated twice`
    seen.add(r.kind)
    if (absent(r.source)) return `${String(r.kind)}: no source`
    if (r.source === 'editor') continue
    if (typeof r.source !== 'string' || !/^https?:\/\/\S+$/.test(r.source)) return `${String(r.kind)}: the source ${String(r.source)} is neither a web page nor editor`
    if (absent(r.quote)) return `${String(r.kind)}: a page source with no sentence`
  }
  return null
}

/**
 * WM-234's constants: the level of a slider with no stored row (the neutral middle, 3, not one drawn from the id with
 * odds 0.07, 0.23, 0.4, 0.23, 0.07) and the spread of a drawn discipline or reading, and the four values'
 * rule on WM-1's scale: `base` stars at level 0 for a coach of `baseStars`, `perStar` less for each star under; under
 * the base `perZ` for each unit of his evidence's z; above it a straight line up to `top` at z = +`zMax`, `topPerStar` less for
 * each star under `baseStars`, so the reach above the base widens as the stars fall. z is clamped to ±`zMax`.
 */
export const WM234 = { sliderDefault: 3, drawnSd: 0.5, base: 5.75, baseStars: 7, perStar: 0.5, perZ: 0.75, top: 7, topPerStar: 0.25, zMax: 2 } as const

/** A uniform in [0, 1) from a key: FNV-1a 32-bit. */
function uniform(key: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
  return h / 2 ** 32
}

/**
 * a coach's value on WM-1's 0.5–7.0 scale from his stars as a coach and a z on WM-226's scale, z within ±zMax: his base
 * `base − perStar × (baseStars − stars)`, then `perZ × z` under it, or a share z / zMax of the way to his top `top − topPerStar ×
 * (baseStars − stars)` above it; the result within 0.5–7.0. A 7-star coach reads 4.25, 5.75 and 7.0 at −2, 0 and +2, a 5-star one
 * 3.25, 4.75 and 6.5, a 4-star one 2.75, 4.25 and 6.25; a value with no evidence sits at his base.
 */
export function coachRating(z: number, stars: number): number {
  const zc = Math.min(WM234.zMax, Math.max(-WM234.zMax, z))
  const under = WM234.baseStars - stars
  const base = WM234.base - WM234.perStar * under, top = WM234.top - WM234.topPerStar * under
  return Math.min(7, Math.max(0.5, zc > 0 ? base + ((top - base) * zc) / WM234.zMax : base + WM234.perZ * zc))
}

/** `coachRating` stored on 0–255 as WM-1 maps the scale, `19 × (2 × r − 0.8)`, within 1–255 (P7). */
export const coachValue = (z: number, stars: number): number =>
  Math.min(255, Math.max(1, Math.round(19 * (2 * coachRating(z, stars) - 0.8))))

export interface CoachCharacteristics {
  /** The six sliders of WM-53 in the order tempo, width, pressing, line height, passing style, mentality (WM-300), each 1–5. */
  style: [number, number, number, number, number, number]
  /** 0–255 (P7). */
  discipline: number
  /** 0–255 (P7). */
  reading: number
}

/**
 * WM-234: a coach's style, discipline and reading. A stored row gives its level: a slider's level as it is, discipline's and
 * reading's z as `coachValue` on his stars. With no row, a slider reads `sliderDefault`, the middle (no evidence shows no
 * extreme), and discipline or reading takes z = drawnSd × the normal of two uniforms (Box–Muller on `<id>:<kind>:1` and `:2`).
 */
export function coachCharacteristics(c: Doc): CoachCharacteristics {
  const rows = new Map<string, number>()
  for (const r of (Array.isArray(c.characteristics) ? c.characteristics : []) as Doc[]) rows.set(String(r.kind), Number(r.level))
  const id = String(c.id), stars = Number(c.stars)
  const slider = (kind: string): number => rows.get(kind) ?? WM234.sliderDefault
  const graded = (kind: string): number => {
    if (rows.has(kind)) return coachValue(rows.get(kind)!, stars)
    const u1 = Math.max(uniform(`${id}:${kind}:1`), 1e-9), u2 = uniform(`${id}:${kind}:2`)
    return coachValue(WM234.drawnSd * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2), stars)
  }
  return {
    style: SLIDER_KINDS.map(slider) as CoachCharacteristics['style'],
    discipline: graded('discipline'),
    reading: graded('reading'),
  }
}
