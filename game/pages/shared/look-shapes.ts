// Hair, beard and skin of the figures' heads, one code for the match page and the intro. The shapes and colours are those of /figures
// ("Hair and beard on model E"). A clone takes each value its legend's person holds and draws the others from its seed, so the same clone
// looks the same in every session.
// The skin too, in five tones; the referees draw theirs per match. Each surface takes its fills from skinFills, grey when there is no tone.
// DEC-62: the clones are grey in fact (CLONE_LOOK: the grey skin, one short crop in CLONE_HAIR, no beard); the legend's look, tone
// included, is the Accord's deepfake, drawn under the Legends switch and on the editor's card.
//
// This file imports nothing and uses only types Node can strip, because the pages inline it.

export const HAIR_STYLES = ['crop', 'long', 'ponytail', 'curls', 'shaved', 'crest', 'bald'] as const
export const HAIR_COLOURS = ['black', 'dark-brown', 'brown', 'blond', 'red', 'grey', 'white'] as const
export const BEARD_STYLES = ['none', 'stubble', 'moustache', 'goatee', 'full'] as const
export type HairStyle = (typeof HAIR_STYLES)[number]
export type HairColour = (typeof HAIR_COLOURS)[number]
export const SKIN_TONES = ['very-light', 'light', 'medium', 'dark', 'very-dark'] as const
export type BeardStyle = (typeof BEARD_STYLES)[number]
export type SkinTone = (typeof SKIN_TONES)[number]

/** The look as a person holds it: any value may be empty. */
export interface LookValues {
  hairStyle?: string | null; hairColour?: string | null; beardStyle?: string | null; beardColour?: string | null; skinTone?: string | null
}
/**
 * The look a figure is drawn with: every value set, the beard colour empty for the hair's, the skin tone empty for the grey skin; hairHex,
 * when set, is drawn in place of the hair colour's hex (the clones' crop).
 */
export interface DrawnLook {
  hairStyle: HairStyle; hairColour: HairColour; beardStyle: BeardStyle; beardColour: HairColour | null; skinTone: SkinTone | null; hairHex?: string
}

export const HAIR_HEX: Record<HairColour, string> = {
  black: '#403a48', 'dark-brown': '#5c3b24', brown: '#8a5e36', blond: '#d9b04c', red: '#c4562a', grey: '#7d7c79', white: '#f2f0ea',
}
/** Model E's grey skin, lit and in shade (the clones' skin, DEC-62), and the floodlights on the crown. */
export const LOOK_SKIN = '#c4bbd0'
export const LOOK_SKIN_SHADE = '#968ca8'
export const LOOK_EDGE = '#ffd27a'
/** DEC-62: the clones' hair, a dark grey close to black: the interface's disabled line (style guide), darker than the hair black #403a48. */
export const CLONE_HAIR = '#2c2a40'
/** the five skin tones, flat fills checked against the kits, the hair colours and the pitch. */
export const SKIN_HEX: Record<SkinTone, string> = {
  'very-light': '#ecd2c2', light: '#d8b096', medium: '#b5845e', dark: '#7e5338', 'very-dark': '#563727',
}
/** A tone's side away from the floodlights (the near leg, the neck, the jaw) is the tone times this; grey keeps its own shade. */
export const SKIN_SHADE_K = 0.77
/** A part cut close shows the hair colour this far towards the skin. */
export const SHORT_K = 0.45
/**
 * grey and white hair cut close, this far: at SHORT_K a shaved grey or white head reads as a bare one on the light
 * tones, so these two keep more of their colour.
 */
export const SHORT_K_PALE = 0.2

// ── The shapes, in the head's units (E_R), facing +x: the crown at y = -1, the chin at 0.98, the ear from x = -0.34 to -0.1 ──

const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/** A strip d wide under a top outline given front to back, as flat [x, y] pairs: the floodlights along it. */
function band(outline: number[], d: number): number[] {
  const P: [number, number][] = []
  for (let i = 0; i < outline.length; i += 2) P.push([outline[i], outline[i + 1]])
  const normal = (a: [number, number], b: [number, number]): [number, number] => {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1
    return [dy / L, -dx / L]
  }
  const inner = P.map((p, i) => {
    const n1 = normal(P[Math.max(0, i - 1)], P[Math.max(1, i)]), n2 = normal(P[Math.min(i, P.length - 2)], P[Math.min(P.length - 1, i + 1)])
    const n = [n1[0] + n2[0], n1[1] + n2[1]], L = Math.hypot(n[0], n[1]) || 1, k = d / Math.max(0.35, (n[0] * n1[0] + n[1] * n1[1]) / L)
    return [p[0] + (n[0] / L) * k, p[1] + (n[1] / L) * k]
  })
  return [...P.flat(), ...inner.reverse().flat()]
}
/** The upper half of a spike of the crest, both faces lit. */
const spikeTop = (fx: number, fy: number, tx: number, ty: number, bx: number, by: number) =>
  band([lerp(tx, fx, 0.5), lerp(ty, fy, 0.5), tx, ty, lerp(tx, bx, 0.5), lerp(ty, by, 0.5)], 0.08)

