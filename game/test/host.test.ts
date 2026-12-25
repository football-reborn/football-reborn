// The worker's host and client (runtime-design §11.2, §11.5): PRT-006…PRT-011 from host-rows.ts, the client against a host behind
// structured clones, as a worker's messages travel, and the next window day computed ahead (P6).
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { test } from 'node:test'
import zlib from 'node:zlib'

import { applyCommand, buildPackIndex, createCareer, defaultSize, eventViews, pendingDecisions, worldHash, type CloneId, type CoachListView, type Command, type EventView, type FriendliesView, type MatchRecordView, type Session, type WorldDrawView } from '@football-reborn/engine'

import { isSaveError } from '../src/persistence/envelope.ts'
import { MemoryStore } from '../src/persistence/memory-store.ts'
import { readSnapshot, type CareerPointer, type SnapshotRecord } from '../src/persistence/slots.ts'
import { EngineClient, EngineError, type WorkerPort } from '../src/worker/client.ts'
import { assertOutgoing } from '../src/worker/host.ts'
import type { Push, ResumedView, Response, SavedCareerView, WorldSizesView } from '../src/worker/protocol.ts'
import { FIXTURE_PIN, FIXTURE_RECORD, answer, fixtureHost, nextTurn, resultOf, syntheticPack } from './fixture.ts'
import { prt006, prt007, prt008, prt009, prt010, prt011, prt014, prt017, prt018, prt019, prt020, prt045, prt046, prt047, prt048, prt049, prt050, prt051 } from './host-rows.ts'
import { testCoach, testUser } from '../../packages/engine/test/synthetic-pack.ts'
import { OFFICIAL, OFFICIAL_CLUBS } from '../../packages/engine/test/generate-packs.ts'

test('PRT-006: new-career starts a session whose career view names the chosen club', prt006)
test('PRT-007: an engine rejection answers rejected with its code, and the world is unchanged', prt007)
test('PRT-008: a runtime pack failing checkRuntimePack makes pack-status answer a pack error', prt008)
test('PRT-009: every response and push of a scripted season passes assertViewShape', prt009)
test('PRT-010: simulate-to pushes one progress per matchday, honours cancel and answers other mutations busy', prt010)
test('PRT-011: an exception inside the engine pushes fault and reloads the career\'s last save, or discards the session with no store', prt011)
test('PRT-014: new-career passes the user coach and his first name to the engine', prt014)
test('PRT-017: New Career\'s requests answer the coaches, a first name and the world a seed draws, before any session', prt017)
test('PRT-018: the five followed-match commands run through the host, with minute-behind, minute-past-end and not-in-a-stop', prt018)
test('PRT-019: with a followed match open every other mutation is rejected match-open, and the journal replays it', prt019)
test('PRT-020: legend-career answers one legend from the one block that holds it, without provenance, and fetches no other block', prt020)
test('PRT-045: an exported career imports on an empty store and resumes with the same worldHash and league table', prt045)
test('PRT-046: importing beside existing careers leaves their pointers and snapshots byte-identical', prt046)
test('PRT-047: exporting a career whose current snapshot fails its checks gives the previous snapshot as stored', prt047)
test('PRT-048: importing the same file twice gives two careers', prt048)
test('PRT-049: export-career refuses an unknown id, saves the open career first, and leaves the store unchanged', prt049)
test('PRT-050: staging, dropping, refusing and importing, and a store failure that keeps the staging', prt050)
test('PRT-051: the new export and import requests refuse malformed shapes', prt051)

test('the client numbers its requests, settles each with its response and hands pushes to its listeners', async () => {
  const { host } = fixtureHost()
  const worker: WorkerPort = {
    onmessage: null,
    postMessage(message) {
      void host.handle(structuredClone(message)).then((r) => worker.onmessage?.({ data: structuredClone(r) }))
    },
  }
  host.onPush((p) => worker.onmessage?.({ data: structuredClone(p) }))
  const sent: unknown[] = []
  const post = worker.postMessage.bind(worker)
  worker.postMessage = (m) => { sent.push(m); post(m) }
  const client = new EngineClient(worker)
  const pushes: Push[] = []
  client.onPush((p) => pushes.push(p))

  assert.deepEqual(await client.request({ kind: 'session', body: { type: 'pack-status' } }), { pack: 'ready' })
  const clubId = syntheticPack().league.clubIds[4]
  const [career, refused] = await Promise.allSettled([
    client.request({ kind: 'session', body: { type: 'new-career', clubId, seed: 'client', coachId: testCoach(syntheticPack()) } }),
    client.request({ kind: 'command', body: { type: 'play-matchday' } }),
  ])
  assert.equal(career.status === 'fulfilled' && (career.value as { career: { userClubId: number } }).career.userClubId, clubId)
  assert.ok(refused.status === 'rejected' && refused.reason instanceof EngineError)
  assert.deepEqual(refused.status === 'rejected' && (refused.reason as EngineError).error, { code: 'rejected', reason: 'wrong-phase' })
  assert.deepEqual(sent.map((m) => (m as { id: number }).id), [1, 2, 3])
  assert.ok(pushes.some((p) => p.push === 'pack-progress'))
})

