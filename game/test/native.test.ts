// what the Android app's system Back button does (game/src/app/native.ts): history first, then the navigation stack, then minimize
// the app.
import assert from 'node:assert/strict'
import test from 'node:test'

import { backStep, initNative, toBase64 } from '../src/app/native.ts'

test('backStep closes history first, then a screen of the stack, and otherwise minimizes the app', () => {
  assert.equal(backStep(true, 1), 'history')
  assert.equal(backStep(true, 3), 'history')
  assert.equal(backStep(false, 2), 'screen')
  assert.equal(backStep(false, 1), 'minimize')
  assert.equal(backStep(false, 0), 'minimize')
  // the consent dialog leaves the app as from Start, never the screens under it
  assert.equal(backStep(true, 4, true), 'minimize')
  assert.equal(backStep(false, 4, true), 'minimize')
})

test('toBase64 writes every byte, past one chunk too', () => {
  for (const n of [0, 1, 2, 3, 0x8000, 100_001]) {
    const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 31) & 255)
    assert.equal(toBase64(bytes), Buffer.from(bytes).toString('base64'), `${n} bytes`)
  }
})

test('initNative listens to the system Back button', () => {
  const calls: string[] = []
  const listener = {
    addListener: (name: string) => { calls.push(name); return Promise.resolve({ remove: async () => {} }) },
  } as unknown as Parameters<typeof initNative>[0]
  initNative(listener)
  assert.deepEqual(calls, ['backButton'])
})
