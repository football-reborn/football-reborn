// ai/sliders.ts: WM-57's AI sliders from fit, halves away from zero, passing style at 3.
import assert from 'node:assert/strict'
import test from 'node:test'

import { aiTactics } from '../src/ai/sliders.ts'

const one = (f: number) => aiTactics({ tempo: f, width: f, pressing: f, lineHeight: f })

test('WM-57: d = clamp(round(1.5 × fit), −2, 2), halves away from zero', () => {
  const levels = [1, 0.5, 1 / 3, 0.2, 0, -0.2, -1 / 3, -0.9, -1].map((f) => one(f).tempo)
  assert.deepEqual(levels, [5, 4, 4, 3, 3, 3, 2, 2, 1])
})

test('WM-57: each slider from its own fit; passing style always 3', () => {
  assert.deepEqual(aiTactics({ tempo: 1, width: -1, pressing: 0.4, lineHeight: -0.4 }), { tempo: 5, width: 1, pressing: 4, lineHeight: 2, passingStyle: 3, mentality: 3 })
})
