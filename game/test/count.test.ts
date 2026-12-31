// the game's device count (game/src/app/count.ts): the pure day rules, the stored state under fr-count, what is sent and what
// waits, the switch and the listeners. Nothing is counted or sent until analytics is accepted, stored under fr-notice; Accept
// counts today's open, Decline empties and stops, a stored off reads as declined, and storage refusing keeps no choice. No DB, no
// network: fake storage, fetch and DOM.
import assert from 'node:assert/strict'
import test from 'node:test'

import { TEST_ENV } from './settings.ts'
import {
  COUNT_KEY, COUNT_URL, accept, consent, countApp, countCareer, countOpen, counted, counting, countSeason, decline, flush, localDay, onSharedDomain, opened,
  reconcileConsent, report, setConsent, startConsent, startCounting,
  type ConsentCookie, type CountDeps, type CountEnv, type CountState, type DayCount,
} from '../src/app/count.ts'
import { CONSENT_COOKIE, CONSENT_COOKIE_ATTRS, GAME_VERSION, NOTICE_KEY } from '../src/app/publisher.ts'

const PLAY_ORIGIN = new URL(TEST_ENV.PLAY_URL!).origin
const WEB: Partial<CountEnv> = { origin: PLAY_ORIGIN, online: true, app: false }
const APP: Partial<CountEnv> = { origin: 'https://localhost', online: false, app: true, file: 'android' }
const DESKTOP_WINDOWS: Partial<CountEnv> = { origin: 'app://game', online: false, app: true, file: 'windows' }
const DESKTOP_DEB: Partial<CountEnv> = { origin: 'app://game', online: false, app: true, file: 'deb' }
const DESKTOP_APPIMAGE: Partial<CountEnv> = { origin: 'app://game', online: false, app: true, file: 'appimage' }
const LOCAL: Partial<CountEnv> = { origin: 'http://127.0.0.1:2111', online: false, app: false }
const TODAY = '2026-12-23'

type Call = { url: string; init?: RequestInit }

const day = (d: string, patch: Partial<DayCount> = {}): DayCount => ({
  day: d, open: false, new: false, week: false, month: false, careers: 0, seasons: 0, ...patch,
})

function memory(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial))
  const storage: CountDeps['storage'] = {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => { map.set(k, String(v)) },
    removeItem: (k) => { map.delete(k) },
  }
  return {
    storage,
    get: (k: string) => map.get(k) ?? null,
    state: (): CountState | null => { const raw = map.get(COUNT_KEY); return raw == null ? null : JSON.parse(raw) as CountState },
  }
}

function fakeFetch(calls: Call[], answer: (init?: RequestInit) => Response | Promise<Response> = () => new Response(null, { status: 204 })): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init })
    return answer(init)
  }) as typeof fetch
}

function depsOf(storage: CountDeps['storage'], fetchFn: typeof fetch, extra: Partial<CountDeps> = {}): CountDeps {
  return { env: WEB, storage, fetch: fetchFn, now: new Date(2026, 11, 23, 12, 0), ...extra }
}

test('opened marks a new device new, week and month, and a device that closed the notice is not new', () => {
  assert.deepEqual(opened({ days: [] }, TODAY, false), {
    first: TODAY,
    last: TODAY,
    days: [day(TODAY, { open: true, new: true, week: true, month: true })],
  })
  const known = opened({ days: [] }, TODAY, true)
  assert.deepEqual(known.days, [day(TODAY, { open: true, new: false, week: true, month: true })])
  assert.equal(known.last, TODAY)
  assert.equal(known.first, undefined)
})

test('opened leaves the state unchanged for today, a clock moved back and off', () => {
  const today: CountState = { last: TODAY, days: [day(TODAY, { open: true, new: true, week: true, month: true })] }
  assert.strictEqual(opened(today, TODAY, false), today)
  const future: CountState = { last: '2026-12-24', days: [] }
  assert.strictEqual(opened(future, TODAY, false), future)
  const off: CountState = { off: true, days: [] }
  assert.strictEqual(opened(off, TODAY, false), off)
  assert.strictEqual(counted(off, TODAY, 'careers'), off)
})

