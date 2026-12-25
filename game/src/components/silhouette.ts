// The clone's silhouette (docs/style-guide.md §5, model E; PRINCIPLES.md P8): flat polygons in solid fills, built from the integer
// `look` of the views (a hash of the seed and the clone id, runtime-design §10.1) and the role alone, so the same clone always
// draws the same pose and no ability reaches it (P3). The game's own drawing of model E, from the measures of the style guide and
// the editor's figure (`editor/src/components/silhouette.ts`): every clone is grey with the crop and no beard (DEC-62). Pure
// TypeScript with no imports; `Silhouette.tsx` paints the tones from the style guide's tokens. P8: the card's floodlights are solid
// bands pre-mixed with the floor, the figure has no shadow and the kit's lower half is a solid mix, so no polygon is translucent.

export const FRAME = { width: 300, height: 240 }

export type Tone =
  | 'back-floor' | 'back-beam-1' | 'back-beam-2' | 'back-lamp'
  | 'skin' | 'skin-far' | 'skin-shade' | 'leg-far' | 'head' | 'hair' | 'edge'
  | 'shirt' | 'sleeve' | 'sleeve-far' | 'shorts' | 'hem' | 'socks' | 'socks-far' | 'kit-shade'
  | 'glove' | 'glove-far' | 'boot' | 'boot-far' | 'ball-line' | 'ball' | 'ball-mark'

export interface Polygon { tone: Tone; points: string }
export interface SilhouetteDrawing { polygons: Polygon[]; pose: string; mirrored: boolean }

type Point = [number, number]
type Joints = [number, number]

// Limb directions in degrees from straight down, positive towards the front; `lean` tilts the spine
// the same way. A knee bends only backwards and an elbow only forwards. `ball` sits relative to the
// hip in body lengths. `keeper` poses belong to goalkeepers and the others to everyone else.
const POSES: { name: string; lean: number; arms: [Joints, Joints]; legs: [Joints, Joints]; ball?: Point; airborne?: boolean; keeper?: boolean }[] = [
  { name: 'run', lean: 14, arms: [[-50, 35], [45, 120]], legs: [[55, -5], [-25, -95]] },
  { name: 'strike', lean: -10, arms: [[-60, -25], [55, 100]], legs: [[70, 35], [5, -12]], ball: [1.15, 0.62] },
  { name: 'dribble', lean: 16, arms: [[-40, 15], [35, 70]], legs: [[38, -22], [-18, -62]], ball: [0.95, 0.85] },
  { name: 'header', lean: 5, arms: [[-30, 35], [30, 95]], legs: [[18, -25], [-6, -48]], ball: [0.3, -1.8], airborne: true },
  { name: 'arms-up', lean: -4, arms: [[150, 172], [-150, -136]], legs: [[10, -8], [-16, -34]] },
  { name: 'stance', lean: 2, arms: [[14, 34], [-14, 12]], legs: [[9, 0], [-9, -14]], ball: [0.55, 0.78] },
  { name: 'slide', lean: -55, arms: [[-70, -45], [70, 110]], legs: [[84, 80], [75, -75]], ball: [1.5, 0.18] },
  { name: 'volley', lean: -32, arms: [[-90, -55], [70, 115]], legs: [[95, 70], [8, -20]], ball: [1.45, 0] },
  { name: 'dive', lean: 78, arms: [[105, 110], [112, 118]], legs: [[-85, -100], [-70, -110]], ball: [2.08, -0.63], airborne: true, keeper: true },
  { name: 'catch', lean: 4, arms: [[120, 150], [105, 135]], legs: [[14, -6], [-14, -30]], ball: [0.95, -1.62], keeper: true },
  { name: 'ready', lean: 18, arms: [[30, 75], [20, 65]], legs: [[32, -24], [-6, -50]], keeper: true },
]

// Model E's proportions in body units: thigh, shin, torso, neck, upper arm, forearm (docs/mockups/figures, PE)
const E = { th: 1.4, sh: 1.34, torso: 1.7, neck: 0.62, up: 0.96, fo: 0.86 }
// The head in profile, in units of HEAD_R (half its height), facing +x, from the crown (y = -1) to the chin (y = 0.98)
const HEAD_R = 0.38
const SKULL = [-0.15, -1, 0.42, -0.82, 0.62, -0.45, 0.66, -0.12, 0.84, 0.36, 0.64, 0.44, 0.66, 0.62, 0.6, 0.76, 0.62, 0.9, 0.42, 0.98, -0.22, 0.66, -0.52, 0.46, -0.86, -0.05, -0.68, -0.72]
const JAW = [[-0.1, 0.25, 0.38, 0.5, 0.42, 0.98, -0.22, 0.66], [-0.34, -0.02, -0.12, 0, -0.1, 0.32, -0.3, 0.38]] // the side of the jaw and the ear
// Editor pose units (the old figure's 60 per body length) to model E's body units
const POSE_UNIT = 60 / 28

