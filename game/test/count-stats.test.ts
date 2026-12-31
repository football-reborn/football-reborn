// the game's extended anonymous statistics (game/src/app/count.ts): first steps, returns, minutes, errors, language, device and
// bank kind. No DB, no network: fake storage, fetch, DOM, timers and clock.
import assert from 'node:assert/strict'
import test from 'node:test'

import { TEST_ENV } from './settings.ts'
import {
  BANK_REPOS, COUNT_KEY, COUNT_URL, PLAYED_MARKS, accept, acted, addedError, addedMinutes, bankKindOf, countBank, countCareer, countError,
  countOpen, countSeason, countStep, counted, decline, deviceOf, flush, opened, report, startCounting, stepped, useOf,
  type CountDeps, type CountState, type DayCount,
} from '../src/app/count.ts'
import { applyTexts, loadedTexts } from '../src/i18n/lang.ts'
import { NOTICE_KEY } from '../src/app/publisher.ts'

const PLAY_ORIGIN = new URL(TEST_ENV.PLAY_URL!).origin
const WEB: Partial<CountDeps['env']> = { origin: PLAY_ORIGIN, online: true, app: false }
const TODAY = '2026-12-23'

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

type Call = { url: string; init?: RequestInit }

function fakeFetch(calls: Call[], answer: (init?: RequestInit) => Response | Promise<Response> = () => new Response(null, { status: 204 })): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init })
    return answer(init)
  }) as typeof fetch
}

function fakeDom() {
  const listeners = new Map<string, (e?: unknown) => void>()
  const doc: NonNullable<CountDeps['document']> = {
    visibilityState: 'visible',
    addEventListener: (type, fn) => { listeners.set(`doc:${type}`, fn) },
  }
  const win: NonNullable<CountDeps['window']> = {
    addEventListener: (type, fn) => { listeners.set(`win:${type}`, fn) },
  }
  return {
    doc, win, listeners,
    fire(type: string, event?: unknown) { listeners.get(type)?.(event) },
    show(hidden: boolean) {
      if (hidden) { doc.visibilityState = 'hidden'; doc.hidden = true }
      else { doc.visibilityState = 'visible'; doc.hidden = false }
      listeners.get('doc:visibilitychange')?.()
    },
    setHidden(hidden: boolean) {
      if (hidden) { doc.visibilityState = 'hidden'; doc.hidden = true }
      else { doc.visibilityState = 'visible'; doc.hidden = false }
    },
  }
}

function fakeTimers() {
  let tick: (() => void) | null = null
  let id = 0
  return {
    setInterval: (fn: () => void) => { tick = fn; return ++id },
    clearInterval: () => {},
    tick: () => { tick?.() },
  }
}

function depsOf(storage: CountDeps['storage'], fetchFn: typeof fetch, extra: Partial<CountDeps> = {}): CountDeps {
  return { env: WEB, storage, fetch: fetchFn, now: new Date(2026, 11, 23, 12, 0), ...extra }
}

test('an old stored state stays valid and a day without the new fields is sent as before', async () => {
  const oldDay = day(TODAY, { open: true, new: true, week: true, month: true, careers: 2, seasons: 1 })
  const m = memory({ [NOTICE_KEY]: 'accepted', [COUNT_KEY]: JSON.stringify({ last: TODAY, days: [oldDay] }) })
  const calls: Call[] = []
  await flush(depsOf(m.storage, fakeFetch(calls)))
  assert.equal(calls.length, 1)
  const body = JSON.parse(calls[0]!.init!.body as string)
  assert.deepEqual(body.days, [oldDay])
  assert.deepEqual(body.use, { lang: 'en', device: 'computer', bank: 'none' })
  assert.equal(m.state()?.first, undefined, 'an old device gets no first day')
})

