// The clubs' crests (DEC-22, docs/style-guide.md §6): the shield, the ten partitions and the forty charges as flat polygons,
// composed from a club's two colours, partition and charge. Pure TypeScript with no imports, so the game's UI (the `Crest`
// component), the scripts and the mockups take it as it is. A charge is drawn in a 100 × 100 box from its name as a simple
// geometric figure; no drawing is copied from any club or game. Coordinates: the shield spans 0–100 across and 0–120 down; y grows
// downwards.

export type Ring = number[]
export interface Charge { solid: Ring[]; holes?: Ring[] }
/** A partition: the regions in the club's second colour, each convex; the rest of the shield is in the first colour. */
export interface Partition { second: Ring[]; at: { x: number; y: number; k: number } }
export interface CrestDrawing { colours: Record<string, string>; partitions: Record<string, Partition>; charges: Record<string, Charge> }
/**
 * A club's crest values and its real club's home-kit colours as #rrggbb: `kitShirt` fills the shield in place of the first palette
 * colour and `kitSecond` the partition in place of the second; with a shirt and no second colour, the partition takes the palette
 * colour with more contrast against the shirt.
 */
export interface CrestClub {
  primaryColour: string; secondaryColour: string; crestPartition: string; crestCharge: string
  kitShirt?: string | null; kitSecond?: string | null
}
export interface Piece { part: 'rim' | 'ground' | 'field' | 'charge'; rings: Ring[]; fill: string }
export interface Crest {
  viewBox: [number, number, number, number]
  /** In painting order: each piece covers those before it. */
  pieces: Piece[]
  /** The charge takes the other club colour on each field (counterchanged), or one of white and black on every field. */
  counterchanged: boolean
}

/** The 14 club colours of `packages/contract` (docs/style-guide.md §2); maroon is dark enough that maroon and orange reach 3:1. */
export const CLUB_COLOURS: Record<string, string> = {
  white: '#efe6d4', grey: '#a59c8c', black: '#1b1712', navy: '#2e3d7a', blue: '#3a72c8', sky: '#7fbcdc', purple: '#8054c0',
  red: '#dc3a2c', maroon: '#88282e', orange: '#ec7820', yellow: '#ecc42a', green: '#50b04a', pink: '#ec729c', brown: '#8e5a2e',
}
/** The rim round the shield: the `line` token outside a band of the `bg` token. */
export const RIM = { edge: '#55453a', ground: '#0e0b09' }
/** WCAG 2.2's non-text contrast (SC 1.4.11): the least ratio between the charge and each field it lies on. */
export const CHARGE_CONTRAST = 3

// ── geometry ──
const r1 = (v: number) => Math.round(v * 10) / 10
const pairs = (ring: Ring) => Array.from({ length: ring.length / 2 }, (_, i) => [ring[2 * i], ring[2 * i + 1]] as const)
/** Twice the signed area (positive when the ring turns clockwise on screen, y down). */
export function area2(ring: Ring): number {
  let a = 0
  for (let i = 0, n = ring.length / 2; i < n; i++) {
    const j = (i + 1) % n
    a += ring[2 * i] * ring[2 * j + 1] - ring[2 * j] * ring[2 * i + 1]
  }
  return a
}
const reverse = (ring: Ring): Ring => pairs(ring).reverse().flat()
const orient = (ring: Ring, sign: 1 | -1): Ring => (Math.sign(area2(ring)) === sign ? ring : reverse(ring))