function regular(centre: Point, radius: number, sides: number, rotation = 0, squash = 1): Point[] {
  return Array.from({ length: sides }, (_, i) => {
    const angle = rotation + (i * 2 * Math.PI) / sides
    return [centre[0] + Math.cos(angle) * radius, centre[1] + Math.sin(angle) * radius * squash] as Point
  })
}

function random(id: number): () => number {
  let state = (Math.imul(id, 2654435761) ^ 0x9e3779b9) >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const radians = (degrees: number) => (degrees * Math.PI) / 180
const along = (from: Point, angle: number, length: number): Point => [from[0] + Math.sin(angle) * length, from[1] + Math.cos(angle) * length]
const mid = (a: Point, b: Point, k: number): Point => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]
const pairs = (flat: number[], at: (x: number, y: number) => Point): Point[] => {
  const out: Point[] = []
  for (let i = 0; i < flat.length; i += 2) out.push(at(flat[i], flat[i + 1]))
  return out
}

/** A limb: a four-sided strip from a to b, widthA wide at a and widthB at b (full widths, as on the match screen). */
function quad(a: Point, b: Point, widthA: number, widthB: number): Point[] {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
  const nx = -(b[1] - a[1]) / length
  const ny = (b[0] - a[0]) / length
  return [
    [a[0] + (nx * widthA) / 2, a[1] + (ny * widthA) / 2],
    [b[0] + (nx * widthB) / 2, b[1] + (ny * widthB) / 2],
    [b[0] - (nx * widthB) / 2, b[1] - (ny * widthB) / 2],
    [a[0] - (nx * widthA) / 2, a[1] - (ny * widthA) / 2],
  ]
}

/** The part of `subject` inside the convex polygon `clip` (Sutherland–Hodgman), as the hem's band is cut to the shorts. */
function clipPolygon(subject: Point[], clip: Point[]): Point[] {
  let area = 0
  for (let i = 0; i < clip.length; i++) {
    const [x0, y0] = clip[i], [x1, y1] = clip[(i + 1) % clip.length]
    area += x0 * y1 - x1 * y0
  }
  const sign = Math.sign(area) || 1
  const inside = (p: Point, a: Point, b: Point) => sign * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) >= 0
  const cross = (p: Point, q: Point, a: Point, b: Point): Point => {
    const d = (p[0] - q[0]) * (a[1] - b[1]) - (p[1] - q[1]) * (a[0] - b[0])
    const t = ((p[0] - a[0]) * (a[1] - b[1]) - (p[1] - a[1]) * (a[0] - b[0])) / d
    return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
  }
  let out = subject
  for (let i = 0; i < clip.length && out.length; i++) {
    const a = clip[i], b = clip[(i + 1) % clip.length], input = out
    out = []
    for (let j = 0; j < input.length; j++) {
      const p = input[j], q = input[(j + 1) % input.length]
      if (inside(q, a, b)) {
        if (!inside(p, a, b)) out.push(cross(p, q, a, b))
        out.push(q)
      } else if (inside(p, a, b)) out.push(cross(p, q, a, b))
    }
  }
  return out
}

// The floodlit floor of the card: a floor band, two cones of light from the lamp at the top, the lamp; each a solid tone
const BACKDROP: { tone: Tone; points: Point[] }[] = [
  { tone: 'back-floor', points: [[0, 196], [300, 196], [300, 240], [0, 240]] },
  { tone: 'back-beam-2', points: [[108, 0], [192, 0], [292, 214], [8, 214]] },
  { tone: 'back-beam-1', points: [[124, 0], [176, 0], [262, 214], [38, 214]] },
  { tone: 'back-lamp', points: [[136, 0], [164, 0], [168, 6], [132, 6]] },
]

// The clone's crop (DEC-62) and the floodlights on its crown, in the head's units
const E_HAIR = [-0.9, 0.1, -0.74, -0.78, -0.16, -1.1, 0.46, -0.92, 0.66, -0.56, 0.28, -0.56, -0.12, -0.4, -0.36, -0.04, -0.52, 0.3]
const E_CROWN = [-0.74, -0.78, -0.16, -1.1, 0.46, -0.92, 0.4, -0.8, -0.16, -0.97, -0.66, -0.68]