const AHEAD_CLUB = () => syntheticPack().league.clubIds[3]

/** The engine alone on `seed`: the career past the draft, `choices`, then `days` window days; its state and the last day's events.
 * Its career records the almanac the host's does (`world.almanac` is part of the world hash). */
function direct(seed: string, choices: Command[], days: number) {
  const s = createCareer(syntheticPack(), { seed, userClubId: AHEAD_CLUB(), ...testUser(syntheticPack()), almanac: FIXTURE_RECORD }) as Session
  for (const c of [{ type: 'auto-complete-draft' } as Command, ...choices]) assert.ok(applyCommand(s, c).ok, c.type)
  let events: EventView[] = []
  for (let d = 0; d < days; d++) {
    // AI clubs bid for the user's surplus clones from season 1; the user turns each bid down before the next window day
    for (const x of pendingDecisions(s)) if (x.kind === 'negotiation-reply') assert.ok(applyCommand(s, { type: 'walk-away', negotiationId: x.negotiationId }).ok)
    const r = applyCommand(s, { type: 'advance-window-day' })
    assert.ok(r.ok)
    events = eventViews(s, r.events)   // as the host reads them, each with the event before it
  }
  return [worldHash(s.world), s.version, s.journal.length, events]
}
const stateOf = (s: Session, events: EventView[]) => [worldHash(s.world), s.version, s.journal.length, events]

test('the next window day is computed while the user reads the current one, and equals applying it then', async () => {
  const h = fixtureHost()
  resultOf(await h.session({ type: 'new-career', clubId: AHEAD_CLUB(), seed: 'ahead', coachId: testCoach(syntheticPack()) }))
  resultOf(await h.command({ type: 'auto-complete-draft' }))
  let events: EventView[] = []
  for (let day = 1; day <= 5; day++) {
    // AI clubs bid for the user's surplus clones from season 1; the user turns each bid down before the next window day, and the
    // day is computed ahead from his answers
    for (const d of pendingDecisions(h.host.session()!)) if (d.kind === 'negotiation-reply') resultOf(await h.command({ type: 'walk-away', negotiationId: d.negotiationId }))
    await nextTurn()   // the user reads the day
    const reading = h.host.session()
    resultOf(await h.query({ type: 'standings' }))
    assert.equal((await h.command({ type: 'play-matchday' })).ok, false, 'a rejected command changes no input')
    events = resultOf<{ events: EventView[] }>(await h.command({ type: 'advance-window-day' })).events
    assert.notEqual(h.host.session(), reading, `day ${day}: the day computed ahead was taken`)
  }
  assert.deepEqual(stateOf(h.host.session()!, events), direct('ahead', [], 5))
})

test("a choice of the user's on a window day makes the next day computed again from it", async () => {
  const h = fixtureHost()
  resultOf(await h.session({ type: 'new-career', clubId: AHEAD_CLUB(), seed: 'ahead-choice', coachId: testCoach(syntheticPack()) }))
  resultOf(await h.command({ type: 'auto-complete-draft' }))
  await nextTurn()
  const free = Object.values(h.host.session()!.world.clones).find((c) => c.clubId === null)!.id as CloneId
  const choice: Command = { type: 'open-negotiation', cloneId: free, wageK: 40, years: 2 }
  resultOf(await h.command(choice))
  await nextTurn()
  const reading = h.host.session()
  const events = resultOf<{ events: EventView[] }>(await h.command({ type: 'advance-window-day' })).events
  assert.notEqual(h.host.session(), reading)
  assert.deepEqual(stateOf(h.host.session()!, events), direct('ahead-choice', [choice], 1))

  // A day asked for before the worker had a turn to compute it is applied then, with the same result.
  const g = fixtureHost()
  resultOf(await g.session({ type: 'new-career', clubId: AHEAD_CLUB(), seed: 'ahead-choice', coachId: testCoach(syntheticPack()) }))
  resultOf(await g.command({ type: 'auto-complete-draft' }))
  resultOf(await g.command(choice))
  const now = g.host.session()
  const same = resultOf<{ events: EventView[] }>(await g.command({ type: 'advance-window-day' })).events
  assert.equal(g.host.session(), now)
  assert.deepEqual(stateOf(g.host.session()!, same), direct('ahead-choice', [choice], 1))
})