function regular(cx: number, cy: number, r: number, n: number, rot = -90): Ring {
  return Array.from({ length: n }, (_, i) => { const a = ((rot + (360 * i) / n) * Math.PI) / 180; return [r1(cx + r * Math.cos(a)), r1(cy + r * Math.sin(a))] }).flat()
}
function star(cx: number, cy: number, R: number, r: number, n: number, rot = -90): Ring {
  return Array.from({ length: 2 * n }, (_, i) => { const a = ((rot + (180 * i) / n) * Math.PI) / 180, d = i % 2 ? r : R; return [r1(cx + d * Math.cos(a)), r1(cy + d * Math.sin(a))] }).flat()
}
function rect(cx: number, cy: number, len: number, w: number, deg: number): Ring {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), l = len / 2, h = w / 2
  return [[-l, -h], [l, -h], [l, h], [-l, h]].map(([x, y]) => [r1(cx + x * c - y * s), r1(cy + x * s + y * c)]).flat()
}
/** A lozenge with half-axes rx, ry, turned by deg. */
function lozenge(cx: number, cy: number, rx: number, ry: number, deg = 0): Ring {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a)
  return [[0, -ry], [rx, 0], [0, ry], [-rx, 0]].map(([x, y]) => [r1(cx + x * c - y * s), r1(cy + x * s + y * c)]).flat()
}
/** A band of width w along a polyline, mitred at its joints. */
function strip(path: number[], w: number): Ring {
  const p = pairs(path), n = p.length, h = w / 2, left: number[][] = [], right: number[][] = []
  for (let i = 0; i < n; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[Math.min(n - 1, i + 1)]
    const n1 = norm(i === 0 ? b : a, i === 0 ? c : b), n2 = norm(i === n - 1 ? a : b, i === n - 1 ? b : c)
    let mx = n1[0] + n2[0], my = n1[1] + n2[1]
    const ml = Math.hypot(mx, my) || 1
    mx /= ml; my /= ml
    const k = h / Math.max(0.35, mx * n1[0] + my * n1[1])
    left.push([r1(b[0] + mx * k), r1(b[1] + my * k)]); right.push([r1(b[0] - mx * k), r1(b[1] - my * k)])
  }
  return [...left, ...right.reverse()].flat()
}
function norm(a: readonly number[], b: readonly number[]): [number, number] {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1
  return [-dy / l, dx / l]
}
/** A shape symmetric about x = 50 from its left half, given from the top of the axis down to its bottom. */
function sym(half: number[]): Ring {
  const p = pairs(half), right = p.slice(1, -1).reverse().map(([x, y]) => [r1(100 - x), y])
  return [...p, ...right].flat()
}
/** The same shape on the other side of x = 50. */
const mirror = (ring: Ring): Ring => reverse(pairs(ring).map(([x, y]) => [r1(100 - x), y]).flat())

/** The crescent left of a circle of radius r centred at (ox, oy) inside the circle of radius R centred at (cx, cy). */
function crescent(cx: number, cy: number, R: number, ox: number, oy: number, r: number, n = 28): Ring {
  const inside = (x: number, y: number, qx: number, qy: number, q: number) => Math.hypot(x - qx, y - qy) < q
  const at = (x: number, y: number, rad: number, t: number) => [x + rad * Math.cos(t), y + rad * Math.sin(t)]
  const outer: number[][] = [], inner: number[][] = []
  const away = Math.atan2(cy - oy, cx - ox)
  for (let i = 0; i <= 4 * n; i++) {
    const t = away - Math.PI + (2 * Math.PI * i) / (4 * n), [x, y] = at(cx, cy, R, t)
    if (!inside(x, y, ox, oy, r)) outer.push([r1(x), r1(y)])
  }
  const toward = away + Math.PI
  for (let i = 0; i <= 4 * n; i++) {
    const t = toward - Math.PI + (2 * Math.PI * i) / (4 * n), [x, y] = at(ox, oy, r, t)
    if (inside(x, y, cx, cy, R)) inner.push([r1(x), r1(y)])
  }
  // outer runs one way round its circle and inner the same way round its own, so inner is walked backwards to close the ring
  return [...outer.filter((_, i) => i % 4 === 0 || i === outer.length - 1), ...inner.filter((_, i) => i % 4 === 0 || i === inner.length - 1).reverse()].flat()
}
/** The rose: five petals, each with a flat tip, round a centre. */
function rose(): Ring {
  const pts: number[][] = []
  for (let k = 0; k < 5; k++) {
    const a = -90 + 72 * k
    for (const [d, r] of [[-15, 47], [15, 47], [36, 29]] as const) {
      const t = ((a + d) * Math.PI) / 180
      pts.push([r1(50 + r * Math.cos(t)), r1(52 + r * Math.sin(t))])
    }
  }
  return pts.flat()
}