const E_HAIR = [-0.9, 0.1, -0.74, -0.78, -0.16, -1.1, 0.46, -0.92, 0.66, -0.56, 0.28, -0.56, -0.12, -0.4, -0.36, -0.04, -0.52, 0.3]
const E_CROWN = [-0.74, -0.78, -0.16, -1.1, 0.46, -0.92, 0.4, -0.8, -0.16, -0.97, -0.66, -0.68]
const SKULL_EDGE = [-0.7, -0.74, -0.15, -1.03, 0.45, -0.84, 0.38, -0.72, -0.15, -0.9, -0.62, -0.62] // on a skull with no hair standing on it
const SKULL_SHINE = [-0.7, -0.74, -0.15, -1.03, 0.45, -0.84, 0.3, -0.6, -0.15, -0.76, -0.54, -0.5] // and on a bare one, twice as wide
const CLOSE_CAP = [-0.9, -0.04, -0.72, -0.75, -0.15, -1.04, 0.45, -0.85, 0.6, -0.56, 0.26, -0.56, -0.12, -0.4, -0.36, -0.06, -0.5, 0.28]
const CURL_C = [-0.14, -0.4], CURL_R = [1.3, 1.18]
const curlAngle = (i: number) => -0.9 - (i * 3.2) / 12
const CURL_ARC = Array.from({ length: 13 }, (_, i) => {
  const f = i % 2 ? 0.9 : 1
  return [CURL_C[0] + Math.cos(curlAngle(i)) * CURL_R[0] * f, CURL_C[1] + Math.sin(curlAngle(i)) * CURL_R[1] * f]
})
const CURL_EDGE_IN = Array.from({ length: 7 }, (_, i) => [CURL_C[0] + Math.cos(curlAngle(i + 1)) * CURL_R[0] * 0.8, CURL_C[1] + Math.sin(curlAngle(i + 1)) * CURL_R[1] * 0.8])