test('first is set only for a new device, and steps are counted once only after first is set', async () => {
  assert.equal(opened({ days: [] }, TODAY, false).first, TODAY)
  assert.equal(opened({ days: [] }, TODAY, true).first, undefined)
  assert.equal(opened({ last: '2026-12-20', days: [] }, TODAY, false).first, undefined)

  const noFirst: CountState = { days: [] }
  assert.strictEqual(stepped(noFirst, TODAY, 'intro'), noFirst)

  const withFirst: CountState = { first: TODAY, last: TODAY, days: [day(TODAY, { open: true })] }
  const once = stepped(withFirst, TODAY, 'intro')
  assert.deepEqual(once.steps, ['intro'])
  assert.deepEqual(once.days[0]!.steps, ['intro'])
  assert.strictEqual(stepped(once, TODAY, 'intro'), once, 'a step is sent once in a device life')
  const late = stepped(withFirst, TODAY, 'match')
  assert.deepEqual(late.steps, ['intro', 'career', 'draft', 'match'], 'a later step brings the ones before it')
  assert.deepEqual(late.days.at(-1)!.steps, ['intro', 'career', 'draft', 'match'])
  assert.deepEqual(stepped(late, TODAY, 'season').steps, ['intro', 'career', 'draft', 'match', 'season'], 'a season may be simulated')
  assert.deepEqual(stepped(late, TODAY, 'watch').steps, ['intro', 'career', 'draft', 'match', 'watch'])
  const twice = stepped(once, TODAY, 'career')
  assert.deepEqual(twice.steps, ['intro', 'career'])
  assert.deepEqual(twice.days[0]!.steps, ['intro', 'career'])

  // countStep sends nothing by itself, and needs consent and first
  const m = memory({ [NOTICE_KEY]: 'accepted' })
  const calls: Call[] = []
  const deps = depsOf(m.storage, fakeFetch(calls))
  await countStep('intro', deps)
  assert.equal(m.state(), null)
  await countOpen(deps)
  assert.equal(calls.length, 1)
  const afterOpen = calls.length
  await countStep('intro', deps)
  await countStep('intro', deps)
  assert.equal(calls.length, afterOpen, 'a step does not send by itself')
  assert.deepEqual(m.state()?.steps, ['intro'])
  assert.deepEqual(m.state()?.days, [day(TODAY, { steps: ['intro'] })])
  await countStep('career', deps)
  await countCareer(deps)
  assert.equal(calls.length, afterOpen + 1)
  assert.deepEqual(JSON.parse(calls.at(-1)!.init!.body as string).days[0].steps, ['intro', 'career'])
})

test('opened counts the first return in each band with its since, once per device', () => {
  let state: CountState = { first: '2026-01-01', last: '2026-01-01', days: [day('2026-01-01', { open: true, new: true, week: true, month: true })] }
  state = opened(state, '2026-01-02', false)
  assert.deepEqual(state.days.at(-1), day('2026-01-02', { open: true, week: false, month: false, back: [1], since: 1 }))
  assert.deepEqual(state.back, [1])
  assert.strictEqual(opened(state, '2026-01-02', false), state)

  state = opened(state, '2026-01-03', false)
  assert.equal(state.days.at(-1)!.back, undefined, 'the 1 band is already counted')
  assert.equal(state.days.at(-1)!.since, undefined)
  assert.deepEqual(state.back, [1])

  state = opened(state, '2026-01-08', false)
  assert.deepEqual(state.days.at(-1)!.back, [7])
  assert.equal(state.days.at(-1)!.since, 7)
  assert.deepEqual(state.back, [1, 7])

  state = opened(state, '2026-01-31', false)
  assert.deepEqual(state.days.at(-1)!.back, [30])
  assert.equal(state.days.at(-1)!.since, 30)
  assert.deepEqual(state.back, [1, 7, 30])

  state = opened(state, '2026-04-15', false)
  assert.equal(state.days.at(-1)!.back, undefined)
  assert.equal(state.days.at(-1)!.since, undefined)

  const late = opened({ first: '2026-01-01', last: '2026-01-01', days: [day('2026-01-01')] }, '2026-02-05', false)
  assert.deepEqual(late.back, [30])
  assert.deepEqual(late.days.at(-1)!.back, [30])
  assert.equal(late.days.at(-1)!.since, 35)

  const known = opened({ days: [day('2026-01-01')] }, '2026-01-02', true)
  assert.equal(known.days.at(-1)!.back, undefined)
  assert.equal(known.first, undefined)
})

test('minutes are counted on a 60 s timer only while visible and active, by input or a running match', async () => {
  const m = memory({ [NOTICE_KEY]: 'accepted' })
  const calls: Call[] = []
  const dom = fakeDom()
  const timers = fakeTimers()
  let clock = 0
  let match = false
  const deps = depsOf(m.storage, fakeFetch(calls), {
    document: dom.doc, window: dom.win, setInterval: timers.setInterval, clearInterval: timers.clearInterval,
    clock: () => clock, matchRunning: () => match,
  })
  startCounting(deps)
  await flush(deps)
  assert.equal(calls.length, 1)

  // no input and no match: nothing
  timers.tick()
  assert.equal(m.state()?.days.length, 0)

  // an input within the last 2 minutes
  clock = 1000
  dom.fire('win:keydown')
  clock = 1000 + 120_000
  timers.tick()
  assert.equal(m.state()?.days[0]?.minutes, 1)
  clock = 1000 + 120_001
  timers.tick()
  assert.equal(m.state()?.days[0]?.minutes, 1, 'after 2 minutes without input it is not active')

  // a match running on the screen stays active for 15 minutes after the last input
  match = true
  clock = 1000 + 15 * 60_000
  timers.tick()
  assert.equal(m.state()?.days[0]?.minutes, 2)
  clock += 1
  timers.tick()
  assert.equal(m.state()?.days[0]?.minutes, 2, 'a match left open stops counting')

  // hidden: the timer does nothing
  dom.setHidden(true)
  timers.tick()
  assert.equal(m.state()?.days[0]?.minutes, 2)

  // visible again with no input and no match: nothing
  dom.setHidden(false)
  match = false
  clock = 1_000_000
  timers.tick()
  assert.equal(m.state()?.days[0]?.minutes, 2)

  // a pointer input counts again
  dom.fire('win:pointerdown')
  clock = 600_000 + 1000
  timers.tick()
  assert.equal(m.state()?.days[0]?.minutes, 3)
})

