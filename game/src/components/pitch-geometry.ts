// The pitch's geometry: a real pitch of 68 × 105 units (metres), attack at the top, and where each slot of a formation stands on
// it. The pitch never changes shape with the formation; a slot's place comes from its line and lane, so a formation change moves
// the shirts and never the pitch. Each slot fills a box of SLOT_W × SLOT_L units round its place, and no two boxes of any formation
// overlap or leave the pitch (game/test/pitch-geometry.test.ts).
import type { Slot } from '../worker/protocol.ts'

export const PITCH_W = 68
export const PITCH_L = 105
/** A slot's box: across the pitch and along it, in units. */
export const SLOT_W = 12
export const SLOT_L = 12.5

/** The pitch's lines, attack first. */
export const LINES = ['FW', 'AM', 'MF', 'DM', 'DF', 'LIB', 'GK'] as const
export type Line = (typeof LINES)[number]
export const lineOf = (slot: Slot): Line => (slot === 'GK' || slot === 'LIB' ? slot : (slot.slice(1) as Line))

/** How far from the attacked goal line each line stands: 13 units or more apart, the goalkeeper's box inside the goal line. */
const DEPTH: Record<Line, number> = { FW: 17, AM: 31, MF: 45, DM: 59, DF: 72.5, LIB: 85.5, GK: 98.5 }
/** A line with wide slots spreads from one wing to the other; a line of central slots stands round the middle, GAP apart. */
const WING = 9
const GAP = 14
const LANE: Record<string, number> = { L: 0, C: 1, R: 2 }
const laneOf = (slot: Slot): number => (slot === 'GK' || slot === 'LIB' ? 1 : LANE[slot[0]])

/** Each slot's place [across, along] in units, in the formation's slot order. */
export function slotPlaces(slots: readonly Slot[]): [number, number][] {
  const out: [number, number][] = new Array(slots.length)
  for (const line of LINES) {
    const at = slots.map((s, i) => [s, i] as const).filter(([s]) => lineOf(s) === line)
      .sort((a, b) => laneOf(a[0]) - laneOf(b[0]) || a[1] - b[1])
    const n = at.length
    const wide = at.some(([s]) => laneOf(s) !== 1)
    at.forEach(([, i], k) => {
      const x = n === 1 ? PITCH_W / 2 : wide ? WING + ((PITCH_W - 2 * WING) * k) / (n - 1) : PITCH_W / 2 + (k - (n - 1) / 2) * GAP
      out[i] = [x, DEPTH[line]]
    })
  }
  return out
}

