// The scroll rule's bookkeeping: the navigation stack keeps the scroll each screen was left at; Back hands the shell the place to
// return to, a push or a reset a screen to open at its top; the card keeps the spot of the screen under it.
import assert from 'node:assert/strict'
import test from 'node:test'

import { useCard, useNav } from '../src/app/screens.ts'

const at = (y: number) => { (globalThis as { window?: unknown }).window = { scrollY: y } }

test('a push keeps the place the screen was left at, and Back returns to it, screen by screen', () => {
  useNav.getState().reset({ name: 'home' })
  assert.deepEqual(useNav.getState().move.back, false)
  at(300)
  useNav.getState().push({ name: 'almanac' })
  assert.deepEqual(useNav.getState().ys, [300, 0])
  assert.equal(useNav.getState().move.back, false)
  at(620)
  useNav.getState().push({ name: 'almanac-legend', dnaId: 4 })
  assert.deepEqual(useNav.getState().ys, [300, 620, 0])
  const n = useNav.getState().move.n
  useNav.getState().back()
  assert.deepEqual(useNav.getState().move, { n: n + 1, back: true, y: 620 })
  useNav.getState().back()
  assert.deepEqual(useNav.getState().move, { n: n + 2, back: true, y: 300 })
  // Back on the last screen moves nothing
  useNav.getState().back()
  assert.equal(useNav.getState().move.n, n + 2)
})

test('a reset (a tab) opens at the top and forgets the places below it', () => {
  at(500)
  useNav.getState().push({ name: 'transfers' })
  useNav.getState().reset({ name: 'market' })
  assert.deepEqual(useNav.getState().ys, [0])
  assert.equal(useNav.getState().move.back, false)
})

test('the card keeps the spot of the screen under it and the move it opened on', () => {
  at(840)
  useCard.getState().open(12)
  assert.deepEqual(useCard.getState().under, { y: 840, n: useNav.getState().move.n })
  useCard.getState().close()
  assert.equal(useCard.getState().cloneId, null)
})