test('minutes and errors are capped per day and kept in the day entry', () => {
  let state: CountState = { days: [] }
  for (let i = 0; i < 2000; i++) state = addedMinutes(state, TODAY, 1)
  assert.equal(state.days[0]!.minutes, 1440)
  for (let i = 0; i < 60; i++) state = addedError(state, TODAY)
  assert.equal(state.days[0]!.errors, 50)
  assert.deepEqual(Object.keys(state.days[0]!).sort(), ['careers', 'day', 'errors', 'minutes', 'month', 'new', 'open', 'seasons', 'week'])
})

test('window errors and rejections count numbers only, cap at 50 a day, and ignore ResizeObserver and other origins', async () => {
  const m = memory({ [NOTICE_KEY]: 'accepted' })
  const calls: Call[] = []
  const dom = fakeDom()
  const timers = fakeTimers()
  const deps = depsOf(m.storage, fakeFetch(calls), {
    document: dom.doc, window: dom.win, setInterval: timers.setInterval, clearInterval: timers.clearInterval,
  })
  startCounting(deps)
  await flush(deps)
  const sent = calls.length

  dom.fire('win:error', { message: 'boom', filename: `${PLAY_ORIGIN}/app.js` })
  assert.equal(m.state()?.days[0]?.errors, 1)
  assert.equal(calls.length, sent, 'an error does not send by itself')

  dom.fire('win:error', { message: 'ResizeObserver loop limit exceeded', filename: `${PLAY_ORIGIN}/app.js` })
  dom.fire('win:error', { message: 'boom', filename: 'https://other.example/script.js' })
  dom.fire('win:unhandledrejection', { reason: { message: 'ResizeObserver loop completed with undelivered notifications.' } })
  dom.fire('win:unhandledrejection', { reason: { message: 'boom', fileName: 'https://other.example/script.js' } })
  assert.equal(m.state()?.days[0]?.errors, 1)

  dom.fire('win:unhandledrejection', { reason: { message: 'boom', fileName: `${PLAY_ORIGIN}/app.js` } })
  assert.equal(m.state()?.days[0]?.errors, 2)

  for (let i = 0; i < 60; i++) dom.fire('win:error', { message: 'boom', filename: `${PLAY_ORIGIN}/app.js` })
  assert.equal(m.state()?.days[0]?.errors, 50)
  assert.equal(JSON.stringify(m.state()).includes('boom'), false, 'no error text is kept')
})

test('hiding sends when 10 minutes or a step wait, at most 3 such sends a day', async () => {
  const m = memory({ [NOTICE_KEY]: 'accepted' })
  const calls: Call[] = []
  const dom = fakeDom()
  const timers = fakeTimers()
  let clock = 0
  let match = true
  const deps = depsOf(m.storage, fakeFetch(calls), {
    document: dom.doc, window: dom.win, setInterval: timers.setInterval, clearInterval: timers.clearInterval,
    clock: () => clock, matchRunning: () => match,
  })
  startCounting(deps)
  await flush(deps)
  assert.equal(calls.length, 1)
  const settle = () => new Promise<void>((r) => setTimeout(r, 0))

  clock = 1
  dom.fire('win:keydown')

  // 9 minutes: hiding sends nothing
  for (let i = 0; i < 9; i++) { clock += 60_000; timers.tick() }
  dom.show(true)
  await settle()
  assert.equal(calls.length, 1)
  dom.setHidden(false)

  // the tenth minute: hiding sends the day's minutes
  clock += 60_000
  timers.tick()
  dom.show(true)
  await settle()
  assert.equal(calls.length, 2)
  assert.equal(JSON.parse(calls[1]!.init!.body as string).days[0].minutes, 10)
  dom.setHidden(false)

  // a step waits: hiding sends it even with no minutes
  await countStep('intro', deps)
  assert.equal(calls.length, 2)
  dom.show(true)
  await settle()
  assert.equal(calls.length, 3)
  assert.deepEqual(JSON.parse(calls[2]!.init!.body as string).days[0].steps, ['intro'])
  dom.setHidden(false)

  // a third hidden send, then the cap stops a fourth
  await countStep('career', deps)
  dom.show(true)
  await settle()
  assert.equal(calls.length, 4)
  dom.setHidden(false)
  await countStep('match', deps)
  dom.show(true)
  await settle()
  assert.equal(calls.length, 4, 'at most 3 hidden sends a day')
  assert.equal(m.state()?.hidden?.n, 3)
  dom.setHidden(false)

  // the next report carries what still waits
  await countCareer(deps)
  assert.equal(calls.length, 5)
  assert.deepEqual(JSON.parse(calls[4]!.init!.body as string).days[0].steps, ['draft', 'match'])
})

