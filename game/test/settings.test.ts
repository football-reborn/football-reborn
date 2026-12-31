// The publisher's build settings (game/build-tools/settings.ts): every variable empty by default, each kind of bad value refused by
// name, and the page's og:url and og:image filled or dropped.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'

import { pageSettings, readSettings } from '../build-tools/settings.ts'
import { TEST_ENV } from './settings.ts'

const ALL_EMPTY = {
  sponsorsUrl: '', playUrl: '', siteUrl: '', shareImageUrl: '', privacyUrl: '', cookiesUrl: '', feedbackUrl: '',
  cookieDomain: '', countUrl: '', analyticsToken: '', appsUrl: '', appDownloadUrl: '',
}

const refuses = (variable: string, value: string): void => {
  assert.throws(() => readSettings({ [variable]: value }), (e: unknown) => e instanceof Error && e.message.includes(variable) && e.message.includes(value),
    `${variable}=${value}`)
}

test('every setting is empty when its variable is unset', () => {
  assert.deepEqual(readSettings({}), ALL_EMPTY)
  const blank = Object.fromEntries(Object.keys(TEST_ENV).map((k) => [k, '   ']))
  assert.deepEqual(readSettings(blank), ALL_EMPTY)
})

test('every setting is trimmed and each valid kind is accepted', () => {
  const settings = readSettings({
    SPONSORS_URL: ` ${TEST_ENV.SPONSORS_URL} `,
    PLAY_URL: TEST_ENV.PLAY_URL,
    SITE_URL: TEST_ENV.SITE_URL,
    SHARE_IMAGE_URL: TEST_ENV.SHARE_IMAGE_URL,
    PRIVACY_URL: TEST_ENV.PRIVACY_URL,
    COOKIES_URL: TEST_ENV.COOKIES_URL,
    FEEDBACK_URL: TEST_ENV.FEEDBACK_URL,
    COOKIE_DOMAIN: TEST_ENV.COOKIE_DOMAIN,
    COUNT_URL: TEST_ENV.COUNT_URL,
    ANALYTICS_TOKEN: TEST_ENV.ANALYTICS_TOKEN,
    APPS_URL: TEST_ENV.APPS_URL,
    APP_DOWNLOAD_URL: TEST_ENV.APP_DOWNLOAD_URL,
  })
  assert.deepEqual(settings, {
    sponsorsUrl: TEST_ENV.SPONSORS_URL, playUrl: TEST_ENV.PLAY_URL, siteUrl: TEST_ENV.SITE_URL,
    shareImageUrl: TEST_ENV.SHARE_IMAGE_URL, privacyUrl: TEST_ENV.PRIVACY_URL, cookiesUrl: TEST_ENV.COOKIES_URL, feedbackUrl: TEST_ENV.FEEDBACK_URL,
    cookieDomain: TEST_ENV.COOKIE_DOMAIN, countUrl: TEST_ENV.COUNT_URL, analyticsToken: TEST_ENV.ANALYTICS_TOKEN,
    appsUrl: TEST_ENV.APPS_URL, appDownloadUrl: TEST_ENV.APP_DOWNLOAD_URL,
  })
})

test('a bad https address is refused naming its variable', () => {
  for (const variable of ['SPONSORS_URL', 'SHARE_IMAGE_URL', 'PRIVACY_URL', 'COOKIES_URL', 'FEEDBACK_URL', 'COUNT_URL', 'APPS_URL']) {
    for (const bad of ['http://www.example.org/x', 'not-an-address', 'https://']) refuses(variable, bad)
  }
})

test('APP_DOWNLOAD_URL must be an https address ending with /', () => {
  for (const bad of ['http://www.example.org/download/', 'not-an-address', 'https://', 'https://www.example.org/download', 'https://www.example.org/download/?a=1']) {
    refuses('APP_DOWNLOAD_URL', bad)
  }
  assert.equal(readSettings({ APP_DOWNLOAD_URL: 'https://www.example.org/download/' }).appDownloadUrl, 'https://www.example.org/download/')
})

