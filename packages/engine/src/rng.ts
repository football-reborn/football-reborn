// Seeded randomness (DEC-10): sfc32 streams seeded by cyrb128 of the world seed and a purpose key.
// No generator state is stored; every draw comes from a stream derived on demand.
import { PI, cos, exp, ln, sqrt } from './math.ts'

/** 128-bit multiply-xor string hash: four unsigned 32-bit words. */
export function cyrb128(s: string): [number, number, number, number] {
  let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762
  for (let i = 0; i < s.length; i++) {
    const k = s.charCodeAt(i)
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067)
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233)
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213)
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179)
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067)
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233)
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213)
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179)
  h1 ^= h2 ^ h3 ^ h4
  h2 ^= h1
  h3 ^= h1
  h4 ^= h1
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0]
}

export interface Rng {
  /** Uniform in [0, 1) with 32-bit resolution. */
  next(): number
  /** Integer in [lo, hi], inclusive. */
  int(lo: number, hi: number): number
  /** Standard normal by Box–Muller (two uniforms). */
  normal(): number
  /** Triangular by inverse CDF (one uniform). */
  triangular(min: number, mode: number, max: number): number
  /** Poisson by inversion: one uniform, so a higher rate never yields fewer events on the same draw. */
  poisson(lambda: number): number
  /** Fisher–Yates, in place. */
  shuffle<T>(xs: T[]): void
  /** Cumulative scan in input order. */
  pickWeighted<T>(xs: readonly T[], weight: (x: T) => number): T
}

class Sfc32 implements Rng {
  a: number
  b: number
  c: number
  d: number
  next: () => number
  normal: () => number

  constructor(a: number, b: number, c: number, d: number) {
    this.a = a
    this.b = b
    this.c = c
    this.d = d
    this.next = () => {
      let a = this.a, b = this.b, c = this.c, d = this.d
      a |= 0; b |= 0; c |= 0; d |= 0
      const t = (((a + b) | 0) + d) | 0
      d = (d + 1) | 0
      a = b ^ (b >>> 9)
      b = (c + (c << 3)) | 0
      c = (c << 21) | (c >>> 11)
      c = (c + t) | 0
      this.a = a; this.b = b; this.c = c; this.d = d
      return (t >>> 0) / 4294967296
    }
    this.normal = () => sqrt(-2 * ln(1 - this.next())) * cos(2 * PI * this.next())
  }

  int(lo: number, hi: number): number {
    return lo + Math.floor(this.next() * (hi - lo + 1))
  }

  triangular(min: number, mode: number, max: number): number {
    const u = this.next(), f = (mode - min) / (max - min)
    return u < f ? min + sqrt(u * (max - min) * (mode - min)) : max - sqrt((1 - u) * (max - min) * (max - mode))
  }

  poisson(lambda: number): number {
    if (!(lambda > 0) || !Number.isFinite(lambda)) throw new RangeError(`poisson rate must be positive and finite: ${lambda}`)
    const u = this.next()
    let k = 0, p = exp(-lambda), cdf = p
    while (u >= cdf && p > 0) {
      k++
      p *= lambda / k
      cdf += p
    }
    return k
  }

  shuffle<T>(xs: T[]): void {
    for (let i = xs.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1))
      const t = xs[i]; xs[i] = xs[j]; xs[j] = t
    }
  }

  pickWeighted<T>(xs: readonly T[], weight: (x: T) => number): T {
    const w = xs.map(weight)
    let u = this.next() * w.reduce((s, x) => s + x, 0), i = 0
    while (i < xs.length - 1 && u >= w[i]) u -= w[i++]
    return xs[i]
  }
}

const seedWords = new Uint32Array(4)

/** cyrb128 of `${seed}|${key.join('|')}`, fed part by part into module scratch. */
function hashStream(seed: string, key: readonly unknown[]): void {
  let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762
  const s = String(seed)
  for (let i = 0; i < s.length; i++) {
    const k = s.charCodeAt(i)
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067)
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233)
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213)
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179)
  }
  {
    const k = 124
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067)
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233)
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213)
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179)
  }
  for (let p = 0; p < key.length; p++) {
    if (p > 0) {
      const k = 124
      h1 = h2 ^ Math.imul(h1 ^ k, 597399067)
      h2 = h3 ^ Math.imul(h2 ^ k, 2869860233)
      h3 = h4 ^ Math.imul(h3 ^ k, 951274213)
      h4 = h1 ^ Math.imul(h4 ^ k, 2716044179)
    }
    const part = key[p]
    const t = part == null ? '' : typeof part === 'string' ? part : String(part)
    for (let i = 0; i < t.length; i++) {
      const k = t.charCodeAt(i)
      h1 = h2 ^ Math.imul(h1 ^ k, 597399067)
      h2 = h3 ^ Math.imul(h2 ^ k, 2869860233)
      h3 = h4 ^ Math.imul(h3 ^ k, 951274213)
      h4 = h1 ^ Math.imul(h4 ^ k, 2716044179)
    }
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067)
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233)
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213)
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179)
  h1 ^= h2 ^ h3 ^ h4
  h2 ^= h1
  h3 ^= h1
  h4 ^= h1
  seedWords[0] = h1 >>> 0
  seedWords[1] = h2 >>> 0
  seedWords[2] = h3 >>> 0
  seedWords[3] = h4 >>> 0
}

export function stream(seed: string, ...key: (string | number)[]): Rng {
  hashStream(seed, key)
  let a = seedWords[0], b = seedWords[1], c = seedWords[2], d = seedWords[3]
  for (let i = 0; i < 15; i++) {
    a |= 0; b |= 0; c |= 0; d |= 0
    const t = (((a + b) | 0) + d) | 0
    d = (d + 1) | 0
    a = b ^ (b >>> 9)
    b = (c + (c << 3)) | 0
    c = (c << 21) | (c >>> 11)
    c = (c + t) | 0
  }
  return new Sfc32(a, b, c, d)
}