test('end-career drops the career and its window day computed ahead; the next career is the one a fresh host makes', async () => {
  const coachId = testCoach(syntheticPack())
  const h = fixtureHost()
  resultOf(await h.session({ type: 'new-career', clubId: AHEAD_CLUB(), seed: 'restart-old', coachId }))
  resultOf(await h.command({ type: 'auto-complete-draft' }))
  await nextTurn()   // the next window day computed ahead
  assert.deepEqual(resultOf(await h.session({ type: 'end-career' })), { ended: true })
  assert.equal(h.host.session(), null)
  const after = await h.command({ type: 'advance-window-day' })
  assert.equal(after.ok ? 'ok' : after.error.reason, 'no-session')
  const fresh = fixtureHost()
  const body = { type: 'new-career', clubId: AHEAD_CLUB(), seed: 'restart-new', coachId } as const
  assert.deepEqual(resultOf(await h.session(body)), resultOf(await fresh.session(body)))
  for (const host of [h, fresh]) resultOf(await host.command({ type: 'auto-complete-draft' }))
  await nextTurn()
  assert.deepEqual(resultOf(await h.command({ type: 'advance-window-day' })), resultOf(await fresh.command({ type: 'advance-window-day' })))
  assert.equal(worldHash(h.host.session()!.world), worldHash(fresh.host.session()!.world))
})

test('world-sizes answers the six sizes of the almanac in force, use-size sets one, and the draw and the career take it (WM-248)', async () => {
  const official = buildPackIndex(OFFICIAL, 'g42b-official')
  const h = fixtureHost({ loadPack: async () => official, loadClubs: async () => OFFICIAL_CLUBS })
  const sizes = resultOf<WorldSizesView>(await h.session({ type: 'world-sizes' }))
  assert.deepEqual(sizes.sizes.map((r) => `${r.leagues}${r.secunda ? 's' : ''}`), ['2', '3', '4', '2s', '3s', '4s'])
  assert.deepEqual(sizes.suggested, defaultSize(OFFICIAL))
  assert.deepEqual(sizes.chosen, sizes.suggested)
  assert.deepEqual(sizes.areas.map((a) => a.clubs), [50, 50, 50, 50])
  // a preview of other regions leaves the size in force as it was
  const preview = resultOf<WorldSizesView>(await h.session({ type: 'world-sizes', size: { areas: [1, 3], secunda: false } }))
  assert.deepEqual(preview.sizes.find((r) => r.leagues === 2 && !r.secunda)!.areas, [1, 3])
  assert.deepEqual(preview.chosen, sizes.chosen)
  // three leagues without Liga Secunda: the draw and the career take the size, with what the almanac lacks generated
  const three = { areas: [0, 1, 2], secunda: false }
  const set = resultOf<WorldSizesView>(await h.session({ type: 'use-size', size: three }))
  assert.deepEqual(set.chosen, three)
  const row = set.sizes.find((r) => r.leagues === 3 && !r.secunda)!
  const draw = resultOf<WorldDrawView>(await h.session({ type: 'world-draw', seed: 'g42b-host' }))
  assert.deepEqual(draw.leagues.map((l) => l.area), [0, 1, 2])
  assert.ok(draw.leagues.every((l) => l.divisions.length === 1 && l.divisions[0].clubs.length === 20))
  const coaches = resultOf<CoachListView>(await h.session({ type: 'coaches', seed: 'g42b-host' }))
  assert.equal(coaches.coaches.length, OFFICIAL.coaches.length + row.coaches.generated)
  const career = await h.session({ type: 'new-career', clubId: draw.suggested, seed: 'g42b-host', coachId: coaches.coaches[0].coachId, league: 0 })
  const view = resultOf<{ career: { areas: number[]; secunda: boolean } }>(career).career
  assert.deepEqual(view.areas, [0, 1, 2])
  assert.equal(view.secunda, false)
  for (const r of h.responses) assertOutgoing(r)
})

// runtime-design §13.4: one save per career, written after each command that moves the calendar and taken before the next mutation
// or once the answer's queries are served, never holding the answer.
const SAVE_CLUB = () => syntheticPack().league.clubIds[4]
const NO_AHEAD = () => new Promise<void>(() => {})
const errorOf = (r: Response) => (r.ok ? 'ok' : `${r.error.code}/${r.error.reason}`)
const writes = (store: MemoryStore) => ((store.data.counters.get('snapshot') as number | undefined) ?? 1) - 1
const pointerOf = (store: MemoryStore, id: string) => store.data.careers.get(id) as CareerPointer

async function savedCareer(store: MemoryStore, seed: string) {
  let clock = 0
  const h = fixtureHost({ store, beforeLookAhead: NO_AHEAD, now: () => new Date(Date.UTC(2026, 11, 10, 9) + 60_000 * ++clock).toISOString() })
  resultOf(await h.session({ type: 'new-career', clubId: SAVE_CLUB(), seed, coachId: testCoach(syntheticPack()) }))
  resultOf(await h.command({ type: 'auto-complete-draft' }))
  return h
}

