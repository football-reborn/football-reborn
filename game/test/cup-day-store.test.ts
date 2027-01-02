// WM-262: the app's stores on the day of the user's cup match: a run through the day ends on the cup date's results, the followed
// league match is shown to its end and the cup match opens only on its day, and End on the league match lands on its own end.
import assert from 'node:assert/strict'
import test from 'node:test'

import { runQuery } from '@football-reborn/engine'

import { MemoryStore } from '../src/persistence/memory-store.ts'
import { openResult, openSummary, simulateTo } from '../src/app/advance.ts'
import { useNav } from '../src/app/screens.ts'
import { useCareer } from '../src/stores/career.ts'
import { useLeague } from '../src/stores/league.ts'
import { useMatch } from '../src/stores/match.ts'
import type { Host } from '../src/worker/host.ts'
import type { EventView, SimulateTarget } from '../src/worker/protocol.ts'
import { cupCareer, openOn } from './cup-day-host-rows.ts'

const cast = <T>(x: unknown): T => x as T
const cupDayOf = () => cast<{ cupDay: { date: number; own: { homeId: number; awayId: number } | null } | null }>(useLeague.getState()).cupDay

let current: Host | null = null
let worker: StandInWorker | null = null
const subscribed = new Set<Host>()

/** The worker stand-in: each message goes to the current host, whose response and pushes come back to `onmessage`. */
class StandInWorker {
  onmessage: ((e: { data: unknown }) => void) | null = null
  constructor() { worker = this }
  postMessage(message: unknown): void {
    const host = current
    if (!host) throw new Error('no current host')
    void host.handle(structuredClone(message)).then((r) => { this.onmessage?.({ data: structuredClone(r) }) })
  }
}

;(globalThis as unknown as { Worker: unknown }).Worker = StandInWorker

/** Makes `host` the current one; its pushes reach the client only while it stays current. */
function use(host: Host): void {
  current = host
  if (subscribed.has(host)) return
  subscribed.add(host)
  host.onPush((p) => { if (host === current) worker?.onmessage?.({ data: structuredClone(p) }) })
}

/** Opens a store, makes its host current, resets the stores and sets the career on view. */
async function open(store: MemoryStore) {
  const opened = await openOn(store)
  use(opened.host)
  useMatch.setState(useMatch.getInitialState(), true)
  useLeague.setState(useLeague.getInitialState(), true)
  useNav.setState(useNav.getInitialState(), true)
  useCareer.setState({ career: opened.career, clubs: null })
  return opened
}

test('a run through the cup day ends on the cup date\'s round results, with the events of both commands', { timeout: 300_000 }, async () => {
  const { md, before, day } = await cupCareer()
  const target: SimulateTarget = { matchday: md + 1 }

  const first = await open(before)
  const events: EventView[] = []
  first.host.onPush((p) => { if (p.push === 'event') events.push(p.event) })
  await simulateTo(target)
  assert.deepEqual(useNav.getState().stack.map((s) => s.name), ['home', 'round-results'])
  assert.deepEqual(useNav.getState().stack.at(-1), { name: 'round-results', round: { kind: 'cup', date: md } })
  const firstCup = cupDayOf()
  assert.equal(firstCup?.date, md)
  const firstUser = useCareer.getState().career?.userClubId
  assert.ok(firstCup?.own && (firstCup.own.homeId === firstUser || firstCup.own.awayId === firstUser), 'the cup day\'s own match')
  const league = useLeague.getState()
  assert.ok(league.attendance === null || (league.result !== null && league.result.matchday !== md), 'the cup date\'s round shows no attendance')
  assert.notEqual(league.result?.matchday, md, 'the league result is not read for the cup match\'s run')
  assert.deepEqual(useLeague.getState().runEvents(), events)
  const stop = useLeague.getState().stop
  assert.equal(stop?.reason, 'target-reached')
  assert.deepEqual(stop?.target, target)
  assert.equal(stop?.matchday, md)
  assert.equal(stop?.tally?.matchdays, 1, 'the run counted the league matchday it played')
  assert.equal((stop?.tally?.won ?? 0) + (stop?.tally?.drawn ?? 0) + (stop?.tally?.lost ?? 0), 1)
  // Home's Result key then opens Sunday's summary, with the home match's attendance from the run's events
  openResult(md)
  assert.deepEqual(useNav.getState().stack.at(-1), { name: 'matchday-result', matchday: md })
  for (let i = 0; i < 200 && useLeague.getState().result?.matchday !== md; i++) await new Promise((r) => setTimeout(r, 10))
  assert.equal(useLeague.getState().result?.matchday, md)
  const gate = events.find((e) => e.type === 'attendance')
  assert.ok(gate, 'the run played a home league match')
  assert.deepEqual(useLeague.getState().attendance, gate)

  const second = await open(day)
  const dayEvents: EventView[] = []
  second.host.onPush((p) => { if (p.push === 'event') dayEvents.push(p.event) })
  await simulateTo(target)
  assert.deepEqual(useNav.getState().stack.map((s) => s.name), ['home', 'round-results'])
  assert.deepEqual(useNav.getState().stack.at(-1), { name: 'round-results', round: { kind: 'cup', date: md } })
  const secondCup = cupDayOf()
  assert.equal(secondCup?.date, md)
  const secondUser = useCareer.getState().career?.userClubId
  assert.ok(secondCup?.own && (secondCup.own.homeId === secondUser || secondCup.own.awayId === secondUser), 'the cup day\'s own match')
  assert.deepEqual(useLeague.getState().runEvents(), dayEvents)
})