test('opened counts a new Monday week and a new calendar month', () => {
  const nextWeek = opened({ last: '2026-12-20', days: [day('2026-12-20', { open: true, new: true, week: true, month: true })] }, '2026-12-21', false)
  assert.deepEqual(nextWeek.days.at(-1), day('2026-12-21', { open: true, new: false, week: true, month: false }))
  assert.equal(nextWeek.last, '2026-12-21')

  const sameWeek = opened({ last: '2026-12-21', days: [day('2026-12-21', { open: true, new: true, week: true, month: true })] }, '2026-12-22', false)
  assert.deepEqual(sameWeek.days.at(-1), day('2026-12-22', { open: true, new: false, week: false, month: false }))

  const nextMonth = opened({ last: '2026-01-31', days: [] }, '2026-02-01', false)
  assert.equal(nextMonth.days.at(-1)!.week, false, 'Sunday is in the same Monday week as Saturday')
  assert.equal(nextMonth.days.at(-1)!.month, true)
  const nextMonthAndWeek = opened({ last: '2026-01-30', days: [] }, '2026-02-02', false)
  assert.equal(nextMonthAndWeek.days.at(-1)!.week, true)
  assert.equal(nextMonthAndWeek.days.at(-1)!.month, true)
})

test('opened completes an entry counted earlier the same day and keeps its counts', () => {
  const countedToday = counted({ days: [] }, TODAY, 'careers')
  const done = opened(countedToday, TODAY, false)
  assert.deepEqual(done.days, [day(TODAY, { open: true, new: true, week: true, month: true, careers: 1 })])
  assert.equal(done.last, TODAY)
})

test('counted adds a career or season to today, caps them and keeps 31 days', () => {
  assert.deepEqual(counted({ days: [] }, TODAY, 'careers').days, [day(TODAY, { careers: 1 })])
  assert.deepEqual(counted({ days: [] }, TODAY, 'seasons').days, [day(TODAY, { seasons: 1, played: [1] })])
  const existing: CountState = { last: TODAY, days: [day(TODAY, { open: true, new: true, week: true, month: true, careers: 2 })] }
  assert.deepEqual(counted(existing, TODAY, 'careers').days, [day(TODAY, { open: true, new: true, week: true, month: true, careers: 3 })])
  assert.deepEqual(counted(existing, TODAY, 'seasons').days, [day(TODAY, { open: true, new: true, week: true, month: true, careers: 2, seasons: 1, played: [1] })])

  let careers = { days: [] as DayCount[] }
  for (let i = 0; i < 60; i++) careers = counted(careers, TODAY, 'careers')
  assert.equal(careers.days[0]!.careers, 50)
  let seasons = { days: [] as DayCount[] }
  for (let i = 0; i < 210; i++) seasons = counted(seasons, TODAY, 'seasons')
  assert.equal(seasons.days[0]!.seasons, 200)

  const days: DayCount[] = []
  for (let i = 39; i >= 0; i--) days.push(day(new Date(Date.UTC(2026, 11, 31 - i)).toISOString().slice(0, 10)))
  const trimmed = counted({ days }, '2026-12-31', 'careers')
  assert.equal(trimmed.days.length, 31)
  assert.equal(trimmed.days[0]!.day, '2026-12-01')
  assert.equal(trimmed.days.at(-1)!.day, '2026-12-31')
})

test('report carries the app, version, use and days, or is null when off or empty', () => {
  assert.equal(report({ days: [] }, 'web', '0.7.0'), null)
  assert.equal(report({ off: true, days: [day(TODAY, { open: true })] }, 'web', '0.7.0'), null)
  assert.deepEqual(report({ days: [day(TODAY, { open: true })] }, 'android', '0.7.0'), {
    app: 'android', version: '0.7.0', use: { lang: 'en', device: 'computer', bank: 'none' }, days: [day(TODAY, { open: true })],
  })
  for (const app of ['windows', 'linux'] as const) {
    assert.deepEqual(report({ days: [day(TODAY, { open: true })] }, app, '0.7.0'), {
      app, version: '0.7.0', use: { lang: 'en', device: 'computer', bank: 'none' }, days: [day(TODAY, { open: true })],
    })
  }
  assert.deepEqual(report({ bank: 'legends', days: [day(TODAY, { open: true })] }, 'web', '0.7.0', { lang: 'it', device: 'phone' }), {
    app: 'web', version: '0.7.0', use: { lang: 'it', device: 'phone', bank: 'legends' }, days: [day(TODAY, { open: true })],
  })
})