/** The part of `ring` inside the convex ring `clipRing` (Sutherland–Hodgman). */
export function clip(ring: Ring, clipRing: Ring): Ring {
  const c = pairs(clipRing), s = Math.sign(area2(clipRing)) || 1
  let out = pairs(ring).map(([x, y]) => [x, y])
  for (let i = 0; i < c.length && out.length; i++) {
    const [ax, ay] = c[i], [bx, by] = c[(i + 1) % c.length]
    const side = (x: number, y: number) => s * ((bx - ax) * (y - ay) - (by - ay) * (x - ax))
    const next: number[][] = []
    for (let j = 0; j < out.length; j++) {
      const [px, py] = out[j], [qx, qy] = out[(j + 1) % out.length], sp = side(px, py), sq = side(qx, qy)
      if (sp >= 0) next.push([px, py])
      if ((sp >= 0) !== (sq >= 0)) { const t = sp / (sp - sq); next.push([px + t * (qx - px), py + t * (qy - py)]) }
    }
    out = next
  }
  return out.length >= 3 ? out.flat() : []
}
/** A convex ring moved outwards by d (inwards when d < 0), each corner mitred. */
export function offset(ring: Ring, d: number): Ring {
  const p = pairs(ring), n = p.length, s = Math.sign(area2(ring)) || 1
  const lines = p.map(([ax, ay], i) => {
    const [bx, by] = p[(i + 1) % n], l = Math.hypot(bx - ax, by - ay), nx = (s * (by - ay)) / l, ny = (-s * (bx - ax)) / l
    return [ax + nx * d, ay + ny * d, bx + nx * d, by + ny * d]
  })
  return lines.map((L, i) => {
    const M = lines[(i + n - 1) % n], [x1, y1, x2, y2] = M, [x3, y3, x4, y4] = L
    const den = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4), t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / den
    return [r1(x1 + t * (x2 - x1)), r1(y1 + t * (y2 - y1))]
  }).flat()
}

// ── the shield: a flat pentagon cut from plate, with a dark rim ──
export const SHIELD: Ring = [0, 0, 100, 0, 100, 72, 50, 120, 0, 72]
const RIM_EDGE = offset(SHIELD, 8), RIM_GROUND = offset(SHIELD, 4.5)
const BORDURE_IN = offset(SHIELD, -12)

const AT = { x: 50, y: 50, k: 0.68 }
const half = (pts: number[]) => ({ second: [pts], at: AT })
export const PARTITIONS: Record<string, Partition> = {
  plain: { second: [], at: AT },
  'per-pale': half([50, -10, 110, -10, 110, 130, 50, 130]),
  'per-fess': half([-10, 60, 110, 60, 110, 130, -10, 130]),
  'per-bend': half([0, 0, 100, 120, 100, 130, -10, 130, -10, 0]),
  'per-bend-sinister': half([100, 0, 110, 0, 110, 130, 0, 130, 0, 120]),
  'per-saltire': { second: [[-10, -12, 50, 60, -10, 132], [110, -12, 110, 132, 50, 60]], at: AT },
  'per-chevron': half([50, 44, 160, 97, 160, 140, -60, 140, -60, 97]),
  quarterly: { second: [[50, -10, 110, -10, 110, 60, 50, 60], [-10, 60, 50, 60, 50, 130, -10, 130]], at: AT },
  chief: { second: [[-10, -10, 110, -10, 110, 34, -10, 34]], at: { x: 50, y: 67, k: 0.56 } },
  bordure: {
    second: pairs(SHIELD).map((_, i, a) => {
      const j = (i + 1) % a.length
      return [SHIELD[2 * i], SHIELD[2 * i + 1], SHIELD[2 * j], SHIELD[2 * j + 1], BORDURE_IN[2 * j], BORDURE_IN[2 * j + 1], BORDURE_IN[2 * i], BORDURE_IN[2 * i + 1]]
    }),
    at: { x: 50, y: 48, k: 0.58 },
  },
}