test('PLAY_URL and SITE_URL must be an https root address ending with /', () => {
  for (const variable of ['PLAY_URL', 'SITE_URL']) {
    for (const bad of ['http://play.example.org/', 'https://play.example.org', 'https://play.example.org/path/', 'https://play.example.org/?a=1', 'https://play.example.org/#x']) {
      refuses(variable, bad)
    }
    assert.equal(readSettings({ [variable]: 'https://play.example.org/' })[variable === 'PLAY_URL' ? 'playUrl' : 'siteUrl'], 'https://play.example.org/')
  }
})

test('COOKIE_DOMAIN must be a lower-case bare host name', () => {
  for (const bad of ['https://example.org', 'Example.org', 'example.org/', 'example.org:443', '-example.org', 'example', 'example..org', 'example.org.']) {
    refuses('COOKIE_DOMAIN', bad)
  }
  assert.equal(readSettings({ COOKIE_DOMAIN: 'example.org' }).cookieDomain, 'example.org')
})

test('ANALYTICS_TOKEN must hold letters, digits, - and _ only', () => {
  for (const bad of ['bad token', 'a.b', 'a/b', 'a+b', 'a=b']) refuses('ANALYTICS_TOKEN', bad)
  assert.equal(readSettings({ ANALYTICS_TOKEN: 'test-Token_1' }).analyticsToken, 'test-Token_1')
})

test('pageSettings fills both addresses when set and keeps the page otherwise as it is', () => {
  const raw = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  const full = pageSettings(raw, readSettings(TEST_ENV))
  assert.ok(full.includes(`<meta property="og:url" content="${TEST_ENV.PLAY_URL}" />`))
  assert.ok(full.includes(`<meta property="og:image" content="${TEST_ENV.SHARE_IMAGE_URL}" />`))
  assert.ok(full.includes('<meta property="og:image:type" content="image/jpeg" />'))
  assert.ok(full.includes('<meta property="og:image:width" content="1200" />'))
  assert.ok(full.includes('<meta property="og:image:height" content="630" />'))
  assert.ok(full.includes('<meta property="og:image:alt"'))
  assert.ok(full.includes('<meta name="twitter:card" content="summary_large_image" />'))
  assert.ok(!full.includes('%PLAY_URL%') && !full.includes('%SHARE_IMAGE_URL%'))
  assert.equal(full.split('\n').length, raw.split('\n').length)
})

test('pageSettings drops og:url, every og:image line and twitter:card when unset', () => {
  const raw = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  const empty = pageSettings(raw, readSettings({}))
  assert.ok(!empty.includes('og:url'))
  assert.ok(!empty.includes('og:image'))
  assert.ok(!empty.includes('twitter:card'))
  assert.ok(!empty.includes('%PLAY_URL%') && !empty.includes('%SHARE_IMAGE_URL%'))
  assert.ok(empty.includes('<meta property="og:title" content="Play Football Reborn" />'))
  assert.ok(empty.includes('<meta property="og:description"'))
  assert.ok(empty.includes('<meta name="description"'))
  const noImage = pageSettings(raw, { ...readSettings({}), playUrl: TEST_ENV.PLAY_URL! })
  assert.ok(noImage.includes(`<meta property="og:url" content="${TEST_ENV.PLAY_URL}" />`))
  assert.ok(!noImage.includes('og:image') && !noImage.includes('twitter:card'))
  const noUrl = pageSettings(raw, { ...readSettings({}), shareImageUrl: TEST_ENV.SHARE_IMAGE_URL! })
  assert.ok(!noUrl.includes('og:url'))
  assert.ok(noUrl.includes(`<meta property="og:image" content="${TEST_ENV.SHARE_IMAGE_URL}" />`))
  assert.ok(noUrl.includes('<meta name="twitter:card" content="summary_large_image" />'))
})