test('counting is true only for the online web build on its origin or the app build on https://localhost or app://game', () => {
  assert.equal(COUNT_URL, TEST_ENV.COUNT_URL)
  assert.equal(counting({ origin: PLAY_ORIGIN, online: true, app: false }), true)
  assert.equal(counting({ origin: 'https://localhost', online: false, app: true, file: 'android' }), true)
  assert.equal(counting(DESKTOP_WINDOWS), true)
  assert.equal(counting(DESKTOP_DEB), true)
  assert.equal(counting(DESKTOP_APPIMAGE), true)
  assert.equal(counting({ origin: PLAY_ORIGIN, online: false, app: false }), false)
  assert.equal(counting({ origin: PLAY_ORIGIN, online: false, app: true, file: 'android' }), false)
  assert.equal(counting({ origin: 'https://localhost', online: true, app: false }), false)
  assert.equal(counting({ origin: 'http://localhost', online: false, app: true, file: 'android' }), false)
  assert.equal(counting({ origin: 'http://127.0.0.1:2111', online: true, app: false }), false)
  assert.equal(counting({ origin: 'https://preview.example.org', online: true, app: false }), false)
})

test('countApp reports web, android, windows or linux by the build and its file', () => {
  assert.equal(countApp({ online: true, app: false, origin: PLAY_ORIGIN, file: null }), 'web')
  assert.equal(countApp({ online: false, app: true, origin: 'https://localhost', file: 'android' }), 'android')
  assert.equal(countApp(DESKTOP_WINDOWS), 'windows')
  assert.equal(countApp(DESKTOP_DEB), 'linux')
  assert.equal(countApp(DESKTOP_APPIMAGE), 'linux')
  assert.equal(countApp({ online: false, app: true, origin: 'app://game', file: null }), 'linux')
})

test('consent reads accepted or declined from fr-notice, and a stored off true reads as declined', () => {
  assert.equal(consent({ storage: memory().storage }), null)
  assert.equal(consent({ storage: memory({ [NOTICE_KEY]: 'ok' }).storage }), null)
  assert.equal(consent({ storage: memory({ [NOTICE_KEY]: 'accepted' }).storage }), 'accepted')
  assert.equal(consent({ storage: memory({ [NOTICE_KEY]: 'declined' }).storage }), 'declined')
  assert.equal(consent({ storage: memory({ [COUNT_KEY]: '{"off":true,"days":[]}' }).storage }), 'declined')
  assert.equal(consent({ storage: memory({ [NOTICE_KEY]: 'ok', [COUNT_KEY]: '{"off":true,"days":[]}' }).storage }), 'declined')
  assert.equal(consent({ storage: memory({ [NOTICE_KEY]: 'accepted', [COUNT_KEY]: '{"off":true,"days":[]}' }).storage }), 'accepted')
})

test('a malformed stored value is read as empty', async () => {
  const malformed = ['not json', 'null', '[]', '{}', '{"off":false,"days":[]}', '{"days":[{"day":"2026-12-23"}]}', '{"last":"2026-02-30","days":[]}']
  for (const raw of malformed) {
    const m = memory({ [COUNT_KEY]: raw })
    assert.equal(consent({ storage: m.storage }), null, raw)
    const calls: Call[] = []
    await flush({ env: WEB, storage: m.storage, fetch: fakeFetch(calls) })
    assert.equal(calls.length, 0, raw)
  }
  assert.equal(consent({ storage: memory({ [COUNT_KEY]: '{"off":true,"days":[]}' }).storage }), 'declined')
})

test('nothing is stored or sent before a choice', async () => {
  const m = memory()
  const calls: Call[] = []
  const now = new Date(2026, 11, 23, 12, 0)
  const listeners = new Map<string, () => void>()
  const doc = { visibilityState: 'visible', addEventListener: (type: string, fn: () => void) => { listeners.set(`doc:${type}`, fn) } }
  const win = { addEventListener: (type: string, fn: () => void) => { listeners.set(`win:${type}`, fn) } }
  const deps = depsOf(m.storage, fakeFetch(calls), { now, document: doc, window: win })
  startCounting(deps)
  await countOpen(deps)
  await countCareer(deps)
  await countSeason(deps)
  await flush(deps)
  listeners.get('doc:visibilitychange')!()
  listeners.get('win:online')!()
  assert.equal(calls.length, 0)
  assert.equal(m.get(COUNT_KEY), null)
  assert.equal(m.get(NOTICE_KEY), null)
  assert.equal(consent(deps), null)
})