// ── the charges, each in a 100 × 100 box ──
const ant = (dx: number) => (r: Ring) => (dx ? mirror(r) : r)
const antler = (side: 0 | 1) => [strip([43, 40, 37, 27, 29, 15, 23, 2], 9), strip([35, 25, 21, 21, 11, 11], 8), strip([30, 16, 37, 4], 8)].map(ant(side))
export const CHARGES: Record<string, Charge> = {
  aquila: {
    solid: [sym([50, 4, 44, 7, 41, 15, 44, 22, 37, 26, 29, 15, 17, 8, 1, 6, 7, 16, 1, 23, 11, 29, 3, 37, 15, 41, 9, 49, 25, 51, 35, 47, 37, 60, 29, 67, 33, 71, 39, 67, 41, 73, 33, 92, 43, 87, 50, 93])],
    holes: [lozenge(45, 13, 2.2, 2.2), lozenge(55, 13, 2.2, 2.2)],
  },
  falco: { solid: [sym([50, 2, 44, 5, 42, 16, 37, 27, 20, 40, 0, 64, 20, 61, 34, 54, 40, 60, 42, 72, 34, 96, 50, 89])] },
  corvus: {
    solid: [[2, 30, 22, 23, 30, 14, 43, 14, 51, 23, 55, 34, 72, 40, 88, 52, 100, 72, 70, 70, 60, 73, 60, 90, 67, 94, 67, 98, 56, 98, 56, 75, 47, 75, 47, 90, 54, 94, 54, 98, 43, 98, 43, 73, 32, 66, 24, 52, 22, 38, 14, 34]],
    holes: [lozenge(36, 23, 3, 3)],
  },
  noctua: {
    solid: [sym([50, 22, 38, 19, 25, 2, 21, 23, 15, 40, 15, 62, 23, 80, 36, 93, 50, 97])],
    holes: [regular(36, 42, 9.5, 8), regular(64, 42, 9.5, 8), [50, 50, 54, 58, 50, 66, 46, 58]],
  },
  cygnus: {
    solid: [[22, 62, 42, 58, 62, 58, 80, 50, 98, 34, 94, 58, 84, 72, 66, 84, 32, 86, 16, 78, 10, 66], strip([30, 64, 22, 48, 22, 32, 28, 20, 38, 15], 10), [34, 10, 46, 9, 52, 14, 66, 22, 50, 23, 38, 24, 32, 18]],
  },
  gallus: {
    solid: [[8, 30, 20, 25, 20, 16, 24, 8, 29, 15, 34, 5, 38, 14, 44, 9, 42, 22, 45, 32, 47, 44, 58, 50, 66, 45, 63, 28, 72, 12, 86, 5, 82, 19, 97, 15, 89, 29, 99, 38, 86, 42, 92, 56, 80, 58, 77, 70, 66, 78, 61, 91, 69, 96, 69, 99, 53, 99, 55, 80, 47, 80, 44, 92, 50, 96, 50, 99, 35, 99, 38, 77, 30, 67, 29, 53, 26, 42, 22, 46, 18, 44, 18, 36]],
    holes: [lozenge(31, 24, 2.6, 2.6)],
  },
  leo: {
    solid: [[6, 52, 11, 42, 21, 34, 25, 23, 34, 12, 38, 21, 46, 6, 52, 19, 62, 6, 66, 21, 79, 12, 79, 27, 94, 24, 87, 39, 99, 49, 87, 56, 95, 70, 80, 72, 85, 89, 70, 82, 64, 97, 56, 84, 46, 95, 44, 80, 34, 74, 23, 74, 17, 66, 22, 61, 10, 60]],
    holes: [lozenge(27, 41, 3.2, 3.2)],
  },
  lupa: {
    solid: [[2, 56, 9, 49, 23, 43, 31, 33, 35, 18, 40, 2, 48, 20, 55, 12, 60, 2, 64, 25, 76, 37, 88, 55, 97, 85, 70, 98, 58, 79, 44, 69, 30, 66, 15, 66, 22, 61, 7, 62]],
    holes: [lozenge(33, 41, 3, 3)],
  },
  ursus: {
    solid: [regular(24, 23, 15, 8), regular(76, 23, 15, 8), sym([50, 14, 35, 16, 21, 26, 13, 42, 13, 61, 21, 75, 35, 85, 50, 89])],
    holes: [lozenge(36, 47, 4.5, 4.5), lozenge(64, 47, 4.5, 4.5), regular(50, 69, 14, 6, 0)],
  },
  taurus: {
    solid: [sym([50, 30, 36, 30, 24, 26, 12, 16, 3, 1, 5, 20, 15, 32, 26, 38, 12, 41, 27, 49, 33, 70, 37, 89, 50, 93])],
    holes: [lozenge(38, 53, 4, 4), lozenge(62, 53, 4, 4), lozenge(44, 82, 2.6, 3.4), lozenge(56, 82, 2.6, 3.4)],
  },
  equus: {
    solid: [[33, 1, 41, 13, 52, 10, 62, 16, 59, 22, 72, 25, 69, 32, 82, 37, 79, 44, 90, 51, 87, 58, 97, 67, 97, 99, 54, 99, 50, 80, 40, 70, 24, 70, 11, 67, 5, 58, 7, 49, 18, 35, 27, 20, 29, 11]],
    holes: [lozenge(34, 31, 3, 3), lozenge(12, 59, 2, 2)],
  },
  cervus: {
    solid: [sym([50, 38, 41, 38, 34, 43, 18, 41, 29, 52, 35, 56, 42, 81, 50, 87]), ...antler(0), ...antler(1)],
    holes: [lozenge(42, 58, 3, 3), lozenge(58, 58, 3, 3)],
  },
  aper: {
    solid: [[2, 56, 2, 72, 14, 74, 24, 71, 31, 76, 45, 82, 65, 88, 87, 90, 99, 81, 99, 41, 93, 30, 87, 21, 83, 31, 76, 16, 70, 29, 63, 15, 56, 29, 49, 12, 43, 31, 27, 41, 12, 49]],
    holes: [lozenge(38, 46, 3, 3), [16, 70, 27, 52, 25, 63, 31, 70]],
  },
  draco: {
    solid: [
      [3, 26, 14, 18, 22, 15, 26, 6, 30, 17, 36, 23, 40, 37, 52, 47, 70, 49, 84, 55, 94, 67, 96, 79, 100, 93, 87, 91, 91, 85, 88, 75, 78, 65, 73, 65, 73, 80, 79, 86, 64, 86, 64, 67, 51, 65, 47, 80, 53, 86, 38, 86, 38, 62, 30, 54, 26, 38, 22, 30, 14, 30, 5, 33],
      [40, 42, 43, 8, 54, 22, 62, 6, 71, 24, 84, 11, 81, 33, 93, 29, 77, 46, 58, 48],
    ],
    holes: [lozenge(22, 22, 2.4, 2.4)],
  },
  serpens: {
    solid: [strip([30, 91, 58, 88, 74, 76, 70, 60, 48, 52, 30, 45, 26, 30, 38, 18, 58, 14], 15), [31, 84, 31, 99, 8, 96], [56, 3, 75, 5, 86, 14, 75, 23, 56, 25]],
    holes: [lozenge(68, 12, 2.2, 2.2)],
  },
  delphinus: {
    solid: [[3, 64, 12, 56, 18, 46, 32, 33, 50, 27, 56, 27, 63, 10, 70, 29, 82, 37, 90, 49, 93, 58, 100, 46, 97, 64, 100, 82, 88, 68, 82, 64, 76, 58, 64, 53, 51, 52, 42, 56, 44, 68, 32, 61, 22, 65, 14, 69, 7, 69]],
    holes: [lozenge(20, 52, 2.4, 2.4)],
  },
  piscis: {
    solid: [[1, 50, 18, 34, 40, 26, 50, 14, 62, 29, 78, 43, 97, 24, 90, 50, 97, 76, 78, 57, 62, 71, 40, 74, 18, 66]],
    holes: [lozenge(18, 46, 3.4, 3.4), [32, 38, 36, 50, 32, 62, 29, 50]],
  },
  apis: {
    solid: [
      regular(50, 15, 8, 6), regular(50, 32, 11, 8), [37, 44, 63, 44, 65, 54, 35, 54], [35, 58, 65, 58, 63, 68, 37, 68], [38, 72, 62, 72, 56, 85, 50, 96, 44, 85],
      [40, 27, 25, 13, 7, 16, 4, 30, 17, 39, 38, 36], mirror([40, 27, 25, 13, 7, 16, 4, 30, 17, 39, 38, 36]),
      strip([46, 9, 38, 1], 4), strip([54, 9, 62, 1], 4),
    ],
  },
  stella: { solid: [star(50, 53, 50, 21, 5)] },
  luna: { solid: [crescent(46, 50, 46, 66, 40, 37)] },
  sol: {
    solid: [regular(50, 50, 25, 12), ...Array.from({ length: 12 }, (_, i) => {
      const a = (i * 30 * Math.PI) / 180, w = (10 * Math.PI) / 180
      return [r1(50 + 50 * Math.cos(a)), r1(50 + 50 * Math.sin(a)), r1(50 + 29 * Math.cos(a + w)), r1(50 + 29 * Math.sin(a + w)), r1(50 + 29 * Math.cos(a - w)), r1(50 + 29 * Math.sin(a - w))]
    })],
  },
  fulmen: { solid: [[61, 0, 15, 57, 45, 57, 31, 100, 87, 38, 57, 38, 78, 0]] },
  flamma: {
    solid: [[50, 1, 62, 25, 70, 14, 83, 46, 81, 72, 67, 92, 50, 99, 33, 92, 19, 72, 17, 47, 28, 27, 36, 41, 40, 22]],
    holes: [[50, 50, 59, 69, 55, 87, 45, 87, 41, 69]],
  },
  corona: {
    solid: [[7, 89, 93, 89, 93, 74, 99, 24, 74, 51, 50, 11, 26, 51, 1, 24, 7, 74]],
    holes: [lozenge(29, 81.5, 4, 4), lozenge(50, 81.5, 4, 4), lozenge(71, 81.5, 4, 4)],
  },
  gladius: { solid: [sym([50, 0, 39, 13, 39, 62, 18, 62, 18, 74, 43, 74, 43, 88, 35, 94, 50, 100])] },
  hasta: { solid: [sym([50, 0, 31, 24, 41, 34, 24, 40, 24, 48, 42, 48, 42, 97, 50, 100])] },
  ancora: {
    solid: [regular(50, 12, 11, 8, -67.5), [25, 25, 75, 25, 75, 34, 25, 34], [44.5, 20, 55.5, 20, 55.5, 88, 44.5, 88],
      [4, 48, 12, 74, 30, 90, 50, 97, 70, 90, 88, 74, 96, 48, 81, 60, 68, 76, 50, 82, 32, 76, 19, 60]],
    holes: [regular(50, 12, 5, 8, -67.5)],
  },
  clavis: {
    solid: [regular(50, 21, 21, 8, -67.5), [42, 38, 58, 38, 58, 99, 42, 99], [35, 43, 65, 43, 65, 51, 35, 51], [57, 67, 79, 67, 79, 79, 67, 79, 67, 86, 79, 86, 79, 99, 57, 99]],
    holes: [regular(50, 21, 9, 8, -67.5)],
  },
  rota: {
    solid: [regular(50, 50, 48, 16, -90 + 11.25), regular(50, 50, 11, 8, -67.5), ...[0, 45, 90, 135].map((d) => rect(50, 50, 80, 7.5, d))],
    holes: [regular(50, 50, 37, 16, -90 + 11.25)],
  },
  navis: {
    solid: [[1, 60, 99, 60, 86, 84, 14, 84], [46.5, 6, 53.5, 6, 53.5, 62, 46.5, 62], [57, 12, 57, 56, 91, 56], [43, 18, 43, 56, 12, 56], [53, 4, 67, 9, 53, 14]],
  },
  turris: {
    solid: [sym([50, 4, 43, 4, 43, 16, 31, 16, 31, 4, 16, 4, 16, 30, 23, 30, 21, 99, 41, 99, 41, 80, 50, 70])],
    holes: [[46, 35, 54, 35, 54, 51, 46, 51]],
  },
  porta: {
    solid: [sym([50, 34, 31, 34, 31, 12, 23, 12, 23, 21, 14, 21, 14, 12, 4, 12, 4, 99, 38, 99, 38, 66, 50, 54])],
    holes: [[14, 34, 21, 34, 21, 48, 14, 48], [79, 34, 86, 34, 86, 48, 79, 48]],
  },
  pons: {
    solid: [[0, 30, 4, 30, 4, 24, 12, 24, 12, 30, 88, 30, 88, 24, 96, 24, 96, 30, 100, 30, 100, 92, 90, 92, 90, 72, 84, 60, 75, 54, 66, 60, 60, 72, 60, 92, 40, 92, 40, 72, 34, 60, 25, 54, 16, 60, 10, 72, 10, 92, 0, 92]],
  },
  mons: { solid: [[0, 95, 22, 50, 33, 62, 57, 5, 77, 44, 86, 34, 100, 95]] },
  fons: {
    solid: [[6, 63, 94, 63, 87, 72, 77, 72, 71, 91, 29, 91, 23, 72, 13, 72], [44, 40, 56, 40, 56, 64, 44, 64], [50, 1, 58, 12, 56, 40, 44, 40, 42, 12],
      strip([45, 20, 31, 16, 18, 25, 13, 42, 13, 58], 7), mirror(strip([45, 20, 31, 16, 18, 25, 13, 42, 13, 58], 7))],
  },
  arbor: {
    solid: [sym([50, 1, 32, 5, 16, 17, 7, 35, 11, 54, 25, 66, 43, 69, 41, 99, 50, 99])],
  },
  quercus: {
    solid: [sym([50, 0, 40, 8, 42, 16, 31, 14, 29, 26, 35, 34, 25, 34, 21, 47, 33, 55, 22, 59, 24, 72, 38, 73, 36, 83, 45, 87, 46, 99, 50, 99])],
    holes: [[49, 12, 51, 12, 51, 84, 49, 84]],
  },
  lilium: {
    solid: [[50, 2, 59, 26, 55, 48, 45, 48, 41, 26], [8, 13, 31, 21, 47, 46, 40, 52, 21, 43], mirror([8, 13, 31, 21, 47, 46, 40, 52, 21, 43]),
      [37, 46, 63, 46, 59, 59, 41, 59], [46.5, 56, 53.5, 56, 53.5, 99, 46.5, 99], [53, 82, 76, 64, 70, 82, 53, 90], mirror([53, 76, 76, 58, 70, 76, 53, 84])],
  },
  rosa: { solid: [rose(), regular(50, 52, 7, 5, 90)], holes: [regular(50, 52, 13, 5, 90)] },
  spica: {
    solid: [strip([50, 99, 50, 28], 7), lozenge(50, 15, 8, 15),
      ...[0, 1, 2, 3].flatMap((i) => [lozenge(38, 33 + i * 15, 8, 13, -38), lozenge(62, 33 + i * 15, 8, 13, 38)])],
  },
}