test('a command that moves the calendar is saved before the next mutation or after the answer\'s queries, one that does not is not saved', async () => {
  const store = new MemoryStore()
  const h = await savedCareer(store, 'save-steps')
  await h.host.saved()
  assert.equal(writes(store), 1, 'the new career, taken as auto-complete-draft started')
  const day1 = worldHash(h.host.session()!.world)
  const w = h.host.session()!.world, own = Object.values(w.clones).find((c) => c.clubId === w.userClubId)!
  resultOf(await h.command({ type: 'set-listed', cloneId: own.id, listed: true }))   // the calendar stays
  await h.host.saved()
  assert.equal(writes(store), 2, 'day 1, taken as set-listed started')
  resultOf(await h.command({ type: 'set-listed', cloneId: own.id, listed: false }))
  resultOf(await h.command({ type: 'set-listed', cloneId: own.id, listed: true }))
  await h.host.saved()
  assert.equal(writes(store), 2, 'no save for a command that leaves the calendar')
  resultOf(await h.command({ type: 'advance-window-day' }))
  await h.host.saved()
  assert.equal(writes(store), 2, 'day 2 waits for the answer\'s queries or the next mutation')
  assert.deepEqual(resultOf(await h.session({ type: 'save' })), { saved: true })
  assert.equal(writes(store), 3)
  const [id] = [...store.data.careers.keys()] as string[]
  const p = pointerOf(store, id)
  const previous = await readSnapshot(store, p.previous!), current = await readSnapshot(store, p.current!)
  assert.ok(!isSaveError(previous) && !isSaveError(current))
  assert.equal(worldHash(previous.world), day1)
  assert.equal(worldHash(current.world), worldHash(h.host.session()!.world))
  assert.equal(current.world.clones[own.id].listed, true)
  assert.deepEqual([current.envelope.meta.season, current.envelope.meta.phase, current.envelope.meta.matchday], [1, 'summer-window', 0])
  assert.equal(store.data.snapshots.size, 2, 'the save two back pruned')

  const later = new MemoryStore(), g = fixtureHost({ store: later })   // beforeLookAhead: the next turn
  resultOf(await g.session({ type: 'new-career', clubId: SAVE_CLUB(), seed: 'save-later', coachId: testCoach(syntheticPack()) }))
  resultOf(await g.command({ type: 'auto-complete-draft' }))
  await nextTurn()
  await g.host.saved()
  assert.equal(writes(later), 2, 'day 1 taken once the queries were served, with no request after it')
})

test('list-careers lists each saved career by its meta, the last saved first; resume-career opens it on a fresh host', async () => {
  const store = new MemoryStore()
  const a = await savedCareer(store, 'save-a')
  resultOf(await a.session({ type: 'save' }))
  // a career whose summer draws no bid in its first days, which would hold the next day (save-c, the first after save-a whose first
  // three days move with WM-24's fewest-Awkward elevens; save-h's day 1 now draws one)
  const b = await savedCareer(store, 'save-c')
  await b.host.saved()   // the draft's save written, so day 1 is taken as the next move starts rather than marked
  resultOf(await b.command({ type: 'advance-window-day' }))
  resultOf(await b.session({ type: 'save' }))
  const fresh = fixtureHost({ store, beforeLookAhead: NO_AHEAD })
  const { careers } = resultOf<{ careers: SavedCareerView[] }>(await fresh.session({ type: 'list-careers' }))
  assert.deepEqual(careers.map((c) => [c.careerId, c.clubId, c.season, c.phase]), [
    ['career-2', SAVE_CLUB(), 1, 'summer-window'], ['career-1', SAVE_CLUB(), 1, 'summer-window'],
  ], 'b saved last')
  assert.ok(careers[0].savedAt > careers[1].savedAt)
  assert.ok(careers.every((c) => c.coach !== null && /^[A-Z]{3}$/.test(c.coach.dnaCode) && c.clubName))
  const bId = 'career-2'
  const r = resultOf<{ resumed: ResumedView }>(await fresh.session({ type: 'resume-career', careerId: bId }))
  assert.deepEqual(r.resumed, {
    careerId: bId, fellBack: false, almanac: FIXTURE_RECORD, bank: { kind: 'official', name: FIXTURE_PIN.name, version: FIXTURE_PIN.version ?? null },
    start: { seed: 'save-c', coachId: testCoach(syntheticPack()), clubId: SAVE_CLUB(), firstName: null, league: null, redraws: null },
  })
  assert.equal(worldHash(fresh.host.session()!.world), worldHash(b.host.session()!.world))
  for (const h of [b, fresh]) resultOf(await h.command({ type: 'advance-window-day' }))
  assert.equal(worldHash(fresh.host.session()!.world), worldHash(b.host.session()!.world), 'the next day plays as on the first host')
  resultOf(await fresh.session({ type: 'save' }))
  assert.equal(writes(store), 6, 'the resumed career saves on its own id')
  assert.equal(store.data.careers.size, 2)
})