/** Each hair style: its parts, a part marked short being cut close, and the floodlights on it. */
export interface HairShape { parts: [short: boolean, points: number[]][]; edges: number[][] }
export const LOOK_HAIR: Record<HairStyle, HairShape> = {
  crop: { parts: [[false, E_HAIR]], edges: [E_CROWN] },
  long: { // over the ear, to the shoulders
    parts: [[false, [0.66, -0.56, 0.46, -0.94, -0.2, -1.14, -0.92, -0.76, -1.1, 0, -1.02, 0.9, -0.9, 1.5, -0.3, 1.42, -0.2, 0.7, -0.04, 0.2, -0.1, -0.38, 0.28, -0.58]]],
    edges: [[-0.92, -0.76, -0.2, -1.14, 0.46, -0.94, 0.4, -0.82, -0.2, -1.01, -0.84, -0.66]],
  },
  ponytail: { // a close cap, and a tail standing off the back of the head
    parts: [
      [false, [-0.88, 0.1, -0.74, -0.76, -0.16, -1.06, 0.46, -0.9, 0.64, -0.56, 0.28, -0.56, -0.12, -0.4, -0.36, -0.04, -0.52, 0.3]],
      [false, [-0.7, -0.68, -1.3, -0.64, -1.74, -0.2, -1.8, 0.66, -1.54, 0.46, -1.4, -0.06, -0.86, -0.3]],
    ],
    edges: [[-0.74, -0.76, -0.16, -1.06, 0.46, -0.9, 0.4, -0.78, -0.16, -0.93, -0.66, -0.66]],
  },
  curls: { // a round mass, scalloped
    parts: [[false, [...CURL_ARC.flat(), -0.5, 0.42, -0.38, 0, -0.12, -0.36, 0.3, -0.56, 0.62, -0.56]]],
    edges: [[...CURL_ARC.slice(1, 8).flat(), ...[...CURL_EDGE_IN].reverse().flat()]],
  },
  shaved: { parts: [[true, CLOSE_CAP]], edges: [SKULL_EDGE] },
  crest: { // a spiked fin from the brow to the nape over close-cut sides
    parts: [
      [true, CLOSE_CAP],
      [false, [0.56, -0.56, 0.5, -1.0, 0.36, -1.42, 0.18, -1.06, -0.02, -1.72, -0.2, -1.14, -0.44, -1.66, -0.56, -1.04, -0.86, -1.38,
        -0.86, -0.8, -1.0, -0.3, -0.82, -0.36, -0.6, -0.72, -0.15, -0.94, 0.38, -0.76]],
    ],
    edges: [spikeTop(0.5, -1.0, 0.36, -1.42, 0.18, -1.06), spikeTop(0.18, -1.06, -0.02, -1.72, -0.2, -1.14), spikeTop(-0.2, -1.14, -0.44, -1.66, -0.56, -1.04),
      spikeTop(-0.56, -1.04, -0.86, -1.38, -0.86, -0.8)],
  },
  bald: { parts: [[false, [-0.3, -0.34, -0.74, -0.58, -0.9, -0.06, -0.62, 0.36, -0.46, 0.14, -0.36, -0.1]]], edges: [SKULL_SHINE] }, // a fringe round the back
}
/** Each beard style: its shape, and how much of it covers the skin. */
export const LOOK_BEARD: Record<BeardStyle, { alpha: number; points: number[] } | null> = {
  none: null,
  stubble: { alpha: 0.65, points: [-0.1, -0.04, 0.06, -0.04, 0.14, 0.28, 0.5, 0.42, 0.64, 0.44, 0.66, 0.62, 0.6, 0.76, 0.62, 0.9, 0.42, 0.98, -0.22, 0.66, -0.3, 0.42] },
  moustache: { alpha: 1, points: [0.26, 0.4, 0.66, 0.4, 0.84, 0.48, 0.8, 0.6, 0.56, 0.58, 0.4, 0.74, 0.28, 0.62] }, // over the lip, past it in front, down at the corner
  goatee: { alpha: 1, points: [0.38, 0.7, 0.68, 0.66, 0.78, 0.9, 0.76, 1.28, 0.56, 1.2, 0.3, 0.96] }, // the chin, with a tuft below it
  full: { alpha: 1, points: [-0.14, -0.06, 0.06, -0.06, 0.14, 0.28, 0.48, 0.4, 0.72, 0.42, 0.8, 0.52, 0.72, 0.62, 0.76, 0.88, 0.68, 1.18, 0.36, 1.3, 0, 1.1, -0.3, 0.76, -0.36, 0.44] },
}

// ── The draw from the seed ─────────────────────────────────────────────────────────────────────────────────────────────

/**
 * How often a clone draws each value his person's look leaves empty: relative weights. A value with no weight is never drawn.
 */
export const DRAW_WEIGHTS: { hairStyle: Record<HairStyle, number>; hairColour: Record<HairColour, number>; beardStyle: Record<BeardStyle, number> } = {
  hairStyle: { crop: 4093, long: 324, ponytail: 107, curls: 734, shaved: 207, crest: 358, bald: 238 },
  hairColour: { black: 1701, 'dark-brown': 2773, brown: 265, blond: 611, red: 11, grey: 27, white: 7 },
  beardStyle: { none: 2831, stubble: 2010, moustache: 101, goatee: 327, full: 855 },
}

/**
 * How often a clone with no tone draws each skin tone, and each referee per match. The order is the order of the draw.
 */
export const SKIN_WEIGHTS: Record<SkinTone, number> = { light: 3115, medium: 1185, dark: 769, 'very-light': 291, 'very-dark': 84 }