test('countOpen stores today and flushes with the exact request, then removes what was sent', async () => {
  const m = memory({ [NOTICE_KEY]: 'accepted' })
  const calls: Call[] = []
  const now = new Date(2026, 11, 23, 12, 0)
  const today = localDay(now)
  await countOpen(depsOf(m.storage, fakeFetch(calls), { now }))
  assert.equal(calls.length, 1)
  const { url, init } = calls[0]!
  assert.equal(url, COUNT_URL)
  assert.equal(init!.method, 'POST')
  assert.deepEqual(init!.headers, { 'content-type': 'text/plain' })
  assert.equal(init!.credentials, 'omit')
  assert.equal(init!.referrerPolicy, 'no-referrer')
  assert.equal(init!.cache, 'no-store')
  assert.equal(init!.keepalive, true)
  assert.ok(init!.signal instanceof AbortSignal)
  assert.deepEqual(JSON.parse(init!.body as string), {
    app: 'web', version: GAME_VERSION, use: { lang: 'en', device: 'computer', bank: 'none' },
    days: [day(today, { open: true, new: true, week: true, month: true })],
  })
  assert.deepEqual(m.state(), { first: today, last: today, days: [] })
})

test('Accept counts and sends today, a new device as new', async () => {
  const m = memory()
  const calls: Call[] = []
  const now = new Date(2026, 11, 23, 12, 0)
  const today = localDay(now)
  await accept(depsOf(m.storage, fakeFetch(calls), { now }))
  assert.equal(m.get(NOTICE_KEY), 'accepted')
  assert.equal(calls.length, 1)
  assert.deepEqual(JSON.parse(calls[0]!.init!.body as string).days, [day(today, { open: true, new: true, week: true, month: true })])
  assert.deepEqual(m.state(), { first: today, last: today, days: [] })
})

test('Accept on a device that had the old OK is known, not new', async () => {
  const m = memory({ [NOTICE_KEY]: 'ok' })
  const calls: Call[] = []
  const now = new Date(2026, 11, 23, 12, 0)
  await accept(depsOf(m.storage, fakeFetch(calls, () => new Response(null, { status: 500 })), { now }))
  assert.equal(m.get(NOTICE_KEY), 'accepted')
  assert.equal(JSON.parse(calls[0]!.init!.body as string).days[0].new, false)
  assert.deepEqual(m.state()?.days, [day(localDay(now), { open: true, new: false, week: true, month: true })])
})

test('Decline stores the choice, empties the state and stops counting and sending', async () => {
  const initial: CountState = { last: TODAY, days: [day(TODAY, { open: true, new: true, week: true, month: true })] }
  const m = memory({ [NOTICE_KEY]: 'accepted', [COUNT_KEY]: JSON.stringify(initial) })
  const calls: Call[] = []
  const deps = depsOf(m.storage, fakeFetch(calls))
  decline(deps)
  assert.equal(m.get(NOTICE_KEY), 'declined')
  assert.deepEqual(m.state(), { off: true, days: [] })
  assert.equal(consent(deps), 'declined')
  await countOpen(deps)
  await countCareer(deps)
  await countSeason(deps)
  await flush(deps)
  assert.equal(calls.length, 0)
})

test('Accept after a decline removes off, counts today as known and sends', async () => {
  const m = memory({ [NOTICE_KEY]: 'declined', [COUNT_KEY]: '{"off":true,"days":[]}' })
  const calls: Call[] = []
  const now = new Date(2026, 11, 23, 12, 0)
  const today = localDay(now)
  await accept(depsOf(m.storage, fakeFetch(calls), { now }))
  assert.equal(m.get(NOTICE_KEY), 'accepted')
  assert.equal(calls.length, 1)
  assert.deepEqual(JSON.parse(calls[0]!.init!.body as string).days, [day(today, { open: true, new: false, week: true, month: true })])
  assert.deepEqual(m.state(), { last: today, days: [] })
})

test('an old stored off true reads as declined and never counts or sends', async () => {
  const m = memory({ [COUNT_KEY]: '{"off":true,"days":[]}' })
  const calls: Call[] = []
  const deps = depsOf(m.storage, fakeFetch(calls))
  assert.equal(consent(deps), 'declined')
  await countOpen(deps)
  await countCareer(deps)
  await countSeason(deps)
  await flush(deps)
  assert.equal(calls.length, 0)
  assert.deepEqual(m.state(), { off: true, days: [] })
})

test('storage refusing gives no choice and counts nothing, and Accept or Decline close with nothing stored', async () => {
  const m = memory()
  m.storage.setItem = () => { throw new Error('quota') }
  const calls: Call[] = []
  const deps = depsOf(m.storage, fakeFetch(calls))
  assert.equal(consent(deps), null)
  await accept(deps)
  decline(deps)
  await countOpen(deps)
  await flush(deps)
  assert.equal(calls.length, 0)
  assert.equal(m.get(NOTICE_KEY), null)
  assert.equal(m.get(COUNT_KEY), null)
  assert.equal(consent(deps), null)
  const none = { getItem: () => { throw new Error('no storage') }, setItem: () => { throw new Error('no storage') }, removeItem: () => {} }
  assert.equal(consent({ storage: none }), null)
  await accept({ env: WEB, storage: none, fetch: fakeFetch(calls) })
  decline({ env: WEB, storage: none, fetch: fakeFetch(calls) })
  assert.equal(calls.length, 0)
})