// the user's club's match reports are packed after each date (and each simulation step), kept across save/resume and the next
// dates, and dropped at the first season change; another club's match has none, and a malformed or oversized entry is dropped.
test('the user\'s matches keep their match-record across dates, save/resume and simulation, until the season changes', async () => {
  const store = new MemoryStore()
  const h = fixtureHost({ store, beforeLookAhead: NO_AHEAD })
  // the test's own seed g214, both sessions' boards keeping the user (boardKeepsUser): a sacked user's job offers stop the run
  resultOf(await h.session({ type: 'new-career', clubId: SAVE_CLUB(), seed: 'g214', coachId: testCoach(syntheticPack()) }))
  resultOf(await h.command({ type: 'auto-complete-draft' }))
  for (let n = 0; n < 100; n++) {
    const s = h.host.session()!
    if (s.world.phase.kind === 'matchday') break
    for (const d of pendingDecisions(s)) resultOf(await h.command(answer(d)))
    resultOf(await h.command({ type: 'advance-window-day' }))
  }
  assert.deepEqual(h.host.session()!.world.phase, { kind: 'matchday', next: 1 })
  h.host.session()!.boardKeepsUser = true
  const user = h.host.session()!.world.userClubId!
  const division = h.host.session()!.world.divisions.findIndex((d) => d.clubIds.includes(user))
  type Day = { fixtures: { fixture: number; homeId: number; awayId: number; report: boolean }[] }
  const ownFixture = async (host: typeof h, md: number): Promise<number> => {
    const day = resultOf<Day>(await host.query({ type: 'matchday-result', division, matchday: md }))
    const own = day.fixtures.find((f) => f.homeId === user || f.awayId === user)
    assert.ok(own && own.report, `matchday ${md}: the user's fixture opens its report`)
    return own.fixture
  }
  const fixtures: Record<number, number> = {}, views: Record<number, unknown> = {}
  for (const md of [1, 2, 3]) {
    assert.deepEqual(h.host.session()!.world.phase, { kind: 'matchday', next: md })
    resultOf(await h.command({ type: 'play-matchday' }))
    fixtures[md] = await ownFixture(h, md)
    const view = resultOf<{ kind: string }>(await h.query({ type: 'match-record', competition: division, fixture: fixtures[md] }))
    assert.equal(view.kind, 'match-record')
    views[md] = view
  }
  // after the third matchday all three answer with the same view, the first two from the kept reports
  for (const md of [1, 2, 3]) {
    const view = resultOf(await h.query({ type: 'match-record', competition: division, fixture: fixtures[md] }))
    assert.deepEqual(JSON.parse(JSON.stringify(view)), JSON.parse(JSON.stringify(views[md])), `matchday ${md} after matchday 3`)
  }
  const day1 = resultOf<Day>(await h.query({ type: 'matchday-result', division, matchday: 1 }))
  const other = day1.fixtures.find((f) => f.homeId !== user && f.awayId !== user)!
  assert.equal(errorOf(await h.query({ type: 'match-record', competition: division, fixture: other.fixture })), 'rejected/no-record')
  // the save keeps the reports, and a fresh host resumes them
  assert.deepEqual(resultOf(await h.session({ type: 'save' })), { saved: true })
  const [careerId] = [...store.data.careers.keys()] as string[]
  const fresh = fixtureHost({ store, beforeLookAhead: NO_AHEAD })
  resultOf(await fresh.session({ type: 'resume-career', careerId: careerId! }))
  assert.equal(fresh.host.session()!.reports?.length, 3)
  for (const md of [1, 2, 3]) {
    const view = resultOf(await fresh.query({ type: 'match-record', competition: division, fixture: fixtures[md] }))
    assert.deepEqual(JSON.parse(JSON.stringify(view)), JSON.parse(JSON.stringify(views[md])), `matchday ${md} after resume`)
  }
  // malformed, oversized and wrongly shaped reports are dropped when read
  const s = fresh.host.session()!
  s.boardKeepsUser = true
  const bad = [
    Buffer.from('not gzip').toString('base64'),
    Buffer.from(zlib.gzipSync(Buffer.from('{'))).toString('base64'),
    Buffer.from(zlib.gzipSync(Buffer.from(JSON.stringify({ kind: 'match-record' })))).toString('base64'),
    Buffer.from(zlib.gzipSync(Buffer.alloc(4 * 1024 * 1024 + 1, 65))).toString('base64'),
  ]
  for (const data of bad) {
    const at = s.reports!.findIndex((r) => r.competition === division && r.fixture === fixtures[1])
    if (at >= 0) s.reports!.splice(at, 1)
    s.reports!.push({ season: s.world.season, competition: division, fixture: fixtures[1], data })
    assert.equal(errorOf(await fresh.query({ type: 'match-record', competition: division, fixture: fixtures[1] })), 'rejected/no-record')
    assert.equal(s.reports!.some((r) => r.competition === division && r.fixture === fixtures[1]), false, 'the bad entry is dropped')
  }
  // the simulation packs each matchday; the season change drops them all
  for (;;) {
    const r = resultOf<{ stop: string }>(await fresh.session({ type: 'simulate-to', target: 'season-end' }))
    if (r.stop === 'target-reached') break
    assert.equal(r.stop, 'decision')
    for (const d of pendingDecisions(fresh.host.session()!)) resultOf(await fresh.command(answer(d)))
  }
  await fresh.host.saved()
  assert.ok((fresh.host.session()!.reports?.length ?? 0) > 3, 'the simulation packed the matchdays')
  assert.deepEqual(fresh.host.session()!.world.phase, { kind: 'season-end', stage: { name: 'summary' } })
  resultOf(await fresh.command({ type: 'continue' }))
  for (let n = 0; n < 200; n++) {
    const now = fresh.host.session()!
    if (now.world.season === 2 && now.world.phase.kind === 'summer-window') break
    const decisions = pendingDecisions(now)
    if (decisions.length) { for (const d of decisions) resultOf(await fresh.command(answer(d))); continue }
    const phase = now.world.phase
    assert.equal(phase.kind, 'season-end')
    resultOf(await fresh.command({ type: phase.stage.name === 'summary' ? 'continue' : 'auto-draft-youth' }))
  }
  const changed = fresh.host.session()!
  assert.equal(changed.world.season, 2)
  assert.equal(changed.reports?.length ?? 0, 0, 'the season change dropped the reports')
  assert.equal(errorOf(await fresh.query({ type: 'match-record', competition: division, fixture: fixtures[2] })), 'rejected/no-record')
})