test('subtractSent keeps steps, minutes and errors counted while a report is in flight', async () => {
  const initial: CountState = {
    first: TODAY, last: TODAY, steps: ['intro'],
    days: [day(TODAY, { open: true, steps: ['intro'], minutes: 5, errors: 2 })],
  }
  const m = memory({ [NOTICE_KEY]: 'accepted', [COUNT_KEY]: JSON.stringify(initial) })
  const calls: Call[] = []
  let resolve!: (r: Response) => void
  const pending = new Promise<Response>((r) => { resolve = r })
  const deps = depsOf(m.storage, fakeFetch(calls, () => pending))
  const sent = flush(deps)
  await countStep('career', deps)
  countError(deps)
  const cur = m.state()!
  m.storage.setItem(COUNT_KEY, JSON.stringify(addedMinutes(cur, TODAY, 4)))
  resolve(new Response(null, { status: 204 }))
  await sent
  assert.equal(calls.length, 1)
  const state = m.state()!
  assert.deepEqual(state.steps, ['intro', 'career'])
  assert.deepEqual(state.did, { career: TODAY })
  assert.deepEqual(state.days, [day(TODAY, { steps: ['career'], minutes: 4, errors: 1, did: { career: ['day', 'week', 'month', 'ever'] } })])
})

test('use carries the language in force, the device kind and the bank kind, never another bank name', async () => {
  assert.equal(bankKindOf('official', 'football-reborn/made-up-legends'), 'official')
  assert.equal(bankKindOf('github', BANK_REPOS.legends), 'legends')
  assert.equal(bankKindOf('github', BANK_REPOS.legends.toUpperCase()), 'legends')
  assert.equal(bankKindOf('github', BANK_REPOS.serieB[0]), 'serie-b')
  assert.equal(bankKindOf('github', BANK_REPOS.serieB[1]), 'serie-b')
  assert.equal(bankKindOf('github', 'someone/personal-bank'), 'other')
  assert.equal(bankKindOf('github', null), 'other')
  assert.equal(bankKindOf('file', null), 'other')
  assert.equal(bankKindOf('local', null), 'other')

  assert.equal(deviceOf({ screen: { width: 390, height: 844 } }), 'phone')
  assert.equal(deviceOf({ screen: { width: 599, height: 900 } }), 'phone')
  assert.equal(deviceOf({ screen: { width: 600, height: 900 }, matchMedia: () => ({ matches: true }) }), 'tablet')
  assert.equal(deviceOf({ screen: { width: 800, height: 1200 }, matchMedia: (q) => ({ matches: q === '(pointer: coarse)' }) }), 'tablet')
  assert.equal(deviceOf({ screen: { width: 800, height: 1200 }, matchMedia: () => ({ matches: false }) }), 'computer')
  assert.equal(deviceOf({ screen: { width: 1400, height: 1200 }, matchMedia: () => ({ matches: true }) }), 'computer')
  assert.equal(deviceOf({ window: { innerWidth: 400, innerHeight: 800 } }), 'phone')

  const m = memory({ [NOTICE_KEY]: 'accepted' })
  const calls: Call[] = []
  const deps = depsOf(m.storage, fakeFetch(calls), {
    lang: 'it', screen: { width: 390, height: 844 },
  })
  await countOpen(deps)
  assert.deepEqual(JSON.parse(calls[0]!.init!.body as string).use, { lang: 'it', device: 'phone', bank: 'none' })
  assert.equal(m.state()?.bank, undefined)

  countBank('github', 'someone/personal-bank', deps)
  assert.equal(m.state()?.bank, 'other')
  assert.deepEqual(useOf(m.state()!, deps), { lang: 'it', device: 'phone', bank: 'other' })
  await countCareer(deps)
  const body = calls[1]!.init!.body as string
  assert.equal(JSON.parse(body).use.bank, 'other')
  assert.equal(body.includes('someone/personal-bank'), false, 'never the name of an other bank')

  countBank('github', BANK_REPOS.serieB[1], deps)
  assert.equal(m.state()?.bank, 'serie-b')
  countBank('github', BANK_REPOS.legends, deps)
  assert.equal(m.state()?.bank, 'legends')
  countBank('official', 'football-reborn/made-up-legends', deps)
  assert.equal(m.state()?.bank, 'official')

  try {
    applyTexts('fr', loadedTexts('en')!)
    assert.equal(useOf({ days: [] }).lang, 'fr')
    assert.equal(report({ days: [day(TODAY, { open: true })] }, 'web', '0.7.0')!.use.lang, 'fr')
  } finally {
    applyTexts('en', loadedTexts('en')!)
  }
})

