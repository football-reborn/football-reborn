// The match page's kit table draws every colour name of the contract (14 names), each as a hex value.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'

import { COLOURS } from '../packages/contract/src/index.ts'

function table(): Record<string, string> {
  const source = fs.readFileSync(new URL('../game/pages/match/kits.mjs', import.meta.url), 'utf8')
  const body = source.match(/const COLOURS = \{([^}]*)\}/)?.[1]
  assert.ok(body, 'game/pages/match/kits.mjs has a COLOURS table')
  return Object.fromEntries([...body.matchAll(/(\w+): '([^']*)'/g)].map((m) => [m[1], m[2]]))
}

// CIE76, as the kit table measures two shirts.
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
function lab(hex: string): number[] {
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255))
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116)
  const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, Y = 0.2126 * r + 0.7152 * g + 0.0722 * b, Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))]
}
const distance = (a: string, b: string) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]))

test('one hex value for each of the 14 colour names', () => {
  const colours = table()
  assert.deepEqual(Object.keys(colours).sort(), [...COLOURS].sort())
  for (const [name, hex] of Object.entries(colours)) assert.match(hex, /^#[0-9a-f]{6}$/, `${name} is #rrggbb`)
})

test('pink and brown stand as far from every other colour as the twelve stand from each other', () => {
  const colours = table()
  const twelve = Object.keys(colours).filter((n) => n !== 'pink' && n !== 'brown')
  const closestPair = Math.min(...twelve.flatMap((a, i) => twelve.slice(i + 1).map((b) => distance(colours[a], colours[b]))))
  for (const name of ['pink', 'brown']) {
    const nearest = Math.min(...Object.keys(colours).filter((n) => n !== name).map((n) => distance(colours[name], colours[n])))
    assert.ok(nearest >= closestPair, `${name} is ${nearest.toFixed(1)} from its nearest colour, under the twelve's ${closestPair.toFixed(1)}`)
  }
})