// a friendly of the user's club records its match report however it is played (followed, Result only, or passed by the day's
// advance), so the host packs it into the save's reports and it opens all season, as his league fixtures do.
test('a friendly of the user\'s club played with Result only or passed by the day\'s advance keeps its match-record across days, save and resume', async () => {
  const store = new MemoryStore(), official = buildPackIndex(OFFICIAL, 'g266-official')
  const deps = { store, beforeLookAhead: NO_AHEAD, loadPack: async () => official, loadClubs: async () => OFFICIAL_CLUBS }
  const h = fixtureHost(deps)
  const sizes = resultOf<WorldSizesView>(await h.session({ type: 'world-sizes' }))
  const two = sizes.suggested.areas.length >= 2 ? sizes.suggested
    : { areas: sizes.sizes.find((r) => r.leagues >= 2)!.areas, secunda: false }
  resultOf(await h.session({ type: 'use-size', size: two }))
  const draw = resultOf<WorldDrawView>(await h.session({ type: 'world-draw', seed: 'g266' }))
  const coaches = resultOf<CoachListView>(await h.session({ type: 'coaches', seed: 'g266' }))
  resultOf(await h.session({ type: 'new-career', clubId: draw.suggested, seed: 'g266', coachId: coaches.coaches[0].coachId, league: 0 }))
  resultOf(await h.command({ type: 'auto-complete-draft' }))
  const user = h.host.session()!.world.userClubId!
  const friendlies = h.host.session()!.world.seasonState.friendlies ?? []
  const own = (day: number) => friendlies.map((f, index) => ({ f, index })).find(({ f }) => f.day === day && (f.homeId === user || f.awayId === user))
  assert.ok(own(5) && own(9), 'the user\'s club plays friendlies on window days 5 and 9')
  const dayOf = () => {
    const phase = h.host.session()!.world.phase
    return phase.kind === 'summer-window' ? phase.day : 0
  }
  const advanceTo = async (day: number) => {
    while (dayOf() < day) {
      for (const d of pendingDecisions(h.host.session()!)) resultOf(await h.command(answer(d)))
      resultOf(await h.command({ type: 'advance-window-day' }))
    }
    assert.equal(dayOf(), day)
  }
  await advanceTo(5)
  resultOf(await h.command({ type: 'play-friendly' }))   // day 5's friendly by Result only
  await advanceTo(10)   // day 9's friendly passed by the day's advance
  await h.host.saved()
  const userFriendlies = resultOf<FriendliesView>(await h.query({ type: 'friendlies', clubId: user }))
  const rows = [5, 9].map((day) => {
    const row = userFriendlies.rows.find((r) => r.day === day)
    assert.ok(row, `the user's day-${day} friendly`)
    assert.equal(row.report, true, `day ${day}: its report opens`)
    return row
  })
  const views: Record<number, MatchRecordView> = {}
  for (const row of rows) {
    const view = resultOf<MatchRecordView>(await h.query({ type: 'match-record', competition: 14, fixture: row.index }))
    assert.equal(view.kind, 'match-record', `day ${row.day}: a match-record`)
    assert.deepEqual([view.result.homeGoals, view.result.awayGoals], [row.homeGoals, row.awayGoals], `day ${row.day}: the row's goals`)
    assert.ok(view.record.events.length > 0 && view.record.events.some((e) => e.minute <= 1), `day ${row.day}: events from minute 1 or earlier`)
    views[row.day] = view
  }
  const s = h.host.session()!
  for (const row of rows) {
    assert.ok(s.reports?.some((r) => r.season === s.world.season && r.competition === 14 && r.fixture === row.index), `day ${row.day}: packed into reports`)
  }
  const other = friendlies.map((f, index) => ({ f, index })).find(({ f }) => f.day === 9 && f.homeId !== user && f.awayId !== user)
  assert.ok(other, 'another club\'s friendly on day 9')
  assert.equal(errorOf(await h.query({ type: 'match-record', competition: 14, fixture: other.index })), 'rejected/no-record', 'another club\'s friendly keeps no report')
  assert.deepEqual(resultOf(await h.session({ type: 'save' })), { saved: true })
  const [careerId] = [...store.data.careers.keys()] as string[]
  const fresh = fixtureHost(deps)
  resultOf(await fresh.session({ type: 'resume-career', careerId: careerId! }))
  for (const row of rows) {
    const view = resultOf(await fresh.query({ type: 'match-record', competition: 14, fixture: row.index }))
    assert.deepEqual(JSON.parse(JSON.stringify(view)), JSON.parse(JSON.stringify(views[row.day])), `day ${row.day}: after resume`)
  }
  const resumed = resultOf<FriendliesView>(await fresh.query({ type: 'friendlies', clubId: user }))
  for (const day of [5, 9]) assert.equal(resumed.rows.find((r) => r.day === day)?.report, true, `day ${day}: reports true after resume`)
})