// ── contrast, WCAG 2.2 ──
const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
export function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function contrast(a: string, b: string): number {
  const x = luminance(a), y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

// ── composition ──
const place = (ring: Ring, at: Partition['at']): Ring => ring.map((v, i) => r1(i % 2 ? at.y + (v - 50) * at.k : at.x + (v - 50) * at.k))
const areaOf = (rings: Ring[]) => Math.abs(rings.reduce((s, r) => s + area2(r), 0)) / 2

/** The pieces of a club's crest. Throws on a colour, partition or charge with no drawing. */
export function composeCrest(club: CrestClub, drawing: CrestDrawing = CREST): Crest {
  const p0 = drawing.colours[club.primaryColour], s0 = drawing.colours[club.secondaryColour]
  const part = drawing.partitions[club.crestPartition], charge = drawing.charges[club.crestCharge]
  if (!p0) throw new Error(`no colour ${club.primaryColour}`)
  if (!s0) throw new Error(`no colour ${club.secondaryColour}`)
  if (!part) throw new Error(`no partition ${club.crestPartition}`)
  if (!charge?.solid.length) throw new Error(`no charge ${club.crestCharge}`)
  // solids turn clockwise and holes the other way, so the non-zero rule cuts the holes
  const rings = [...charge.solid.map((r) => orient(place(r, part.at), 1)), ...(charge.holes ?? []).map((r) => orient(place(r, part.at), -1))]
  const second = part.second.map((r) => clip(r, SHIELD)).filter((r) => r.length)
  const onSecond = second.flatMap((reg) => rings.map((r) => clip(r, reg)).filter((r) => r.length))
  const crossesSecond = areaOf(onSecond) > 0.5
  const white = drawing.colours.white ?? '#ffffff', black = drawing.colours.black ?? '#000000'
  // The charge on fields p and s: counterchanged when they reach 3:1, otherwise white or black, whichever stands further from the
  // field colours under it; legible when every colour of the charge reaches 3:1 against the field it lies on.
  const paint = (p: string, s: string) => {
    if (contrast(p, s) >= CHARGE_CONTRAST) return { p, s, fill: s, counterchanged: true, legible: true }
    const under = crossesSecond ? [p, s] : [p]
    const least = (c: string) => Math.min(...under.map((u) => contrast(c, u)))
    const fill = least(white) >= least(black) ? white : black
    return { p, s, fill, counterchanged: false, legible: least(fill) >= CHARGE_CONTRAST }
  }
  // the kit's shirt and second colour first. A shirt with no second colour takes the palette colour with more contrast against it;
  // when the charge cannot be read on a pair, the partition tries the other palette colour, then white, then black, and last the
  // palette's own pair, which `scripts/check-crests.ts` holds legible.
  let colours = paint(p0, s0)
  if (club.kitShirt) {
    const shirt = club.kitShirt
    const palette = contrast(s0, shirt) >= contrast(p0, shirt) ? [s0, p0] : [p0, s0]
    const seconds = [...(club.kitSecond ? [club.kitSecond] : []), ...palette, white, black]
    colours = seconds.map((sc) => paint(shirt, sc)).find((c) => c.legible) ?? colours
  }
  const { p, s, fill, counterchanged } = colours
  const pieces: Piece[] = [
    { part: 'rim', rings: [RIM_EDGE], fill: RIM.edge },
    { part: 'ground', rings: [RIM_GROUND], fill: RIM.ground },
    { part: 'field', rings: [SHIELD], fill: p },
  ]
  if (second.length) pieces.push({ part: 'field', rings: second, fill: s })
  pieces.push({ part: 'charge', rings, fill })
  if (counterchanged && onSecond.length) pieces.push({ part: 'charge', rings: onSecond, fill: p })
  const xs = RIM_EDGE.filter((_, i) => i % 2 === 0), ys = RIM_EDGE.filter((_, i) => i % 2 === 1)
  const x0 = Math.floor(Math.min(...xs)), y0 = Math.floor(Math.min(...ys))
  return { viewBox: [x0, y0, Math.ceil(Math.max(...xs)) - x0, Math.ceil(Math.max(...ys)) - y0], pieces, counterchanged }
}

const d = (rings: Ring[]) => rings.map((r) => 'M' + pairs(r).map(([x, y]) => `${r1(x)} ${r1(y)}`).join('L') + 'Z').join('')

/** The crest as an SVG element `height` px high, with no outline, gradient or stroke. */
export function crestSvg(club: CrestClub, height: number, drawing: CrestDrawing = CREST): string {
  const c = composeCrest(club, drawing), [x, y, w, h] = c.viewBox
  const width = Math.round((height * w) / h * 10) / 10
  return `<svg class="crest" viewBox="${x} ${y} ${w} ${h}" width="${width}" height="${height}" aria-hidden="true">${c.pieces.map((q) => `<path d="${d(q.rings)}" fill="${q.fill}"/>`).join('')}</svg>`
}

export const CREST: CrestDrawing = { colours: CLUB_COLOURS, partitions: PARTITIONS, charges: CHARGES }