test('countCareer and countSeason add one to today and send it', async () => {
  const m = memory({ [NOTICE_KEY]: 'accepted' })
  const calls: Call[] = []
  const now = new Date(2026, 11, 23, 12, 0)
  const today = localDay(now)
  const deps = depsOf(m.storage, fakeFetch(calls, () => new Response(null, { status: 500 })), { now })
  await countCareer(deps)
  assert.deepEqual(m.state()?.days, [day(today, { careers: 1 })])
  assert.equal(JSON.parse(calls[0]!.init!.body as string).days[0].careers, 1)
  await countSeason(deps)
  assert.deepEqual(m.state()?.days, [day(today, { careers: 1, seasons: 1, played: [1] })])
  assert.equal(JSON.parse(calls[1]!.init!.body as string).days[0].seasons, 1)
})

test('a local build counts nothing, and Accept stores only the choice', async () => {
  const m = memory()
  const calls: Call[] = []
  const deps = depsOf(m.storage, fakeFetch(calls), { env: LOCAL })
  await countOpen(deps)
  await countCareer(deps)
  await countSeason(deps)
  await flush(deps)
  assert.equal(calls.length, 0)
  assert.equal(m.get(COUNT_KEY), null)
  await accept(deps)
  assert.equal(m.get(NOTICE_KEY), 'accepted')
  assert.equal(m.get(COUNT_KEY), null)
  assert.equal(calls.length, 0)
})

test('flush removes what was sent on 2xx or 4xx, keeps it on 5xx, 429 and network failure', async () => {
  const initial: CountState = { last: TODAY, days: [day(TODAY, { open: true, new: true, week: true, month: true, careers: 2, seasons: 1 })] }
  for (const status of [200, 404]) {
    const m = memory({ [NOTICE_KEY]: 'accepted', [COUNT_KEY]: JSON.stringify(initial) })
    const calls: Call[] = []
    await flush(depsOf(m.storage, fakeFetch(calls, () => new Response(null, { status }))))
    assert.deepEqual(m.state(), { last: TODAY, days: [] }, `status ${status}`)
  }
  for (const status of [429, 500, 503]) {
    const m = memory({ [NOTICE_KEY]: 'accepted', [COUNT_KEY]: JSON.stringify(initial) })
    const calls: Call[] = []
    await flush(depsOf(m.storage, fakeFetch(calls, () => new Response(null, { status }))))
    assert.deepEqual(m.state(), initial, `status ${status}`)
  }
  const m = memory({ [NOTICE_KEY]: 'accepted', [COUNT_KEY]: JSON.stringify(initial) })
  const offline = (async () => { throw new TypeError('offline') }) as typeof fetch
  await flush(depsOf(m.storage, offline))
  assert.deepEqual(m.state(), initial)
})

test('flush removes exactly what was sent, keeps anything counted during the request and runs one request at a time', async () => {
  const initial: CountState = { last: TODAY, days: [day(TODAY, { open: true, new: true, week: true, month: true, careers: 1 })] }
  const m = memory({ [NOTICE_KEY]: 'accepted', [COUNT_KEY]: JSON.stringify(initial) })
  const calls: Call[] = []
  let resolve!: (r: Response) => void
  const pending = new Promise<Response>((r) => { resolve = r })
  const fetchFn = fakeFetch(calls, () => pending)
  const deps = depsOf(m.storage, fetchFn)
  const first = flush(deps)
  const second = countCareer(deps)
  assert.equal(calls.length, 1)
  resolve(new Response(null, { status: 200 }))
  await Promise.all([first, second])
  assert.equal(calls.length, 1)
  assert.deepEqual(m.state(), { last: TODAY, days: [day(TODAY, { careers: 1 })] })
})

test('declining during a request leaves the state off and empty', async () => {
  const initial: CountState = { last: TODAY, days: [day(TODAY, { open: true, new: true, week: true, month: true })] }
  const m = memory({ [NOTICE_KEY]: 'accepted', [COUNT_KEY]: JSON.stringify(initial) })
  const calls: Call[] = []
  let resolve!: (r: Response) => void
  const pending = new Promise<Response>((r) => { resolve = r })
  const deps = depsOf(m.storage, fakeFetch(calls, () => pending))
  const sent = flush(deps)
  decline(deps)
  assert.deepEqual(m.state(), { off: true, days: [] })
  resolve(new Response(null, { status: 204 }))
  await sent
  assert.deepEqual(m.state(), { off: true, days: [] })
  assert.equal(consent(deps), 'declined')
})

