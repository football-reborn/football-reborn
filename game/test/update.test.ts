// the apps' update notice (game/src/app/update.ts): newer reads an online apps.json against the app's build and its own file,
// updateUrl builds the counted download link for that file, checkUpdate asks for apps.json only in the app and resolves null on
// any failure, and the web build sends no request.
import assert from 'node:assert/strict'
import test from 'node:test'

import { TEST_ENV } from './settings.ts'
import { APPS_URL, checkUpdate, DOWNLOAD_URL, newer, updateUrl } from '../src/app/update.ts'

const FILES = {
  android: { url: 'https://play.example.org/android/football-reborn.apk', size: 10, sha256: 'a'.repeat(64) },
  windows: { url: 'https://www.example.org/download/football-reborn-0.7.1-windows.exe', size: 10, sha256: 'b'.repeat(64) },
  deb: { url: 'https://www.example.org/download/football-reborn-0.7.1-linux.deb', size: 10, sha256: 'c'.repeat(64) },
  appimage: { url: 'https://www.example.org/download/football-reborn-0.7.1-linux.AppImage', size: 10, sha256: 'd'.repeat(64) },
}
const APPS = { version: '0.7.1', commit: 'b'.repeat(40), build: 12, files: FILES }

test('the update notice reads apps.json and links to the counted download address of its file', () => {
  assert.equal(APPS_URL, TEST_ENV.APPS_URL)
  assert.equal(DOWNLOAD_URL, TEST_ENV.APP_DOWNLOAD_URL)
  assert.equal(updateUrl(null), '')
  assert.equal(updateUrl('android', ''), '')
  for (const file of ['android', 'windows', 'deb', 'appimage'] as const) {
    assert.equal(updateUrl(file), `${TEST_ENV.APP_DOWNLOAD_URL}${file}?from=app&lang=en`)
    assert.equal(updateUrl(file, 'https://www.example.org/download/'), `https://www.example.org/download/${file}?from=app&lang=en`)
  }
})

test('newer accepts an apps.json with a greater integer build and a file for the app only', () => {
  assert.deepEqual(newer(APPS, 11, 'android'), { version: '0.7.1' })
  for (const file of ['windows', 'deb', 'appimage'] as const) assert.deepEqual(newer(APPS, 11, file), { version: '0.7.1' })
  assert.equal(newer(APPS, 11, null), null)
  assert.equal(newer({ ...APPS, files: { android: FILES.android } }, 11, 'windows'), null)
  assert.equal(newer({ ...APPS, files: { ...FILES, windows: null } }, 11, 'windows'), null)
  assert.equal(newer({ ...APPS, files: { ...FILES, windows: [] } }, 11, 'windows'), null)
  assert.equal(newer({ ...APPS, files: { ...FILES, windows: 'x' } }, 11, 'windows'), null)
  assert.equal(newer({ ...APPS, files: [] }, 11, 'android'), null)
  assert.equal(newer({ ...APPS, files: null }, 11, 'android'), null)
  assert.equal(newer({ version: '0.7.1', build: 12 }, 11, 'android'), null)
  assert.equal(newer(APPS, 12, 'android'), null)
  assert.equal(newer(APPS, 13, 'android'), null)
  assert.equal(newer(APPS, 0, 'android'), null)
  assert.equal(newer(APPS, -1, 'android'), null)
  assert.equal(newer(APPS, 1.5, 'android'), null)
  assert.equal(newer({ ...APPS, build: 12.5 }, 11, 'android'), null)
  assert.equal(newer({ ...APPS, version: '0.7' }, 11, 'android'), null)
  assert.equal(newer({ ...APPS, version: '0.7.1.2' }, 11, 'android'), null)
  assert.equal(newer({ ...APPS, version: 7 }, 11, 'android'), null)
  assert.equal(newer({ ...APPS, build: '12' }, 11, 'android'), null)
  assert.equal(newer(null, 11, 'android'), null)
  assert.equal(newer([], 11, 'android'), null)
  assert.equal(newer('0.7.1', 11, 'android'), null)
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
  const previous = g.window
  g.__GAME_APP__ = true
  g.__GAME_BUILD__ = { commit: 'abc1234', date: '2026-12-23', build: 11 }
  g.window = { frShell: { platform: 'linux', file: 'deb' } }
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
    let seen = answer(JSON.stringify(APPS))
    assert.deepEqual(await checkUpdate(), { version: '0.7.1' })
    assert.equal(seen()?.cache, 'no-store')
    assert.ok(seen()?.signal instanceof AbortSignal)

    answer(JSON.stringify({ ...APPS, version: '0.7.0', build: 11 }))
    assert.equal(await checkUpdate(), null)

    answer(JSON.stringify({ version: '0.7.1', build: 12 }))
    assert.equal(await checkUpdate(), null)

    answer(JSON.stringify({ ...APPS, files: { android: FILES.android } }))
    assert.equal(await checkUpdate(), null)

    answer('<!doctype html><title>Football Reborn</title>', 200, 'text/html')
    assert.equal(await checkUpdate(), null)

    answer('not found', 404, 'text/plain')
    assert.equal(await checkUpdate(), null)

    globalThis.fetch = (async () => { throw new TypeError('offline') }) as typeof fetch
    assert.equal(await checkUpdate(), null)

    // the URL asked for
    let url = ''
    globalThis.fetch = (async (u: string) => { url = u; return new Response(JSON.stringify(APPS)) }) as typeof fetch
    assert.deepEqual(await checkUpdate(), { version: '0.7.1' })
    assert.equal(url, APPS_URL)
  } finally {
    globalThis.fetch = original
    if (previous === undefined) delete g.window
    else g.window = previous
    delete g.__GAME_APP__
    delete g.__GAME_BUILD__
  }
})