type Part = { tone: Tone; points: Point[] }

/** the figures drawn, by look and role, so a card whose figure a screen drew ahead opens without drawing it (P6). */
const drawn = new Map<string, SilhouetteDrawing>()
/** The most figures kept; the oldest goes first. */
const DRAWN_MAX = 256

/** The silhouette of the clone with `look` and `role` (a goalkeeper, `P`, takes a keeper's pose and gloves), drawn once. */
export function silhouette(look: number, role: string): SilhouetteDrawing {
  const key = `${look}:${role}`
  let drawing = drawn.get(key)
  if (!drawing) {
    drawing = draw(look, role)
    if (drawn.size >= DRAWN_MAX) drawn.delete(drawn.keys().next().value!)
    drawn.set(key, drawing)
  }
  return drawing
}

function draw(look: number, role: string): SilhouetteDrawing {
  const next = random(look)
  const pick = (count: number) => Math.floor(next() * count)
  const jitter = (degrees: number) => radians((next() * 2 - 1) * degrees)

  const keeper = role === 'P'
  const pool = POSES.filter((p) => Boolean(p.keeper) === keeper)
  const pose = pool[pick(pool.length)]
  const mirrored = next() < 0.5

  const figure: Part[] = []
  const add = (tone: Tone, points: Point[]) => { if (points.length >= 3) figure.push({ tone, points }) }

  // The skeleton, in body units with the hip at the origin, facing +x
  const lean = radians(pose.lean) + jitter(5)
  const hip: Point = [0, 0]
  const sh: Point = [Math.sin(lean) * E.torso, -Math.cos(lean) * E.torso]
  const legOf = ([thigh, shin]: Joints) => {
    const knee = along(hip, radians(thigh) + jitter(6), E.th)
    const shinAngle = radians(shin) + jitter(6)
    return { knee, foot: along(knee, shinAngle, E.sh), shinAngle }
  }
  const armOf = ([upper, lower]: Joints) => {
    const elbow = along(sh, radians(upper) + jitter(6), E.up)
    return { elbow, hand: along(elbow, radians(lower) + jitter(6), E.fo) }
  }
  const [nearLeg, farLeg] = [legOf(pose.legs[0]), legOf(pose.legs[1])]
  const [nearArm, farArm] = [armOf(pose.arms[0]), armOf(pose.arms[1])]

  const arm = ({ elbow, hand }: { elbow: Point; hand: Point }, near: boolean) => {
    const skin: Tone = near ? 'skin' : 'skin-far'
    add(skin, quad(sh, elbow, 0.28, 0.24))
    add(skin, quad(elbow, hand, 0.24, 0.17))
    add(skin, regular(elbow, 0.125, 8, Math.PI / 8)) // the elbow, so a bent arm shows no notch
    add(near ? 'sleeve' : 'sleeve-far', quad(sh, mid(sh, elbow, 0.55), 0.34, 0.3))
    add(keeper ? (near ? 'glove' : 'glove-far') : skin, regular(hand, keeper ? 0.24 : 0.15, 4, Math.PI / 4))
  }
  // On the card the boot turns with the shin, so a slide or a dive keeps its feet on the legs
  const boot = (foot: Point, shinAngle: number): Point[] =>
    ([[-0.16, -0.2], [0.42, -0.08], [0.44, 0.06], [-0.18, 0.06]] as Point[]).map(([x, y]) => [
      foot[0] + x * Math.cos(shinAngle) + y * Math.sin(shinAngle),
      foot[1] - x * Math.sin(shinAngle) + y * Math.cos(shinAngle),
    ])
  const leg = ({ knee, foot, shinAngle }: { knee: Point; foot: Point; shinAngle: number }, near: boolean) => {
    const skin: Tone = near ? 'skin-shade' : 'leg-far' // the legs are in the floodlights' shade, a tone below the arms
    add(skin, quad(hip, knee, 0.44, 0.32))
    add(skin, quad(knee, foot, 0.32, 0.22))
    add(skin, regular(knee, 0.165, 8, Math.PI / 8)) // the knee, so a bent leg shows no notch
    add(near ? 'socks' : 'socks-far', quad(mid(knee, foot, 0.42), foot, 0.36, 0.26))
    add(near ? 'boot' : 'boot-far', boot(foot, shinAngle))
  }

  arm(farArm, false)
  leg(farLeg, false)
  leg(nearLeg, true)

  // The head follows the lean of the spine, a little less than the spine itself
  const tilt = lean * 0.7
  const head = along(sh, Math.PI - tilt, E.neck)
  const turn = (x: number, y: number): Point => [
    head[0] + x * Math.cos(tilt) - y * Math.sin(tilt),
    head[1] + x * Math.sin(tilt) + y * Math.cos(tilt),
  ]
  const onHead = (flat: number[]) => pairs(flat, (x, y) => turn(x * HEAD_R, y * HEAD_R))
  add('skin-shade', quad([sh[0] + 0.02, sh[1] + 0.04], turn(-0.18 * HEAD_R, 0.55 * HEAD_R), 0.3, 0.28)) // the neck

  const torso: Point[] = [
    [sh[0] - 0.42, sh[1] - 0.05], [sh[0] + 0.38, sh[1] + 0.02],
    [hip[0] + 0.32, hip[1] - 0.22], [hip[0] - 0.36, hip[1] - 0.22],
  ]
  const shorts: Point[] = [[-0.38, -0.3], [0.36, -0.32], [0.42, 0.38], [0.02, 0.3], [-0.42, 0.38]]
  add('shorts', shorts)
  add('shirt', torso)
  // the shorts a flat tone darker under the shirt's hem, so shorts and shirt stay apart in a kit of one colour
  add('hem', clipPolygon(shorts, [[-0.5, -0.22], [0.5, -0.22], [0.5, -0.05], [-0.5, -0.05]]))
  // the hard line between the lit top of the shirt and its lower half turned towards rust (style guide §5, card only)
  const lit = mid(torso[3], torso[0], 0.58), litFront = mid(torso[2], torso[1], 0.4)
  add('kit-shade', clipPolygon([lit, litFront, [hip[0] + 0.44, hip[1] + 0.4], [hip[0] - 0.44, hip[1] + 0.4]], torso))   // solid, so cut to the shirt
  add('edge', [torso[0], torso[1], [torso[1][0] - 0.06, torso[1][1] + 0.12], [torso[0][0] + 0.1, torso[0][1] + 0.12]]) // the floodlights on the shoulders

  add('head', onHead(SKULL))
  for (const part of JAW) add('skin-shade', onHead(part))
  add('hair', onHead(E_HAIR))
  add('edge', onHead(E_CROWN))

  arm(nearArm, true)

  let ball: Point | null = null
  if (pose.ball) {
    ball = [pose.ball[0] * POSE_UNIT, pose.ball[1] * POSE_UNIT]
    add('ball-line', regular(ball, 0.44, 8, Math.PI / 8))
    add('ball', regular(ball, 0.36, 8, Math.PI / 8))
    add('ball-mark', regular(ball, 0.15, 5, -Math.PI / 2))
  }

  const lowest = Math.max(nearLeg.foot[1], farLeg.foot[1])
  return {
    polygons: [...BACKDROP, ...fitToFrame(figure, lowest, pose.airborne)].map(({ tone, points }: Part) => ({
      tone, points: points.map(([x, y]) => `${(mirrored ? FRAME.width - x : x).toFixed(1)},${y.toFixed(1)}`).join(' '),
    })),
    pose: pose.name, mirrored,
  }
}

// Every pose, however wide, sits whole inside the frame; a figure stands on the ground unless it flies.
function fitToFrame(figure: Part[], lowestFoot: number, airborne = false): Part[] {
  const all = figure.flatMap((f) => f.points)
  const xs = all.map(([x]) => x)
  const ys = all.map(([, y]) => y)
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const margin = { x: 22, top: 18, bottom: 14 }
  const fit = Math.min(
    (FRAME.width - margin.x * 2) / (maxX - minX),
    (FRAME.height - margin.top - margin.bottom) / (maxY - minY),
    40,
  )
  const left = (FRAME.width - (maxX - minX) * fit) / 2
  const floor = FRAME.height - margin.bottom
  // a figure on the ground stands with its lower boot's sole on the floor; one in the air keeps clear of it
  const top = airborne
    ? Math.max(margin.top, (FRAME.height - (maxY - minY) * fit) / 2 - margin.top)
    : floor - (Math.min(maxY, lowestFoot + 0.06) - minY) * fit
  const place = ([x, y]: Point): Point => [left + (x - minX) * fit, Math.min(FRAME.height, top + (y - minY) * fit)]
  return figure.map((f) => ({ ...f, points: f.points.map(place) }))
}