test('UI-939 at the store: the followed league match is shown to its end, and the cup match opens only on its day', { timeout: 300_000 }, async () => {
  const { md, before } = await cupCareer()
  await open(before)
  await useMatch.getState().open()
  const opened = useMatch.getState()
  assert.ok(opened.view)
  const competition = opened.view.competition, fixture = opened.view.fixture
  const pitch = opened.pitch
  assert.ok(pitch)

  let stopped = false
  for (let n = 0; useMatch.getState().ended === null; n++) {
    assert.ok(n < 1000, 'the match ends')
    const s = useMatch.getState()
    if (s.view?.stop) {
      if (s.view.stop.waits) {
        assert.notEqual(s.view.stop.cloneId, null)
        assert.equal(await s.substitute(s.view.stop.cloneId as number, null), true)
      }
      await useMatch.getState().resume()
      continue
    }
    if (!stopped && s.view && s.view.minute >= 88) {
      stopped = true
      assert.equal(await s.stop(), true)
      const held = useMatch.getState()
      assert.ok(held.view?.stop)
      assert.equal(held.view.competition, competition)
      assert.equal(held.view.fixture, fixture)
      await useMatch.getState().resume()
      continue
    }
    // reach minute 88 without a ten-row step playing past it to the final whistle
    const want = !stopped && s.view ? Math.min(10, 88 - s.view.minute) : 10
    await s.ahead(s.rows + want)
  }
  assert.ok(stopped, 'the user stopped at minute 88')

  const ended = useMatch.getState()
  assert.deepEqual(ended.ended, { kind: 'league', matchday: md })
  assert.ok(ended.view)
  assert.equal(ended.view.competition, competition)
  assert.equal(ended.view.fixture, fixture)
  assert.equal(ended.pitch, pitch)
  assert.ok((pitch.rows.at(-1)?.t ?? -1) >= 90)
  assert.deepEqual(useCareer.getState().career?.phase, { name: 'cup-day', day: null, matchday: md })
  assert.equal(useCareer.getState().career?.followed, false)
  assert.equal(useCareer.getState().events.some((e) => e.type === 'match-opened'), false)

  useMatch.getState().close()
  await useMatch.getState().open()
  const cup = useMatch.getState()
  assert.ok(cup.view)
  assert.equal(cup.view.cup, true)
  assert.equal(cup.ended, null)
  const land = cup.land
  await cup.end('full')
  assert.deepEqual(useMatch.getState().ended, { kind: 'cup', date: md })
  assert.equal(useMatch.getState().land, land + 1)
  assert.notEqual(useCareer.getState().career?.phase.name, 'cup-day')
})

test('End on the league match lands on its own end', { timeout: 300_000 }, async () => {
  const { md, before } = await cupCareer()
  await open(before)
  await useMatch.getState().open()
  const opened = useMatch.getState()
  assert.ok(opened.view)
  const competition = opened.view.competition, fixture = opened.view.fixture
  const land = opened.land
  await useMatch.getState().end('half')
  assert.equal(useMatch.getState().view?.stop?.cause, 'half-time')
  await useMatch.getState().resume()
  await useMatch.getState().end('full')
  const end = useMatch.getState()
  assert.deepEqual(end.ended, { kind: 'league', matchday: md })
  assert.equal(end.land, land + 2)
  assert.ok(end.view)
  assert.equal(end.view.competition, competition)
  assert.equal(end.view.fixture, fixture)
  assert.deepEqual(useCareer.getState().career?.phase, { name: 'cup-day', day: null, matchday: md })
})

test('the league summary of a cup week shows the attendance of a home match on the day it is played', { timeout: 300_000 }, async () => {
  const { md, before } = await cupCareer()
  const opened = await open(before)
  const fixture = useCareer.getState().career?.nextFixture
  assert.equal(fixture?.matchday, md)
  assert.equal(fixture?.home, true, 'the cup week\'s league match is at home')
  await useCareer.getState().command({ type: 'play-matchday' })
  const events = useCareer.getState().events
  assert.deepEqual(useCareer.getState().career?.phase, { name: 'cup-day', day: null, matchday: md })
  await openSummary({ kind: 'league', matchday: md }, events)
  const gate = cast<{ gate: { fixture: number; clubId: number; attendance: number; capacity: number } | null }>(runQuery(opened.host.session()!, { type: 'matchday-result', matchday: md })).gate
  assert.ok(gate, 'the day\'s league match has a gate')
  const attendance = useLeague.getState().attendance
  assert.ok(attendance, 'the league summary holds the attendance')
  assert.equal(attendance.fixture, gate.fixture)
  assert.equal(attendance.clubId, gate.clubId)
  assert.equal(attendance.attendance, gate.attendance)
  assert.equal(attendance.capacity, gate.capacity)
})
