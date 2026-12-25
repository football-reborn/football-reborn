// the Android app's update notice (game/src/app/update.ts): newer reads an online version.json against the app's build, checkUpdate
// asks for it only in the app and resolves null on any failure, and the web build sends no request. The Update link goes through
// the website's counted download address, while version.json stays where it is.
import assert from 'node:assert/strict'
import test from 'node:test'

import { TEST_ENV } from './settings.ts'
import { checkUpdate, newer, UPDATE_URL, VERSION_URL } from '../src/app/update.ts'

test('the Update link goes through the website\'s counted download address and version.json stays', () => {
  assert.equal(UPDATE_URL, TEST_ENV.ANDROID_DOWNLOAD_URL)
  assert.equal(VERSION_URL, TEST_ENV.ANDROID_VERSION_URL)
})

test('newer accepts a valid version.json with a greater integer build only', () => {
  assert.deepEqual(newer({ version: '0.7.1', build: 12 }, 11), { version: '0.7.1' })
  assert.equal(newer({ version: '0.7.1', build: 11 }, 11), null)
  assert.equal(newer({ version: '0.7.1', build: 10 }, 11), null)
  assert.equal(newer({ version: '0.7.1', build: 12 }, 0), null)
  assert.equal(newer({ version: '0.7.1', build: 12 }, -1), null)
  assert.equal(newer({ version: '0.7.1', build: 12 }, 1.5), null)
  assert.equal(newer({ version: '0.7.1', build: 12.5 }, 11), null)
  assert.equal(newer({ version: '0.7', build: 12 }, 11), null)
  assert.equal(newer({ version: '0.7.1.2', build: 12 }, 11), null)
  assert.equal(newer({ version: 7, build: 12 }, 11), null)
  assert.equal(newer({ version: '0.7.1' }, 11), null)
  assert.equal(newer(null, 11), null)
  assert.equal(newer([], 11), null)
  assert.equal(newer('0.7.1', 11), null)
})

test('checkUpdate sends no request in the web build', async () => {
  const g = globalThis as Record<string, unknown>
  delete g.__GAME_APP__
  delete g.__GAME_BUILD__
  const original = globalThis.fetch
  let calls = 0
  globalThis.fetch = (async () => { calls++; return new Response('{}') }) as typeof fetch
  try {
    assert.equal(await checkUpdate(), null)
    assert.equal(calls, 0)
  } finally {
    globalThis.fetch = original
  }
})

test('checkUpdate resolves null on any failure in the app, and the version when one is found', async () => {
  const g = globalThis as Record<string, unknown>
  g.__GAME_APP__ = true
  g.__GAME_BUILD__ = { commit: 'abc1234', date: '2026-12-23', build: 11 }
  const original = globalThis.fetch
  try {
    const answer = (body: string, status = 200, type = 'application/json') => {
      let seen: RequestInit | undefined
      globalThis.fetch = (async (_url: string, init?: RequestInit) => {
        seen = init
        return new Response(body, { status, headers: { 'content-type': type } })
      }) as typeof fetch
      return () => seen
    }
    let seen = answer(JSON.stringify({ version: '0.7.1', commit: 'b'.repeat(40), build: 12 }))
    assert.deepEqual(await checkUpdate(), { version: '0.7.1' })
    assert.equal(seen()?.cache, 'no-store')
    assert.ok(seen()?.signal instanceof AbortSignal)

    answer(JSON.stringify({ version: '0.7.0', build: 11 }))
    assert.equal(await checkUpdate(), null)

    answer('<!doctype html><title>Football Reborn</title>', 200, 'text/html')
    assert.equal(await checkUpdate(), null)

    answer('not found', 404, 'text/plain')
    assert.equal(await checkUpdate(), null)

    globalThis.fetch = (async () => { throw new TypeError('offline') }) as typeof fetch
    assert.equal(await checkUpdate(), null)

    // the URL asked for
    let url = ''
    globalThis.fetch = (async (u: string) => { url = u; return new Response(JSON.stringify({ version: '0.7.1', build: 12 })) }) as typeof fetch
    assert.deepEqual(await checkUpdate(), { version: '0.7.1' })
    assert.equal(url, VERSION_URL)
  } finally {
    globalThis.fetch = original
    delete g.__GAME_APP__
    delete g.__GAME_BUILD__
  }
})