test('flush sends the app build as android, or as windows or linux on the desktop', async () => {
  for (const [env, app] of [[APP, 'android'], [DESKTOP_WINDOWS, 'windows'], [DESKTOP_DEB, 'linux'], [DESKTOP_APPIMAGE, 'linux']] as const) {
    const m = memory({ [NOTICE_KEY]: 'accepted', [COUNT_KEY]: JSON.stringify({ last: TODAY, days: [day(TODAY, { open: true })] }) })
    const calls: Call[] = []
    await flush(depsOf(m.storage, fakeFetch(calls), { env }))
    assert.equal(JSON.parse(calls[0]!.init!.body as string).app, app)
  }
})

test('startCounting counts open now, again on visibility on a new day, and flushes when online', async () => {
  const listeners = new Map<string, () => void>()
  const doc = { visibilityState: 'visible', addEventListener: (type: string, fn: () => void) => { listeners.set(`doc:${type}`, fn) } }
  const win = { addEventListener: (type: string, fn: () => void) => { listeners.set(`win:${type}`, fn) } }
  let now = new Date(2026, 11, 22, 12, 0)
  const m = memory({ [NOTICE_KEY]: 'accepted' })
  const calls: Call[] = []
  let status = 500
  const fetchFn = fakeFetch(calls, () => new Response(null, { status }))
  const deps: CountDeps = { env: WEB, storage: m.storage, fetch: fetchFn, get now() { return now }, document: doc, window: win }
  startCounting(deps)
  await flush(deps)
  assert.equal(calls.length, 1)
  assert.equal(JSON.parse(calls[0]!.init!.body as string).days[0].day, '2026-12-22')

  // a hidden page counts nothing
  doc.visibilityState = 'hidden'
  now = new Date(2026, 11, 23, 12, 0)
  listeners.get('doc:visibilitychange')!()
  assert.equal(calls.length, 1)

  // visible again on the next day counts it
  doc.visibilityState = 'visible'
  status = 204
  listeners.get('doc:visibilitychange')!()
  await flush(deps)
  assert.equal(calls.length, 2)
  assert.deepEqual(JSON.parse(calls[1]!.init!.body as string).days.map((d: DayCount) => d.day), ['2026-12-22', '2026-12-23'])
  assert.deepEqual(m.state(), { first: '2026-12-22', back: [1], last: '2026-12-23', days: [] })

  // the network comes back and sends what waits
  status = 500
  await countCareer(deps)
  assert.equal(calls.length, 3)
  assert.equal(m.state()?.days.length, 1)
  status = 204
  listeners.get('win:online')!()
  await flush(deps)
  assert.equal(calls.length, 4)
  assert.deepEqual(m.state(), { first: '2026-12-22', back: [1], last: '2026-12-23', days: [] })
})

test('startCounting installs its listeners before a choice, and counting starts within the same session after Accept', async () => {
  const listeners = new Map<string, () => void>()
  const doc = { visibilityState: 'visible', addEventListener: (type: string, fn: () => void) => { listeners.set(`doc:${type}`, fn) } }
  const win = { addEventListener: (type: string, fn: () => void) => { listeners.set(`win:${type}`, fn) } }
  const m = memory()
  const calls: Call[] = []
  const now = new Date(2026, 11, 23, 12, 0)
  const deps: CountDeps = { env: WEB, storage: m.storage, fetch: fakeFetch(calls), now, document: doc, window: win }
  startCounting(deps)
  assert.deepEqual([...listeners.keys()].sort(), [
    'doc:visibilitychange', 'win:error', 'win:input', 'win:keydown', 'win:online', 'win:pointerdown', 'win:pointermove',
    'win:touchmove', 'win:touchstart', 'win:unhandledrejection', 'win:wheel',
  ])
  listeners.get('doc:visibilitychange')!()
  listeners.get('win:online')!()
  assert.equal(calls.length, 0)
  assert.equal(m.get(COUNT_KEY), null)
  await accept(deps)
  assert.equal(calls.length, 1)
  assert.equal(JSON.parse(calls[0]!.init!.body as string).days[0].day, '2026-12-23')
  assert.deepEqual(m.state(), { first: '2026-12-23', last: '2026-12-23', days: [] })
  listeners.get('doc:visibilitychange')!()
  await flush(deps)
  assert.equal(calls.length, 1)
})