test('a career of three leagues on generated players saves its size and what was generated, and resumes on the same pack', async () => {
  const store = new MemoryStore(), official = buildPackIndex(OFFICIAL, 'g42b-official')
  const deps = { store, beforeLookAhead: NO_AHEAD, loadPack: async () => official, loadClubs: async () => OFFICIAL_CLUBS }
  const h = fixtureHost(deps)
  const three = { areas: [1, 2, 3], secunda: false }
  const row = resultOf<WorldSizesView>(await h.session({ type: 'use-size', size: three })).sizes.find((r) => r.leagues === 3 && !r.secunda)!
  assert.ok(row.players.generated > 0, 'the official test pack lacks players for three leagues')
  const draw = resultOf<WorldDrawView>(await h.session({ type: 'world-draw', seed: 'g42b-save' }))
  const coaches = resultOf<CoachListView>(await h.session({ type: 'coaches', seed: 'g42b-save' }))
  resultOf(await h.session({ type: 'new-career', clubId: draw.suggested, seed: 'g42b-save', coachId: coaches.coaches[0].coachId, league: 0 }))
  resultOf(await h.command({ type: 'auto-complete-draft' }))
  assert.deepEqual(resultOf(await h.session({ type: 'save' })), { saved: true })
  const fresh = fixtureHost(deps)
  const r = resultOf<{ resumed: ResumedView; career: { areas: number[]; secunda: boolean } }>(await fresh.session({ type: 'resume-career', careerId: 'career-1' }))
  assert.deepEqual(r.resumed, {
    careerId: 'career-1', fellBack: false, almanac: FIXTURE_RECORD, bank: { kind: 'official', name: FIXTURE_PIN.name, version: FIXTURE_PIN.version ?? null },
    start: { seed: 'g42b-save', coachId: coaches.coaches[0].coachId, clubId: draw.suggested, firstName: null, league: 0, redraws: null },
  })
  assert.deepEqual([r.career.areas, r.career.secunda], [[1, 2, 3], false])
  // New Career's views are read again on the resumed career's seed: they draw its world of three leagues
  assert.deepEqual(resultOf<WorldDrawView>(await fresh.session({ type: 'world-draw', seed: 'g42b-save' })), draw, 'the draw of the resumed career')
  assert.deepEqual(resultOf<CoachListView>(await fresh.session({ type: 'coaches', seed: 'g42b-save' })), coaches, 'the coaches of the resumed career')
  assert.ok(h.host.session()!.world.almanac, 'the career records its almanac')
  assert.deepEqual(fresh.host.session()!.world.almanac, h.host.session()!.world.almanac, 'the career keeps the almanac it was played on')
  assert.equal(fresh.host.session()!.pack.fingerprint, h.host.session()!.pack.fingerprint)
  assert.equal(worldHash(fresh.host.session()!.world), worldHash(h.host.session()!.world))
  for (const x of [h, fresh]) resultOf(await x.command({ type: 'advance-window-day' }))
  assert.equal(worldHash(fresh.host.session()!.world), worldHash(h.host.session()!.world), 'the next day plays as on the first host')
  // a generated player the pack's checks refuse: the save does not open
  const pointer = pointerOf(store, 'career-1')
  for (const key of [pointer.current, pointer.previous].filter((k): k is string => typeof k === 'string')) {
    const rec = store.data.snapshots.get(key) as SnapshotRecord
    const env = JSON.parse(zlib.gunzipSync(rec.bytes).toString('utf8'))
    assert.deepEqual(env.career.size, three)
    assert.equal(env.career.generated.seed, 'g42b-save')
    assert.ok(env.career.generated.players.length >= row.players.generated)
    env.career.generated.players[0].role = 'Q'
    rec.bytes = new Uint8Array(zlib.gzipSync(JSON.stringify(env)))
    Object.assign(rec, { size: rec.bytes.length, sha256: crypto.createHash('sha256').update(rec.bytes).digest('hex') })
  }
  assert.equal(errorOf(await fixtureHost(deps).session({ type: 'resume-career', careerId: 'career-1' })), 'save/format')
})