test('Decline empties everything, and Accept after it is a known device without first', async () => {
  const full: CountState = {
    first: TODAY, last: TODAY, steps: ['intro'], back: [1], bank: 'legends', hidden: { day: TODAY, n: 2 },
    did: { career: TODAY },
    days: [day(TODAY, { open: true, new: true, week: true, month: true, steps: ['intro'], back: [1], since: 1, minutes: 12, errors: 3, did: { career: ['day', 'week', 'month', 'ever'] } })],
  }
  const m = memory({ [NOTICE_KEY]: 'accepted', [COUNT_KEY]: JSON.stringify(full) })
  const calls: Call[] = []
  const deps = depsOf(m.storage, fakeFetch(calls))
  decline(deps)
  assert.deepEqual(m.state(), { off: true, days: [] })
  await accept(deps)
  assert.equal(calls.length, 1)
  const body = JSON.parse(calls[0]!.init!.body as string)
  assert.equal(body.days[0].new, false)
  assert.deepEqual(m.state(), { last: TODAY, days: [] })
  assert.equal(m.state()?.first, undefined)
})

test('an ordinary day of one opening, 60 minutes and three hides sends at most 4 reports and prints nothing', async () => {
  const m = memory({ [NOTICE_KEY]: 'accepted' })
  const calls: Call[] = []
  const dom = fakeDom()
  const timers = fakeTimers()
  let clock = 0
  const deps = depsOf(m.storage, fakeFetch(calls), {
    document: dom.doc, window: dom.win, setInterval: timers.setInterval, clearInterval: timers.clearInterval,
    clock: () => clock, matchRunning: () => true,
  })
  const printed: unknown[][] = []
  const saved = { log: console.log, error: console.error, warn: console.warn, info: console.info }
  console.log = (...a: unknown[]) => { printed.push(a) }
  console.error = (...a: unknown[]) => { printed.push(a) }
  console.warn = (...a: unknown[]) => { printed.push(a) }
  console.info = (...a: unknown[]) => { printed.push(a) }
  try {
    startCounting(deps)
    await flush(deps)
    for (let round = 0; round < 3; round++) {
      for (let i = 0; i < 20; i++) { clock += 60_000; dom.fire('win:keydown'); timers.tick() }
      dom.show(true)
      await flush(deps)
      dom.show(false)
      await flush(deps)
    }
    assert.ok(calls.length <= 4, `sent ${calls.length} reports`)
    assert.equal(printed.length, 0, 'the ordinary day prints nothing')
  } finally {
    console.log = saved.log
    console.error = saved.error
    console.warn = saved.warn
    console.info = saved.info
  }
})

test('an intro ended before the choice is reported on Accept, and stored nowhere before it', async () => {
  const calls: Call[] = []
  const m = memory()
  const deps = depsOf(m.storage, fakeFetch(calls))
  await countStep('intro', deps)
  assert.equal(m.get(COUNT_KEY), null)
  assert.equal(calls.length, 0)
  await accept(deps)
  assert.equal(calls.length, 1)
  const body = JSON.parse(String(calls[0]!.init?.body)) as { days: DayCount[] }
  assert.deepEqual(body.days.map((d) => d.steps), [['intro']])
})

test('an intro ended before the switch is turned off is never reported, not even when the choice changes later', async () => {
  const calls: Call[] = []
  const m = memory()
  const deps = depsOf(m.storage, fakeFetch(calls))
  await countStep('intro', deps)
  decline(deps)
  assert.equal(calls.length, 0)
  await accept(deps)
  const body = JSON.parse(String(calls[0]!.init?.body)) as { days: DayCount[] }
  assert.deepEqual(body.days.map((d) => d.steps ?? []), [[]])
})