test('startCounting does nothing in a local build', () => {
  const listeners: string[] = []
  const doc = { visibilityState: 'visible', addEventListener: (type: string) => { listeners.push(`doc:${type}`) } }
  const win = { addEventListener: (type: string) => { listeners.push(`win:${type}`) } }
  const m = memory({ [NOTICE_KEY]: 'accepted' })
  const calls: Call[] = []
  startCounting(depsOf(m.storage, fakeFetch(calls), { env: LOCAL, document: doc, window: win }))
  assert.equal(calls.length, 0)
  assert.equal(m.get(COUNT_KEY), null)
  assert.deepEqual(listeners, [])
})

test('localDay is the local calendar day, not UTC', () => {
  assert.equal(localDay(new Date(2026, 0, 1, 0, 30)), '2026-01-01')
  assert.equal(localDay(new Date(2026, 0, 1, 23, 30)), '2026-01-01')
})


function cookieJar(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial))
  const writes: { name: string; value: string; attrs: string }[] = []
  const cookie: ConsentCookie = {
    get: (name) => map.get(name) ?? null,
    set: (name, value, attrs) => { map.set(name, value); writes.push({ name, value, attrs }) },
  }
  return { cookie, writes, get: (name: string) => map.get(name) ?? null }
}

const SHARED = TEST_ENV.COOKIE_DOMAIN!
const PLAY = new URL(TEST_ENV.PLAY_URL!).hostname
const SITE = { hostname: new URL(TEST_ENV.SITE_URL!).hostname }

test('on the shared domain the choice is only the fr-consent cookie, with the website domain attributes', () => {
  for (const host of [SHARED, `www.${SHARED}`, PLAY, `WWW.${SHARED.toUpperCase()}.`]) {
    assert.equal(onSharedDomain(host), true, host)
  }
  for (const host of ['', 'localhost', 'preview.example', `not${SHARED}`, `${SHARED}.example`]) {
    assert.equal(onSharedDomain(host), false, host)
  }

  const m = memory({ [NOTICE_KEY]: 'accepted', [COUNT_KEY]: '{"off":true,"days":[]}' })
  const c = cookieJar()
  const deps: CountDeps = { storage: m.storage, cookie: c.cookie, hostname: PLAY }
  assert.equal(consent(deps), 'declined', 'localStorage and an old off are not the choice on the website domain')
  assert.equal(setConsent('accepted', deps), true)
  assert.deepEqual(c.writes, [{ name: CONSENT_COOKIE, value: 'all', attrs: CONSENT_COOKIE_ATTRS }])
  assert.equal(consent(deps), 'accepted')
  assert.equal(m.get(NOTICE_KEY), null, 'the old fr-notice is removed once the cookie is stored')
  assert.equal(setConsent('declined', deps), true)
  assert.equal(c.get(CONSENT_COOKIE), 'technical')
  assert.equal(consent(deps), 'declined')

  const invalid = cookieJar({ [CONSENT_COOKIE]: 'yes' })
  assert.equal(consent({ storage: m.storage, cookie: invalid.cookie, hostname: SITE.hostname }), null,
    'any other cookie value is no choice')
  assert.equal(consent({ storage: m.storage, cookie: cookieJar().cookie, hostname: SITE.hostname }), 'declined',
    'with no cookie an old off still reads as declined')
})

test('startConsent rewrites a valid cookie, migrates an old off to technical, and removes fr-notice only once stored', () => {
  const all = cookieJar({ [CONSENT_COOKIE]: 'all' })
  const m1 = memory({ [NOTICE_KEY]: 'ok' })
  startConsent({ storage: m1.storage, cookie: all.cookie, hostname: PLAY })
  assert.deepEqual(all.writes, [{ name: CONSENT_COOKIE, value: 'all', attrs: CONSENT_COOKIE_ATTRS }])
  assert.equal(m1.get(NOTICE_KEY), null)

  const off = cookieJar()
  const m2 = memory({ [COUNT_KEY]: '{"off":true,"days":[]}', [NOTICE_KEY]: 'ok' })
  startConsent({ storage: m2.storage, cookie: off.cookie, hostname: PLAY })
  assert.deepEqual(off.writes, [{ name: CONSENT_COOKIE, value: 'technical', attrs: CONSENT_COOKIE_ATTRS }])
  assert.equal(m2.get(NOTICE_KEY), null)

  const none = cookieJar()
  const m3 = memory({ [NOTICE_KEY]: 'ok' })
  startConsent({ storage: m3.storage, cookie: none.cookie, hostname: PLAY })
  assert.deepEqual(none.writes, [])
  assert.equal(m3.get(NOTICE_KEY), 'ok', 'the old ok stays until a choice is stored')

  const bad = cookieJar({ [CONSENT_COOKIE]: 'yes' })
  const m4 = memory({ [COUNT_KEY]: '{"off":true,"days":[]}', [NOTICE_KEY]: 'ok' })
  startConsent({ storage: m4.storage, cookie: bad.cookie, hostname: PLAY })
  assert.deepEqual(bad.writes, [], 'an invalid cookie is no choice')
  assert.equal(m4.get(NOTICE_KEY), 'ok')
})

