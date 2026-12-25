import assert from 'node:assert/strict'
import { test } from 'node:test'

import { solveAssignment, stream } from '../src/index.ts'

// Best total over every injective row → column map, by recursion.
function brute(value: Float64Array, rows: number, cols: number, r = 0, used = 0): number {
  if (r === rows) return 0
  let best = -Infinity
  for (let c = 0; c < cols; c++) if (!(used & (1 << c))) best = Math.max(best, value[r * cols + c] + brute(value, rows, cols, r + 1, used | (1 << c)))
  return best
}

test('solveAssignment finds the maximum total on random matrices with more columns than rows', () => {
  for (let k = 0; k < 200; k++) {
    const rng = stream('hungarian', k)
    const rows = rng.int(1, 5), cols = rng.int(rows, 7)
    const value = Float64Array.from({ length: rows * cols }, () => rng.int(0, 40) + rng.next())
    const assigned = solveAssignment(value, rows, cols)
    assert.equal(assigned.length, rows)
    assert.equal(new Set(assigned).size, rows)
    const total = Array.from(assigned).reduce((s, c, r) => s + value[r * cols + c], 0)
    assert.ok(Math.abs(total - brute(value, rows, cols)) < 1e-9, `matrix ${k}`)
  }
})

test('solveAssignment is deterministic on ties', () => {
  const value = new Float64Array(3 * 5).fill(1)
  assert.deepEqual(solveAssignment(value, 3, 5), solveAssignment(value, 3, 5))
})