test('seasons count once at each mark, no mark at 4, careers changes neither, off changes nothing, an older state starts at 0', () => {
  assert.deepEqual(PLAYED_MARKS, [1, 2, 3, 5, 10, 20, 50])
  const marks = new Map<number, number[]>()
  let state: CountState = { days: [] }
  for (let i = 1; i <= 50; i++) {
    state = counted(state, TODAY, 'seasons')
    assert.equal(state.seasonsEver, i)
    assert.equal(state.days[0]!.seasons, i)
    if (PLAYED_MARKS.includes(i)) marks.set(i, [...(state.days[0]!.played ?? [])])
    if (i === 4) assert.deepEqual(state.days[0]!.played, [1, 2, 3], 'no mark at 4')
  }
  assert.deepEqual([...marks.keys()], [1, 2, 3, 5, 10, 20, 50])
  assert.deepEqual(marks.get(1), [1])
  assert.deepEqual(marks.get(2), [1, 2])
  assert.deepEqual(marks.get(3), [1, 2, 3])
  assert.deepEqual(marks.get(5), [1, 2, 3, 5])
  assert.deepEqual(marks.get(10), [1, 2, 3, 5, 10])
  assert.deepEqual(marks.get(20), [1, 2, 3, 5, 10, 20])
  assert.deepEqual(marks.get(50), [1, 2, 3, 5, 10, 20, 50])

  const career = counted({ days: [], seasonsEver: 2 }, TODAY, 'careers')
  assert.equal(career.seasonsEver, 2)
  assert.equal(career.days[0]!.careers, 1)
  assert.equal(career.days[0]!.seasons, 0)
  assert.equal(career.days[0]!.played, undefined)

  const off: CountState = { off: true, days: [] }
  assert.strictEqual(counted(off, TODAY, 'seasons'), off)

  const old: CountState = { days: [day(TODAY, { seasons: 3 })] }
  const next = counted(old, TODAY, 'seasons')
  assert.equal(next.seasonsEver, 1, 'an older state starts from 0, not from the day count')
  assert.deepEqual(next.days[0]!.played, [1])
  assert.equal(next.days[0]!.seasons, 4)
})

test('a season mark is sent once, removed from the day, and seasonsEver stays on the device; decline clears it', async () => {
  const m = memory({ [NOTICE_KEY]: 'accepted' })
  const calls: Call[] = []
  const deps = depsOf(m.storage, fakeFetch(calls))
  for (let i = 1; i <= 5; i++) {
    await countSeason(deps)
    assert.equal(calls.length, i)
    const body = JSON.parse(calls[i - 1]!.init!.body as string) as { days: DayCount[] }
    const expected = PLAYED_MARKS.includes(i) ? day(TODAY, { seasons: 1, played: [i] }) : day(TODAY, { seasons: 1 })
    assert.deepEqual(body.days, [expected], `season ${i}`)
    if (!PLAYED_MARKS.includes(i)) assert.equal('played' in body.days[0]!, false, `season ${i} has no played`)
    assert.deepEqual(m.state(), { seasonsEver: i, days: [] })
  }

  const d = memory({ [NOTICE_KEY]: 'accepted', [COUNT_KEY]: JSON.stringify({ seasonsEver: 5, days: [] }) })
  decline(depsOf(d.storage, fakeFetch([])))
  assert.deepEqual(d.state(), { off: true, days: [] })
})

test('a season counted while a report is in flight keeps its mark and seasonsEver', async () => {
  const initial: CountState = { seasonsEver: 1, days: [day(TODAY, { open: true, seasons: 1, played: [1] })] }
  const m = memory({ [NOTICE_KEY]: 'accepted', [COUNT_KEY]: JSON.stringify(initial) })
  const calls: Call[] = []
  let resolve!: (r: Response) => void
  const pending = new Promise<Response>((r) => { resolve = r })
  const deps = depsOf(m.storage, fakeFetch(calls, () => pending))
  const sent = flush(deps)
  const season = countSeason(deps)
  assert.equal(m.state()?.seasonsEver, 2)
  resolve(new Response(null, { status: 204 }))
  await Promise.all([sent, season])
  assert.equal(calls.length, 1)
  assert.deepEqual(m.state(), { seasonsEver: 2, days: [day(TODAY, { seasons: 1, played: [2] })] })

  const first: CountState = { days: [day(TODAY, { open: true })] }
  const m2 = memory({ [NOTICE_KEY]: 'accepted', [COUNT_KEY]: JSON.stringify(first) })
  const calls2: Call[] = []
  let resolve2!: (r: Response) => void
  const pending2 = new Promise<Response>((r) => { resolve2 = r })
  const deps2 = depsOf(m2.storage, fakeFetch(calls2, () => pending2))
  const sent2 = flush(deps2)
  const season2 = countSeason(deps2)
  resolve2(new Response(null, { status: 204 }))
  await Promise.all([sent2, season2])
  assert.deepEqual(m2.state(), { seasonsEver: 1, days: [day(TODAY, { seasons: 1, played: [1] })] }, 'played keeps the day')
})