test('on the website domain startCounting applies an external All, removes off and counts today as known', async () => {
  const c = cookieJar({ [CONSENT_COOKIE]: 'all' })
  const m = memory({ [NOTICE_KEY]: 'ok', [COUNT_KEY]: '{"off":true,"days":[]}' })
  const calls: Call[] = []
  const deps: CountDeps = { env: WEB, storage: m.storage, cookie: c.cookie, hostname: PLAY, fetch: fakeFetch(calls), now: new Date(2026, 11, 23, 12, 0) }
  startCounting(deps)
  await flush(deps)
  assert.deepEqual(c.writes, [{ name: CONSENT_COOKIE, value: 'all', attrs: CONSENT_COOKIE_ATTRS }])
  assert.equal(m.get(NOTICE_KEY), null)
  assert.equal(calls.length, 1)
  assert.equal(JSON.parse(calls[0]!.init!.body as string).days[0].new, false, 'a device that had declined before is known')
  assert.deepEqual(m.state(), { last: TODAY, days: [] })
})

test('a device with the old OK and no count that accepted on www is counted as known', async () => {
  const m = memory({ [NOTICE_KEY]: 'ok' })
  const calls: Call[] = []
  const deps: CountDeps = { env: WEB, storage: m.storage, cookie: cookieJar({ [CONSENT_COOKIE]: 'all' }).cookie, hostname: PLAY, fetch: fakeFetch(calls), now: new Date(2026, 11, 23, 12, 0) }
  startCounting(deps)
  await flush(deps)
  assert.equal(calls.length, 1)
  assert.equal(JSON.parse(calls[0]!.init!.body as string).days[0].new, false)
})

test('on the website domain visibilitychange applies an external Decline without sending, then an external All counts', async () => {
  const listeners = new Map<string, () => void>()
  const doc = { visibilityState: 'visible', addEventListener: (type: string, fn: () => void) => { listeners.set(type, fn) } }
  const c = cookieJar({ [CONSENT_COOKIE]: 'all' })
  const m = memory()
  const calls: Call[] = []
  let status = 500
  const deps: CountDeps = { env: WEB, storage: m.storage, cookie: c.cookie, hostname: PLAY, fetch: fakeFetch(calls, () => new Response(null, { status })), now: new Date(2026, 11, 23, 12, 0), document: doc }
  startCounting(deps)
  await flush(deps)
  assert.equal(calls.length, 1)
  assert.equal(m.state()?.days.length, 1, 'the count waits after a failure')

  c.cookie.set(CONSENT_COOKIE, 'technical', CONSENT_COOKIE_ATTRS)
  listeners.get('visibilitychange')!()
  assert.equal(calls.length, 1, 'an external Decline sends nothing more')
  assert.deepEqual(m.state(), { off: true, days: [] }, 'waiting days are emptied')

  c.cookie.set(CONSENT_COOKIE, 'all', CONSENT_COOKIE_ATTRS)
  status = 204
  listeners.get('visibilitychange')!()
  await flush(deps)
  assert.equal(calls.length, 2)
  assert.equal(JSON.parse(calls[1]!.init!.body as string).days[0].new, false, 'a device that had declined before is known')
  assert.deepEqual(m.state(), { last: TODAY, days: [] })
})

test('reconcileConsent leaves a declined device off with no waiting days and sends nothing', () => {
  const c = cookieJar({ [CONSENT_COOKIE]: 'technical' })
  const m = memory({ [COUNT_KEY]: JSON.stringify({ last: TODAY, days: [day(TODAY, { open: true, new: true, week: true, month: true })] }) })
  const deps: CountDeps = { storage: m.storage, cookie: c.cookie, hostname: PLAY }
  assert.equal(reconcileConsent(deps), false)
  assert.deepEqual(m.state(), { off: true, days: [] })
  assert.equal(consent(deps), 'declined')
})
