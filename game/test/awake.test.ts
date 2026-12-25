// in the Android app the match keeps the screen on. The plugin here is made by Capacitor's own registerPlugin, so it answers every
// name as the real one does, `then` included.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { registerPlugin } from '@capacitor/core'

import { nativeAwake } from '../src/app/awake.ts'

interface KeepAwakePlugin { keepAwake(): Promise<void>; allowSleep(): Promise<void> }

const pluginOf = (name: string) => {
  const calls: string[] = []
  const KeepAwake = registerPlugin<KeepAwakePlugin>(name, {
    web: { keepAwake: async () => { calls.push('keepAwake') }, allowSleep: async () => { calls.push('allowSleep') } },
  })
  return { calls, load: async () => ({ KeepAwake }) }
}

test('the app asks the phone to keep the screen on when the match opens and lets it sleep when it closes', async () => {
  const { calls, load } = pluginOf('KeepAwakeMatch')
  const awake = nativeAwake(load)
  await wait(20)
  assert.deepEqual(calls, ['keepAwake'])
  awake.stop()
  awake.stop()
  await wait(20)
  assert.deepEqual(calls, ['keepAwake', 'allowSleep'])
})

test('a match closed before the plugin has loaded asks for nothing', async () => {
  const { calls, load } = pluginOf('KeepAwakeEarly')
  nativeAwake(load).stop()
  await wait(20)
  assert.deepEqual(calls, [])
})