test('a malformed seasonsEver or played makes the stored state empty', async () => {
  const dayJson = (played: unknown): string => JSON.stringify({ ...day(TODAY, { open: true }), played })
  const bad = [
    '{"seasonsEver":-1,"days":[]}',
    '{"seasonsEver":1.5,"days":[]}',
    '{"seasonsEver":100001,"days":[]}',
    '{"seasonsEver":"1","days":[]}',
    dayJson([4]),
    dayJson([1, 1]),
    dayJson(['1']),
    dayJson(1),
  ]
  for (const raw of bad) {
    const m = memory({ [NOTICE_KEY]: 'accepted', [COUNT_KEY]: raw })
    const calls: Call[] = []
    await flush(depsOf(m.storage, fakeFetch(calls)))
    assert.equal(calls.length, 0, raw)
  }
  for (const good of [
    { seasonsEver: 0, days: [day(TODAY, { open: true })] },
    { seasonsEver: 100000, days: [day(TODAY, { open: true })] },
    { days: [day(TODAY, { open: true, played: [1, 2, 3, 5, 10, 20, 50] })] },
    { days: [day(TODAY, { open: true, played: [] })] },
  ]) {
    const m = memory({ [NOTICE_KEY]: 'accepted', [COUNT_KEY]: JSON.stringify(good) })
    const calls: Call[] = []
    await flush(depsOf(m.storage, fakeFetch(calls)))
    assert.equal(calls.length, 1, JSON.stringify(good))
  }
})

test('report sends played only when non-empty and never seasonsEver', () => {
  assert.deepEqual(report({ seasonsEver: 12, days: [day(TODAY, { played: [1, 2] })] }, 'android', '0.7.0'), {
    app: 'android', version: '0.7.0', use: { lang: 'en', device: 'computer', bank: 'none' },
    days: [day(TODAY, { played: [1, 2] })],
  })
  const empty = report({ days: [day(TODAY, { played: [] })] }, 'android', '0.7.0')!
  assert.equal('played' in empty.days[0]!, false)
  assert.deepEqual(empty.days, [day(TODAY)])
})

test('acted marks day, week, month and ever once per action by calendar', () => {
  const first = acted({ days: [] }, TODAY, 'career')
  assert.deepEqual(first.did, { career: TODAY })
  assert.deepEqual(first.days, [day(TODAY, { did: { career: ['day', 'week', 'month', 'ever'] } })])
  assert.strictEqual(acted(first, TODAY, 'career'), first, 'same day twice')

  const nextDay = acted(first, '2026-12-24', 'career')
  assert.deepEqual(nextDay.did, { career: '2026-12-24' })
  assert.deepEqual(nextDay.days.at(-1), day('2026-12-24', { did: { career: ['day'] } }), 'next day same week')

  const nextWeek = acted(first, '2026-12-28', 'career')
  assert.deepEqual(nextWeek.days.at(-1), day('2026-12-28', { did: { career: ['day', 'week'] } }), 'next week same month')

  const nextMonth = acted(first, '2027-01-04', 'career')
  assert.deepEqual(nextMonth.days.at(-1), day('2027-01-04', { did: { career: ['day', 'week', 'month'] } }), 'next month, not ever')

  const sameWeekNextMonth = acted(acted({ days: [] }, '2026-12-31', 'career'), '2027-01-01', 'career')
  assert.deepEqual(sameWeekNextMonth.days.at(-1), day('2027-01-01', { did: { career: ['day', 'month'] } }), 'month changes in the same week')

  const other = acted(first, TODAY, 'draft')
  assert.deepEqual(other.did, { career: TODAY, draft: TODAY })
  assert.deepEqual(other.days, [day(TODAY, {
    did: { career: ['day', 'week', 'month', 'ever'], draft: ['day', 'week', 'month', 'ever'] },
  })])

  const off: CountState = { off: true, days: [] }
  assert.strictEqual(acted(off, TODAY, 'career'), off)
})

test('acted works for a device known before without first, and countStep marks it', async () => {
  const noFirst: CountState = { last: TODAY, days: [day(TODAY, { open: true })] }
  const marked = acted(noFirst, TODAY, 'career')
  assert.deepEqual(marked.did, { career: TODAY })
  assert.deepEqual(marked.days, [day(TODAY, { open: true, did: { career: ['day', 'week', 'month', 'ever'] } })])
  assert.equal(marked.first, undefined)

  const m = memory({ [NOTICE_KEY]: 'accepted', [COUNT_KEY]: JSON.stringify(noFirst) })
  const calls: Call[] = []
  await countStep('career', depsOf(m.storage, fakeFetch(calls)))
  assert.equal(calls.length, 0, 'countStep does not send')
  assert.deepEqual(m.state(), {
    last: TODAY, did: { career: TODAY },
    days: [day(TODAY, { open: true, did: { career: ['day', 'week', 'month', 'ever'] } })],
  })
})

