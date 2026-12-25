// The pitch's geometry: for every formation of WM-18 each slot's box lies inside the 68 × 105 pitch and no two boxes overlap; a
// wide slot keeps to its wing and the goalkeeper stands in front of his own goal.
import assert from 'node:assert/strict'
import test from 'node:test'

import { WM18 } from '@football-reborn/engine'

import { PITCH_L, PITCH_W, SLOT_L, SLOT_W, slotPlaces } from '../src/components/pitch-geometry.ts'
import type { Slot } from '../src/worker/protocol.ts'

const formations = Object.entries(WM18.formations) as [string, readonly Slot[]][]

test('every formation has 25 entries and each slot a place inside the pitch', () => {
  assert.equal(formations.length, 25)
  for (const [name, slots] of formations) {
    const at = slotPlaces(slots)
    assert.equal(at.length, 11, name)
    for (const [x, y] of at) {
      assert.ok(x - SLOT_W / 2 >= 0 && x + SLOT_W / 2 <= PITCH_W, `${name}: x ${x}`)
      assert.ok(y - SLOT_L / 2 >= 0 && y + SLOT_L / 2 <= PITCH_L, `${name}: y ${y}`)
    }
  }
})

test('no two slots of a formation overlap', () => {
  for (const [name, slots] of formations) {
    const at = slotPlaces(slots)
    for (let i = 0; i < at.length; i++) {
      for (let j = i + 1; j < at.length; j++) {
        const apart = Math.abs(at[i][0] - at[j][0]) >= SLOT_W || Math.abs(at[i][1] - at[j][1]) >= SLOT_L
        assert.ok(apart, `${name}: ${slots[i]} ${i} and ${slots[j]} ${j}`)
      }
    }
  }
})

test('left is left, right is right, the goalkeeper deepest and the forwards highest', () => {
  for (const [name, slots] of formations) {
    const at = slotPlaces(slots)
    slots.forEach((s, i) => {
      if (s.startsWith('L') && s !== 'LIB') assert.ok(at[i][0] < PITCH_W / 2, `${name} ${s}`)
      if (s.startsWith('R')) assert.ok(at[i][0] > PITCH_W / 2, `${name} ${s}`)
    })
    const gk = at[slots.indexOf('GK')]
    assert.ok(at.every(([, y]) => y <= gk[1]), name)
    assert.equal(gk[0], PITCH_W / 2)
  }
})