/** A stream of numbers in [0, 1) from a seed, apart from the one that picks the clone's pose. */
export function lookRandom(seed: number): () => number {
  let state = (Math.imul(seed ^ 0x4a43, 2246822519) + 0x7f4a7c15) >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A string seed (a clone's name) as a number. */
export function seedOf(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

function weighted<T extends string>(next: () => number, weights: Record<T, number>): T {
  const entries = Object.entries(weights) as [T, number][]
  let r = next() * entries.reduce((t, [, w]) => t + w, 0)
  for (const [value, w] of entries) if ((r -= w) < 0) return value
  return entries[entries.length - 1][0]
}
const oneOf = <T extends string>(list: readonly T[], value: unknown): T | null => (list.includes(value as T) ? (value as T) : null)

/** A skin tone drawn from a text at SKIN_WEIGHTS: FNV-1a over the text, so the same text draws the same tone in every session. */
export function toneOfText(text: string): SkinTone {
  const weights = Object.entries(SKIN_WEIGHTS) as [SkinTone, number][]
  let u = seedOf(text) % weights.reduce((t, [, n]) => t + n, 0)
  for (const [tone, n] of weights) { if (u < n) return tone; u -= n }
  return 'light'
}
/** A referee's tone: drawn per match and per role (referee, assistants), so a match keeps its officials' tones. */
export const refereeTone = (match: string, role: string): SkinTone => toneOfText(`${match}#${role}`)

/** The skin a figure is drawn with, lit and in shade: its tone, or the clones' grey when there is none. */
export function skinFills(tone: string | null | undefined): { lit: string; shade: string } {
  const t = oneOf(SKIN_TONES, tone)
  if (!t) return { lit: LOOK_SKIN, shade: LOOK_SKIN_SHADE }
  return { lit: SKIN_HEX[t], shade: scaleHex(SKIN_HEX[t], SKIN_SHADE_K) }
}

/**
 * The look a clone is drawn with: each value its person holds, and the others from its seed (a number, or a text such as the
 * clone's name). All three draws are made every time, so a value set later on the Person page changes only its own field. The
 * skin tone is drawn apart, from the seed's text, so it leaves the hair and beard as they were.
 */
export function lookOf(seed: number | string, given?: LookValues | null): DrawnLook {
  const next = lookRandom(typeof seed === 'string' ? seedOf(seed) : seed)
  const drawn = { hairStyle: weighted(next, DRAW_WEIGHTS.hairStyle), hairColour: weighted(next, DRAW_WEIGHTS.hairColour), beardStyle: weighted(next, DRAW_WEIGHTS.beardStyle) }
  const beardStyle = oneOf(BEARD_STYLES, given?.beardStyle) ?? drawn.beardStyle
  return {
    hairStyle: oneOf(HAIR_STYLES, given?.hairStyle) ?? drawn.hairStyle,
    hairColour: oneOf(HAIR_COLOURS, given?.hairColour) ?? drawn.hairColour,
    beardStyle,
    beardColour: beardStyle === 'none' ? null : oneOf(HAIR_COLOURS, given?.beardColour),
    skinTone: oneOf(SKIN_TONES, given?.skinTone) ?? toneOfText(`${seed}#skin`),
  }
}

// ── the skin tone of a person with no tone of his own ──────────────────────────────────────────────────────────────────
// A person with no tone of his own draws one from the mix of tones of his nation's people; below MIX_MIN the continent's mix, then
// SKIN_WEIGHTS. This is the one place that computes a nation's mix and the draw from it. The tone is drawn once per person, from a
// seed of his id, so his card and all his clones show the same tone.

/** The fewest people with a tone of their own that give a nation, or a continent, a mix of its own. */
export const MIX_MIN = 10
/** A mix: how many people hold each tone. */
export type SkinMix = Partial<Record<SkinTone, number>>
interface MixPerson { id: number | string; nationality?: unknown; appearance?: unknown }
interface MixPlayer { person?: unknown }
/** Each nation's and each continent's mix, and the continent of a nationality they were made with. */
export interface SkinMixes { nation: Map<string, SkinMix>; continent: Map<string, SkinMix>; continentOf: (nationality: string) => string | null }

const sourcedTone = (p: MixPerson): SkinTone | null => oneOf(SKIN_TONES, (p.appearance as { skinTone?: unknown } | null | undefined)?.skinTone)
const mixTotal = (mix: SkinMix) => SKIN_TONES.reduce((t, tone) => t + (mix[tone] ?? 0), 0)
const countInto = (mixes: Map<string, SkinMix>, key: string, tone: SkinTone) => {
  const mix = mixes.get(key) ?? {}
  mix[tone] = (mix[tone] ?? 0) + 1
  mixes.set(key, mix)
}

/** Each nation's and each continent's mix: the tones of the people, by count. */
export function skinMixes(people: readonly MixPerson[], players: readonly MixPlayer[], continentOf: (nationality: string) => string | null): SkinMixes {
  const legends = new Set(players.map((p) => Number(p.person)))
  const nation = new Map<string, SkinMix>(), continent = new Map<string, SkinMix>()
  for (const p of people) {
    const tone = sourcedTone(p)
    if (!tone || !legends.has(Number(p.id))) continue
    const code = String(p.nationality ?? '')
    countInto(nation, code, tone)
    const c = continentOf(code)
    if (c) countInto(continent, c, tone)
  }
  return { nation, continent, continentOf }
}

/** The mix a person of `nationality` draws from, and where it comes from. */
export function mixOf(nationality: string, mixes: SkinMixes): { mix: SkinMix; from: 'nation' | 'continent' | 'global' } {
  const own = mixes.nation.get(nationality)
  if (own && mixTotal(own) >= MIX_MIN) return { mix: own, from: 'nation' }
  const c = mixes.continentOf(nationality)
  const wide = c ? mixes.continent.get(c) : undefined
  if (wide && mixTotal(wide) >= MIX_MIN) return { mix: wide, from: 'continent' }
  return { mix: { ...SKIN_WEIGHTS }, from: 'global' }
}

/** The tone a person draws from a mix: FNV-1a over his person's id, walked over the tones in SKIN_TONES' order. */
export function drawTone(personId: number | string, mix: SkinMix): SkinTone {
  let u = seedOf(`person ${personId}#skin`) % mixTotal(mix)
  for (const tone of SKIN_TONES) {
    const n = mix[tone] ?? 0
    if (u < n) return tone
    u -= n
  }
  throw new Error(`an empty skin-tone mix for person ${personId}`)
}

/** The drawn tone of every person with no tone of his own, by person id. */
export function drawnTones(people: readonly MixPerson[], players: readonly MixPlayer[], continentOf: (nationality: string) => string | null): Map<number, SkinTone> {
  const mixes = skinMixes(people, players, continentOf)
  const out = new Map<number, SkinTone>()
  for (const p of people) if (!sourcedTone(p)) out.set(Number(p.id), drawTone(p.id, mixOf(String(p.nationality ?? ''), mixes).mix))
  return out
}

/**
 * A person's look for lookOf: with no skin tone of his own, the drawn tone (`skinToneDrawn`) from his nation's mix, so the hash of the
 * clone's name draws a tone only for a person with neither.
 */
export function packLook(appearance?: (LookValues & { skinToneDrawn?: string | null }) | null): LookValues | null {
  if (!appearance) return null
  return appearance.skinTone || !appearance.skinToneDrawn ? appearance : { ...appearance, skinTone: appearance.skinToneDrawn }
}

/** DEC-62: every clone as he is, under the Clones switch and in the intro's tanks: grey skin, the short crop in CLONE_HAIR, no beard. */
export const CLONE_LOOK: DrawnLook = { hairStyle: 'crop', hairColour: 'black', hairHex: CLONE_HAIR, beardStyle: 'none', beardColour: null, skinTone: null }

// ── The head's layers ──────────────────────────────────────────────────────────────────────────────────────────────────

const rgbOf = (h: string) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255] }
const hexOf = (c: number[]) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`
export function mixHex(a: string, b: string, k: number): string {
  const p = rgbOf(a), q = rgbOf(b)
  return hexOf(p.map((v, i) => v + (q[i] - v) * k))
}
/** Each channel times k: a colour darkened towards black. */
export const scaleHex = (h: string, k: number): string => hexOf(rgbOf(h).map((v) => v * k))

/** One polygon over the skull and jaw, in the head's units: the beard, the hair, then the floodlights on it. */
export interface HeadLayer { part: 'beard' | 'hair' | 'edge'; fill: string; alpha: number; points: number[] }

/** The hex a look's hair is drawn in. */
export const hairHexOf = (look: DrawnLook): string => look.hairHex ?? HAIR_HEX[look.hairColour]

/** A look's hair cut close over a skin: its hex towards the skin by SHORT_K, by SHORT_K_PALE for grey and white. */
export const closeCut = (look: DrawnLook, skin: string): string =>
  mixHex(hairHexOf(look), skin, !look.hairHex && (look.hairColour === 'grey' || look.hairColour === 'white') ? SHORT_K_PALE : SHORT_K)

/** What to draw over the skull and the jaw for a look, in order. */
export function headLayers(look: DrawnLook, skin: string = LOOK_SKIN, edge: string = LOOK_EDGE): HeadLayer[] {
  const hair = hairHexOf(look), beard = look.beardColour ? HAIR_HEX[look.beardColour] : hair
  const B = LOOK_BEARD[look.beardStyle], H = LOOK_HAIR[look.hairStyle]
  const layers: HeadLayer[] = []
  if (B) layers.push({ part: 'beard', fill: beard, alpha: B.alpha, points: B.points })
  for (const [short, points] of H.parts) layers.push({ part: 'hair', fill: short ? closeCut(look, skin) : hair, alpha: 1, points })
  for (const points of H.edges) layers.push({ part: 'edge', fill: edge, alpha: 1, points })
  return layers
}