test('a stored state from before without did accepts a new mark, and report copies did', async () => {
  const old: CountState = { first: '2026-12-20', last: TODAY, steps: ['intro'], days: [day(TODAY, { open: true })] }
  const m = memory({ [NOTICE_KEY]: 'accepted', [COUNT_KEY]: JSON.stringify(old) })
  const calls: Call[] = []
  const deps = depsOf(m.storage, fakeFetch(calls))
  await countStep('career', deps)
  const state = m.state()!
  assert.deepEqual(state.did, { career: TODAY })
  assert.deepEqual(state.steps, ['intro', 'career'])
  assert.deepEqual(state.days[0]!.did, { career: ['day', 'week', 'month', 'ever'] })
  await flush(deps)
  assert.equal(calls.length, 1)
  const body = JSON.parse(calls[0]!.init!.body as string) as { days: DayCount[] }
  assert.deepEqual(body.days[0]!.did, { career: ['day', 'week', 'month', 'ever'] })
  assert.deepEqual(m.state(), {
    first: '2026-12-20', last: TODAY, steps: ['intro', 'career'], did: { career: TODAY }, days: [],
  })
})

test('a report sent between two actions keeps the second and never repeats the first window', async () => {
  const initial: CountState = { first: TODAY, last: TODAY, steps: ['intro'], days: [day(TODAY, { open: true })] }
  const m = memory({ [NOTICE_KEY]: 'accepted', [COUNT_KEY]: JSON.stringify(initial) })
  const calls: Call[] = []
  let resolve!: (r: Response) => void
  const pending = new Promise<Response>((r) => { resolve = r })
  const deps = depsOf(m.storage, fakeFetch(calls, () => pending))
  await countStep('career', deps)
  const sent = flush(deps)
  assert.equal(calls.length, 1)
  const firstBody = JSON.parse(calls[0]!.init!.body as string) as { days: DayCount[] }
  assert.deepEqual(firstBody.days[0]!.did, { career: ['day', 'week', 'month', 'ever'] })
  await countStep('draft', deps)
  resolve(new Response(null, { status: 204 }))
  await sent
  assert.deepEqual(m.state()!.did, { career: TODAY, draft: TODAY })
  assert.deepEqual(m.state()!.days, [day(TODAY, { steps: ['draft'], did: { draft: ['day', 'week', 'month', 'ever'] } })])

  // same day again: career is not marked again and a second report carries no career window
  await countStep('career', deps)
  assert.deepEqual(m.state()!.days, [day(TODAY, { steps: ['draft'], did: { draft: ['day', 'week', 'month', 'ever'] } })])
  const calls2: Call[] = []
  await flush(depsOf(m.storage, fakeFetch(calls2)))
  assert.equal(calls2.length, 1)
  const secondBody = JSON.parse(calls2[0]!.init!.body as string) as { days: DayCount[] }
  assert.deepEqual(secondBody.days, [day(TODAY, { steps: ['draft'], did: { draft: ['day', 'week', 'month', 'ever'] } })])
  assert.equal('career' in (secondBody.days[0]!.did ?? {}), false)
})

test('did is copied in reports and a malformed did makes the stored state empty', async () => {
  const withDid: CountState = { did: { career: TODAY }, days: [day(TODAY, { open: true, did: { career: ['day', 'week'] } })] }
  const good = report(withDid, 'web', '0.7.0')!
  assert.deepEqual(good.days, [day(TODAY, { open: true, did: { career: ['day', 'week'] } })])
  assert.notStrictEqual(good.days[0]!.did!.career, withDid.days[0]!.did!.career)

  const dayJson = (did: unknown): string => JSON.stringify({ ...day(TODAY, { open: true }), did })
  const bad = [
    JSON.stringify({ did: { career: '2026-12-23' }, days: [] }),
    JSON.stringify({ did: { career: 'not-a-day' }, days: [] }),
    JSON.stringify({ did: { bogus: TODAY }, days: [] }),
    JSON.stringify({ did: [], days: [] }),
    dayJson(null),
    dayJson([]),
    dayJson({ career: 'day' }),
    dayJson({ career: ['week'] }),
    dayJson({ career: ['day', 'day'] }),
    dayJson({ career: ['day', 'year'] }),
    dayJson({ bogus: ['day'] }),
  ]
  for (const raw of bad) {
    const m = memory({ [NOTICE_KEY]: 'accepted', [COUNT_KEY]: raw })
    const calls: Call[] = []
    await flush(depsOf(m.storage, fakeFetch(calls)))
    assert.equal(calls.length, 0, raw)
  }
  const accepted = [
    { did: { career: TODAY }, days: [day(TODAY, { open: true })] },
    { did: {}, days: [day(TODAY, { open: true })] },
    { days: [day(TODAY, { open: true, did: {} })] },
    { days: [day(TODAY, { open: true, did: { career: ['day'] } })] },
  ]
  for (const state of accepted) {
    const m = memory({ [NOTICE_KEY]: 'accepted', [COUNT_KEY]: JSON.stringify(state) })
    const calls: Call[] = []
    await flush(depsOf(m.storage, fakeFetch(calls)))
    assert.equal(calls.length, 1, JSON.stringify(state))
  }
})
