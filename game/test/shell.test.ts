// the one module that knows the system (game/src/app/shell.ts): web, the desktop shell's windows and linux, and android; and the
// calls that differ: the Back button listener, sharing a career's file, keeping the screen on.
import assert from 'node:assert/strict'
import test from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'

import { appFile, keepScreenOn, shareCareerFile, startBackListener, system } from '../src/app/shell.ts'

const fakeNative = (calls: string[]) => async () => ({
  initNative: () => { calls.push('initNative') },
  shareFile: async (name: string, bytes: Uint8Array) => { calls.push(`share:${name}:${bytes.length}`) },
})

const fakePlugin = (calls: string[]) => async () => ({
  KeepAwake: {
    keepAwake: async () => { calls.push('keepAwake') },
    allowSleep: async () => { calls.push('allowSleep') },
  },
})

const OTHER: readonly ('web' | 'windows' | 'linux')[] = ['web', 'windows', 'linux']

test('system() is web outside the app build, the desktop platform in the shell, and android otherwise', () => {
  const g = globalThis as Record<string, unknown>
  const previous = g.window
  try {
    g.__GAME_APP__ = false
    g.window = { frShell: { platform: 'windows' } }
    assert.equal(system(), 'web')
    assert.equal(system({ frShell: { platform: 'linux' } }), 'web')

    g.__GAME_APP__ = true
    assert.equal(system({ frShell: { platform: 'windows' } }), 'windows')
    assert.equal(system({ frShell: { platform: 'linux' } }), 'linux')
    assert.equal(system({}), 'android')
    assert.equal(system(null), 'android')
    assert.equal(system({ frShell: { platform: 'android' } }), 'android')

    g.window = { frShell: { platform: 'linux' } }
    assert.equal(system(), 'linux')
    g.window = { frShell: { platform: 'windows' } }
    assert.equal(system(), 'windows')
    delete g.window
    assert.equal(system(), 'android')

    delete g.__GAME_APP__
    assert.equal(system(), 'web')
  } finally {
    if (previous === undefined) delete g.window
    else g.window = previous
    delete g.__GAME_APP__
  }
})


test('appFile() is null on the web, android in the Android app and the shell file on the desktop', () => {
  const g = globalThis as Record<string, unknown>
  const previous = g.window
  try {
    g.__GAME_APP__ = false
    g.window = { frShell: { platform: 'linux', file: 'deb' } }
    assert.equal(appFile(), null)

    g.__GAME_APP__ = true
    assert.equal(appFile({}), 'android')
    assert.equal(appFile({ frShell: { platform: 'android' } }), 'android')
    for (const file of ['windows', 'deb', 'appimage'] as const) {
      assert.equal(appFile({ frShell: { platform: file === 'windows' ? 'windows' : 'linux', file } }), file)
    }
    assert.equal(appFile({ frShell: { platform: 'windows' } }), null)
    assert.equal(appFile({ frShell: { platform: 'linux', file: 'android' } }), null)
    assert.equal(appFile({ frShell: { platform: 'linux', file: 'rpm' } }), null)

    g.window = { frShell: { platform: 'linux', file: 'appimage' } }
    assert.equal(appFile(), 'appimage')
    g.window = { frShell: { platform: 'windows', file: 'windows' } }
    assert.equal(appFile(), 'windows')
    delete g.window
    assert.equal(appFile(), 'android')

    delete g.__GAME_APP__
    assert.equal(appFile(), null)
  } finally {
    if (previous === undefined) delete g.window
    else g.window = previous
    delete g.__GAME_APP__
  }
})

test('the Back button listener starts only on android', async () => {
  for (const sys of OTHER) {
    const calls: string[] = []
    await startBackListener(fakeNative(calls), sys)
    assert.deepEqual(calls, [], sys)
  }
  const calls: string[] = []
  await startBackListener(fakeNative(calls), 'android')
  assert.deepEqual(calls, ['initNative'])
})

test('a career file goes through the share sheet only on android', async () => {
  const bytes = Uint8Array.of(1, 2, 3)
  for (const sys of OTHER) {
    const calls: string[] = []
    assert.equal(await shareCareerFile('a.frsave', bytes, fakeNative(calls), sys), false, sys)
    assert.deepEqual(calls, [], sys)
  }
  const calls: string[] = []
  assert.equal(await shareCareerFile('a.frsave', bytes, fakeNative(calls), 'android'), true)
  assert.deepEqual(calls, ['share:a.frsave:3'])
})

test('the screen stays on with the native plugin only on android', async () => {
  for (const sys of OTHER) {
    const calls: string[] = []
    assert.equal(keepScreenOn(fakePlugin(calls), sys), null, sys)
    await wait(10)
    assert.deepEqual(calls, [], sys)
  }
  const calls: string[] = []
  const awake = keepScreenOn(fakePlugin(calls), 'android')
  assert.ok(awake)
  await wait(20)
  assert.deepEqual(calls, ['keepAwake'])
  awake.stop()
  awake.stop()
  await wait(20)
  assert.deepEqual(calls, ['keepAwake', 'allowSleep'])
})

test('the calls read the system from __GAME_APP__ and window.frShell when none is given', async () => {
  const g = globalThis as Record<string, unknown>
  const previous = g.window
  try {
    g.__GAME_APP__ = true
    g.window = { frShell: { platform: 'linux' } }
    const calls: string[] = []
    await startBackListener(fakeNative(calls))
    assert.equal(await shareCareerFile('a.frsave', Uint8Array.of(1), fakeNative(calls)), false)
    assert.equal(keepScreenOn(fakePlugin(calls)), null)
    assert.deepEqual(calls, [])

    g.window = {}
    await startBackListener(fakeNative(calls))
    assert.deepEqual(calls, ['initNative'])
  } finally {
    if (previous === undefined) delete g.window
    else g.window = previous
    delete g.__GAME_APP__
  }
})
