// The game with no build settings: every setting is '', nothing is counted or measured, no update is asked for, no consent is
// requested, the notice stays closed and no host is on the shared domain.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import test from 'node:test'

import {
  COUNT_KEY, COUNT_URL, countOpen, counting, flush, onSharedDomain, type CountEnv,
} from '../src/app/count.ts'
import { ASKS_CONSENT, CONSENT_COOKIE_ATTRS, COOKIES_URL, FEEDBACK_URL, LICENCES_URL, PRIVACY_URL } from '../src/app/publisher.ts'
import { SETTINGS } from '../src/app/settings.ts'
import { useNotice } from '../src/stores/notice.ts'

const ALL_EMPTY = {
  sponsorsUrl: '', playUrl: '', siteUrl: '', shareImageUrl: '', privacyUrl: '', cookiesUrl: '', feedbackUrl: '',
  cookieDomain: '', countUrl: '', analyticsToken: '', appsUrl: '', appDownloadUrl: '',
}

const run = (code: string): void => {
  execFileSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' })
}

test('with no settings every setting is empty, no links are shown and no consent is asked', () => {
  assert.deepEqual(SETTINGS, ALL_EMPTY)
  assert.equal(COUNT_URL, '')
  assert.equal(PRIVACY_URL, '')
  assert.equal(COOKIES_URL, '')
  assert.equal(FEEDBACK_URL, '')
  assert.equal(LICENCES_URL, '/licences')
  assert.equal(ASKS_CONSENT, false)
  assert.equal(CONSENT_COOKIE_ATTRS, 'Path=/; Max-Age=31536000; SameSite=Lax; Secure')
  assert.equal(useNotice.getState().open, false)
  useNotice.getState().openNotice()
  assert.equal(useNotice.getState().open, false)
})

test('with no settings no host is on the shared domain', () => {
  for (const host of ['example.org', 'www.example.org', 'play.example.org', 'EXAMPLE.ORG.', '', 'localhost', 'notexample.org']) {
    assert.equal(onSharedDomain(host), false, host)
  }
})

test('with no settings nothing is counted and no request is sent', async () => {
  assert.equal(counting({ origin: 'https://play.example.org', online: true, app: false }), false)
  assert.equal(counting({ origin: 'https://localhost', online: false, app: true }), false)
  assert.equal(counting({ origin: 'app://game', online: false, app: true, file: 'deb' }), false)
  assert.equal(counting({ origin: 'https://localhost', online: true, app: false }), false)
  const envs: Partial<CountEnv>[] = [{ origin: 'https://play.example.org', online: true, app: false }, { origin: 'https://localhost', online: false, app: true }, { origin: 'app://game', online: false, app: true, file: 'deb' }]
  for (const env of envs) {
    const initial = JSON.stringify({ last: '2026-12-23', days: [{ day: '2026-12-23', open: true, new: true, week: true, month: true, careers: 1, seasons: 0 }] })
    const map = new Map<string, string>([['fr-notice', 'accepted'], [COUNT_KEY, initial]])
    const storage = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v) }, removeItem: (k: string) => { map.delete(k) } }
    let calls = 0
    const fetchFn = (async () => { calls++; throw new Error('fetch called') }) as typeof fetch
    const deps = { env, storage, fetch: fetchFn, now: new Date(2026, 11, 23, 12, 0) }
    await flush(deps)
    await countOpen(deps)
    assert.equal(calls, 0)
    assert.equal(map.get(COUNT_KEY), initial)
  }
})

test('with no settings the online build appends no beacon even after consent', () => {
  run(`
    globalThis.__GAME_ONLINE__ = true
    globalThis.localStorage = { getItem: (k) => k === 'fr-notice' ? 'accepted' : null, setItem() {}, removeItem() {} }
    let appended = 0
    globalThis.document = {
      createElement: () => ({ setAttribute() {} }),
      head: { appendChild: () => { appended++ } },
    }
    const { BEACON_TOKEN, startAnalytics } = await import(${JSON.stringify(new URL('../src/app/analytics.ts', import.meta.url).href)})
    startAnalytics()
    if (appended !== 0 || BEACON_TOKEN !== '') process.exit(1)
  `)
})

test('with no settings the app asks for no update, no consent and links /licences.html', () => {
  run(`
    globalThis.__GAME_APP__ = true
    let calls = 0
    globalThis.fetch = async () => { calls++; throw new Error('fetch called') }
    const update = await import(${JSON.stringify(new URL('../src/app/update.ts', import.meta.url).href)})
    const publisher = await import(${JSON.stringify(new URL('../src/app/publisher.ts', import.meta.url).href)})
    const found = await update.checkUpdate()
    if (found !== null || calls !== 0) process.exit(1)
    if (update.APPS_URL !== '' || update.DOWNLOAD_URL !== '' || update.updateUrl('android') !== '') process.exit(1)
    if (publisher.ASKS_CONSENT || publisher.LICENCES_URL !== '/licences.html') process.exit(1)
  `)
})