test('a garbled current save resumes from the previous one; with both garbled resume-career answers save/garbled', async () => {
  const store = new MemoryStore()
  const h = await savedCareer(store, 'save-garbled')
  resultOf(await h.command({ type: 'advance-window-day' }))
  resultOf(await h.session({ type: 'save' }))
  const [id] = [...store.data.careers.keys()] as string[]
  const p = pointerOf(store, id)
  const flip = (key: string) => { const rec = store.data.snapshots.get(key) as SnapshotRecord; rec.bytes[rec.bytes.length >> 1] ^= 0xff }
  flip(p.current!)
  const fresh = fixtureHost({ store, beforeLookAhead: NO_AHEAD })
  assert.equal(resultOf<{ resumed: ResumedView }>(await fresh.session({ type: 'resume-career', careerId: id })).resumed.fellBack, true)
  flip(p.previous!)
  assert.equal(errorOf(await fixtureHost({ store }).session({ type: 'resume-career', careerId: id })), 'save/garbled')
})

test('to-start saves and drops the career; delete-career removes its save; end-career deletes the held career\'s save', async () => {
  const store = new MemoryStore()
  const h = await savedCareer(store, 'save-start')
  await h.host.saved()   // as above
  resultOf(await h.command({ type: 'advance-window-day' }))
  await h.host.saved()
  const before = writes(store)
  assert.deepEqual(resultOf(await h.session({ type: 'to-start' })), { saved: true })
  assert.equal(writes(store), before + 1, 'one save: the pending one gave way to it')
  assert.equal(h.host.session(), null)
  assert.equal(errorOf(await h.command({ type: 'advance-window-day' })), 'rejected/no-session')
  const [id] = [...store.data.careers.keys()] as string[]
  resultOf(await h.session({ type: 'resume-career', careerId: id }))
  assert.deepEqual(resultOf(await h.session({ type: 'delete-career', careerId: id })), { deleted: true })
  assert.equal(h.host.session(), null, 'the held career deleted is dropped')
  assert.deepEqual([store.data.careers.size, store.data.snapshots.size], [0, 0])
  assert.equal(errorOf(await h.session({ type: 'resume-career', careerId: id })), 'rejected/unknown-career')
  assert.equal(errorOf(await h.session({ type: 'delete-career', careerId: 'career-99' })), 'rejected/unknown-career')

  const e = await savedCareer(store, 'save-end')
  await e.host.saved()
  assert.equal(store.data.careers.size, 1)
  assert.deepEqual(resultOf(await e.session({ type: 'end-career' })), { ended: true })
  assert.deepEqual([store.data.careers.size, store.data.snapshots.size], [0, 0])
  assert.deepEqual(resultOf(await e.session({ type: 'save' })), { saved: false })
  assert.deepEqual(resultOf(await fixtureHost().session({ type: 'list-careers' })), { careers: [] }, 'a host with no store lists none')
})

test('moves made while a save is written are saved once when it ends; a career that has not moved is not written again', async () => {
  const store = new MemoryStore()
  const gate: { release: (() => void) | null } = { release: null }
  const slow = { ...store, put: async (s: never, k: string, v: unknown) => { if (s === 'snapshots') await new Promise<void>((r) => { gate.release = r }); return store.put(s, k, v) } }
  Object.setPrototypeOf(slow, Object.getPrototypeOf(store))
  const h = fixtureHost({ store: slow as unknown as MemoryStore, beforeLookAhead: () => Promise.resolve() })
  resultOf(await h.session({ type: 'new-career', clubId: SAVE_CLUB(), seed: 'save-c', coachId: testCoach(syntheticPack()) }))
  resultOf(await h.command({ type: 'auto-complete-draft' }))   // the draft's save is taken and held at its write
  let moves = 0
  for (let i = 0; i < 3; i++) {
    const r = await h.command({ type: 'advance-window-day' })
    if (!r.ok) break   // a decision stops the days
    moves++
    await nextTurn()
  }
  assert.ok(moves >= 2, `${moves} days moved during the write`)
  const release = async () => {
    while (!gate.release) await nextTurn()
    const r = gate.release
    gate.release = null
    r()
  }
  await release()
  await release()   // the one save of the days, taken as the held save ended
  await h.host.saved()
  assert.equal(writes(store), 2, 'the draft and one save of the days moved during its write')
  const [id] = [...store.data.careers.keys()] as string[]
  const current = await readSnapshot(store, pointerOf(store, id).current!)
  assert.ok(!isSaveError(current))
  assert.equal(worldHash(current.world), worldHash(h.host.session()!.world), 'the save holds the last of the days')
  assert.deepEqual(resultOf(await h.session({ type: 'save' })), { saved: true })
  assert.equal(writes(store), 2, 'nothing moved since: nothing written')
  const { careers } = resultOf<{ careers: SavedCareerView[] }>(await h.session({ type: 'list-careers' }))
  assert.deepEqual(careers.map((c) => [c.careerId, c.bank]), [[id, { kind: 'official', name: FIXTURE_PIN.name, version: FIXTURE_PIN.version ?? null }]])
})
