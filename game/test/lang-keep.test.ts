// the language chosen is kept in the cookie shared with the website, and its copy in localStorage.
import assert from 'node:assert/strict'
import test from 'node:test'

import { TEST_ENV } from './settings.ts'
import { keepLang, keptLang } from '../src/stores/lang.ts'

const ATTRS = `Domain=${TEST_ENV.COOKIE_DOMAIN}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`

function device(cookie: string | null, stored: string | null) {
  const jar = new Map<string, string>(cookie === null ? [] : [['fr-lang', cookie]])
  const store = new Map<string, string>(stored === null ? [] : [['fr-lang', stored]])
  const attrs: string[] = []
  return {
    jar, store, attrs,
    storage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) } },
    cookie: { get: (k: string) => jar.get(k) ?? null, set: (k: string, v: string, a: string) => { jar.set(k, v); attrs.push(a) } },
  }
}

test('the shared cookie wins over localStorage, which takes its value, and its year starts again', () => {
  const d = device('it', 'en')
  assert.equal(keptLang(d), 'it')
  assert.equal(d.store.get('fr-lang'), 'it')
  assert.deepEqual(d.attrs, [ATTRS])
})

test('a choice kept before the cookie goes into it, and an unknown cookie value is no choice', () => {
  const old = device(null, 'it')
  assert.equal(keptLang(old), 'it')
  assert.equal(old.jar.get('fr-lang'), 'it')
  assert.equal(keptLang(device('xx', 'it')), 'it')
})

test('with no choice nothing is written', () => {
  const d = device(null, null)
  assert.equal(keptLang(d), null)
  assert.equal(d.jar.size + d.store.size, 0)
})

test('a choice goes into both; without the cookie, as in the app, or with cookies refused, localStorage alone keeps it', () => {
  const d = device('en', 'en')
  keepLang('it', d)
  assert.equal(d.jar.get('fr-lang'), 'it')
  assert.equal(d.store.get('fr-lang'), 'it')
  const app = device(null, null)
  keepLang('it', { storage: app.storage, cookie: undefined })
  assert.equal(keptLang({ storage: app.storage, cookie: undefined }), 'it')
  const refuse = (): never => { throw new Error('refused') }
  const shut = device(null, null)
  keepLang('it', { storage: shut.storage, cookie: { get: refuse, set: refuse } })
  assert.equal(keptLang({ storage: shut.storage, cookie: { get: refuse, set: refuse } }), 'it')
})
