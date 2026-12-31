// The host's behaviour rows PRT-006…PRT-011, PRT-014 and PRT-017 (runtime-design §11.5) PRT-018, PRT-019 and PRT-020, run by
// host.test.ts and specs/adapters/protocol.ts.
import assert from 'node:assert/strict'
import { gzipSync } from 'node:zlib'

import { careerWorld, pendingDecisions, replay, userCoachFirstName, userManagerFor, worldHash, type CareerView, type CoachListView, type ManagerNameView, type Session, type WorldDrawView } from '@football-reborn/engine'

import { decodeEnvelope, isSaveError } from '../src/persistence/envelope.ts'
import { MemoryStore } from '../src/persistence/memory-store.ts'
import type { CareerPointer, SnapshotRecord } from '../src/persistence/slots.ts'
import { createAlmanacLoader } from '../src/worker/almanac-loader.ts'
import { assertOutgoing } from '../src/worker/host.ts'
import { loadPack } from '../src/worker/pack-loader.ts'
import { decodeRequest } from '../src/worker/decode.ts'
import type { LegendCareerView, Push, Response, SavedCareerView } from '../src/worker/protocol.ts'
import { syntheticRuntimePack, testCoach } from '../../packages/engine/test/synthetic-pack.ts'
import { FIXTURE_RECORD, answer, fixtureHost, fourAreaPack, nextTurn, resultOf, syntheticPack } from './fixture.ts'

const errorOf = (r: Response) => (r.ok ? 'ok' : `${r.error.code}/${r.error.reason}`)
const club = () => syntheticPack().league.clubIds[2]
const coach = () => testCoach(syntheticPack())
const fingerprint = (s: Session) => [worldHash(s.world), s.journal.length, s.version]

/** A host whose career is past the draft, on summer-window day 1. */
async function inWindow(seed: string) {
  const h = fixtureHost()
  resultOf(await h.session({ type: 'new-career', clubId: club(), seed, coachId: coach() }))
  resultOf(await h.command({ type: 'auto-complete-draft' }))
  return h
}

export async function prt006(): Promise<void> {
  const h = fixtureHost()
  const r = resultOf<{ events: unknown[]; career: CareerView }>(await h.session({ type: 'new-career', clubId: club(), seed: 'prt-006', coachId: coach() }))
  assert.equal(r.career.kind, 'career')
  assert.equal(r.career.userClubId, club())
  assert.equal(r.career.phase.name, 'draft')
  assert.equal(h.host.session()!.world.seed, 'prt-006')
  resultOf(await h.session({ type: 'new-career', clubId: club(), seed: null, coachId: coach() }))
  assert.equal(h.host.session()!.world.seed, 'random-seed')
  assert.equal(errorOf(await h.session({ type: 'new-career', clubId: 999_999, seed: 'x', coachId: coach() })), 'rejected/unknown-club')
}

export async function prt007(): Promise<void> {
  const h = fixtureHost()
  resultOf(await h.session({ type: 'new-career', clubId: club(), seed: 'prt-007', coachId: coach() }))
  const s = h.host.session()!, before = fingerprint(s)
  assert.equal(errorOf(await h.command({ type: 'play-matchday' })), 'rejected/wrong-phase')
  const pick = await h.command({ type: 'draft-pick', cloneId: 999_999 as never })
  assert.equal(errorOf(pick), 'rejected/not-in-round')
  assert.deepEqual(!pick.ok && pick.error.details, { cloneId: 999_999 })
  assert.equal(errorOf(await h.query({ type: 'squad', clubId: 999_999 })), 'rejected/unknown-club')
  assert.deepEqual(fingerprint(s), before)
  assert.equal(errorOf(await fixtureHost().command({ type: 'play-matchday' })), 'rejected/no-session')
}

const dataUrl = (bytes: Uint8Array) => `data:application/gzip;base64,${Buffer.from(bytes).toString('base64')}`

export async function prt008(): Promise<void> {
  const bad = { ...syntheticRuntimePack(), runtimeVersion: 5 }
  let loads = 0
  const h = fixtureHost({ loadPack: (onProgress) => { loads++; return loadPack(dataUrl(gzipSync(JSON.stringify(bad))), onProgress) } })
  const r = await h.session({ type: 'pack-status' })
  assert.equal(errorOf(r), 'pack/invalid')
  assert.deepEqual(!r.ok && (r.error.details?.problems as { code: string }[]).map((p) => p.code), ['schema-version'])
  assert.equal(errorOf(await h.session({ type: 'new-career', clubId: club(), seed: 'prt-008', coachId: coach() })), 'pack/invalid')
  assert.equal(loads, 1, 'a failed load stays failed')
  assert.equal(h.host.session(), null)

  const garbled = fixtureHost({ loadPack: (onProgress) => loadPack(dataUrl(new TextEncoder().encode('not gzip')), onProgress) })
  assert.equal(errorOf(await garbled.session({ type: 'pack-status' })), 'pack/unreadable')

  const good = fixtureHost({ loadPack: (onProgress) => loadPack(dataUrl(gzipSync(JSON.stringify(syntheticRuntimePack()))), onProgress) })
  assert.deepEqual(resultOf(await good.session({ type: 'pack-status' })), { pack: 'ready' })
  assert.deepEqual(good.pushes.filter((p) => p.push === 'pack-progress' && p.done).map((p) => p.push === 'pack-progress' && p.stage), ['fetch', 'decompress', 'parse', 'index'])
  resultOf(await good.session({ type: 'new-career', clubId: club(), seed: 'prt-008', coachId: coach() }))

  // a server that decodes the .gz itself (Content-Encoding: gzip) hands over the JSON, which loads the same pack
  const plain = fixtureHost({ loadPack: (onProgress) => loadPack(dataUrl(new TextEncoder().encode(JSON.stringify(syntheticRuntimePack()))), onProgress) })
  assert.deepEqual(resultOf(await plain.session({ type: 'pack-status' })), { pack: 'ready' })
}

/** Every query type, with ids taken from the career. */
async function allQueries(h: ReturnType<typeof fixtureHost>): Promise<void> {
  const user = h.host.session()!.world.userClubId!
  const squad = resultOf<{ rows: { cloneId: number }[] }>(await h.query({ type: 'squad', clubId: user, sort: { key: 'age', dir: 'asc' } }))
  for (const body of [
    { type: 'clubs' }, { type: 'draft' }, { type: 'draft-picks' }, { type: 'career' }, { type: 'clone', cloneId: squad.rows[0].cloneId }, { type: 'lineup' },
    { type: 'slot-candidates', slotIndex: 0 }, { type: 'standings' }, { type: 'fixtures', matchday: 1 }, { type: 'scorers' },
    { type: 'matchday-result', matchday: 1 }, { type: 'cup-day-result', date: 1 }, { type: 'market', filter: {} }, { type: 'negotiations' }, { type: 'transfers' },
    { type: 'finances' }, { type: 'contracts' }, { type: 'season-summary' }, { type: 'retirements' }, { type: 'youth-draft' },
    { type: 'history' }, { type: 'newspaper' }, { type: 'newspaper-archive' }, { type: 'cup', cup: { kind: 'league', league: 0 } },
  ]) await h.query(body)
}

export async function prt009(): Promise<void> {
  // prt-009-4 is the first after prt-009 whose board keeps the user at his club through season 1 (new-career through the host
  // cannot set boardKeepsUser): on prt-009 and prt-009-1 the board sacks him with no offer, on 2 and 3 he ends the season at
  // another club
  const h = await inWindow('prt-009-4')
  await allQueries(h)
  for (let stop = ''; stop !== 'target-reached';) {
    const r = resultOf<{ stop: string; career: CareerView }>(await h.session({ type: 'simulate-to', target: 'season-end' }))
    stop = r.stop
    if (stop === 'decision') resultOf(await h.command(answer(r.career.decisions[0])))
  }
  await allQueries(h)
  let career = resultOf<{ career: CareerView }>(await h.command({ type: 'continue' })).career
  while (career.decisions.length) career = resultOf<{ career: CareerView }>(await h.command(answer(career.decisions[0]))).career
  assert.equal(career.season, 2)
  await allQueries(h)
  const played = h.pushes.flatMap((p) => (p.push === 'simulate-progress' ? [p.matchday] : []))
  assert.deepEqual(played, Array.from({ length: 38 }, (_, i) => i + 1), 'one progress push per matchday')
  assert.ok(h.pushes.some((p) => p.push === 'event'))
  assert.ok(h.responses.filter((r) => r.ok).length > 40)
  for (const m of [...h.responses, ...h.pushes]) assertOutgoing(m)
}

export async function prt010(): Promise<void> {
  const h = await inWindow('prt-010')
  const during: Promise<Response>[] = []
  h.host.onPush((p: Push) => {
    if (p.push !== 'simulate-progress') return
    if (p.matchday === 2) during.push(h.command({ type: 'set-tactics', tactics: { tempo: 3, width: 3, pressing: 3, lineHeight: 3, passingStyle: 3, mentality: 3 } }), h.query({ type: 'standings' }))
    if (p.matchday === 3) during.push(h.send({ kind: 'cancel' }))
  })
  let r = resultOf<{ stop: string; career: CareerView }>(await h.session({ type: 'simulate-to', target: 'season-end' }))
  // AI clubs bid for the user's surplus clones in the summer window; simulate-to stops at each bid, which the user turns down
  while (r.stop === 'decision') {
    for (const d of pendingDecisions(h.host.session()!)) resultOf(await h.command(answer(d)))
    r = resultOf<{ stop: string; career: CareerView }>(await h.session({ type: 'simulate-to', target: 'season-end' }))
  }
  const [busy, standings, cancel] = await Promise.all(during)
  assert.equal(errorOf(busy), 'busy/simulating')
  assert.equal(resultOf<{ kind: string }>(standings).kind, 'standings')
  assert.deepEqual(resultOf(cancel), { cancelled: true })
  assert.equal(r.stop, 'cancelled')
  assert.deepEqual(h.pushes.flatMap((p) => (p.push === 'simulate-progress' ? [p.matchday] : [])), [1, 2, 3])
  assert.deepEqual([r.career.phase.name, r.career.phase.matchday], ['matchday', 4])
  assert.deepEqual(resultOf(await h.send({ kind: 'cancel' })), { cancelled: false })
  assert.ok(resultOf(await h.command({ type: 'set-tactics', tactics: { tempo: 3, width: 3, pressing: 3, lineHeight: 3, passingStyle: 3, mentality: 3 } })))
}

/** Makes the next engine read of the world's clubs throw. */
const breakWorld = (s: Session) => { s.world.clubs = new Proxy({}, { get() { throw new Error('planted fault') } }) as never }

/**
 * on a host with a store the fault reloads the career's last save, made after the last command that moved the calendar
 * (summer-window day 1, then day 2); a simulation saves only where it stops, so its fault reloads the save from before it. A host
 * without a store discards the session, as before.
 */
export async function prt011(): Promise<void> {
  const h = fixtureHost({ store: new MemoryStore(), beforeLookAhead: () => new Promise<void>(() => {}) })   // no day computed ahead
  resultOf(await h.session({ type: 'new-career', clubId: club(), seed: 'prt-011', coachId: coach() }))
  resultOf(await h.command({ type: 'auto-complete-draft' }))
  assert.deepEqual(resultOf(await h.session({ type: 'save' })), { saved: true })
  const broken = h.host.session()!, saved = worldHash(broken.world)
  breakWorld(broken)
  assert.equal(errorOf(await h.command({ type: 'advance-window-day' })), 'engine-fault/exception')
  assert.deepEqual(h.pushes.filter((p) => p.push === 'fault'), [{ v: 1, push: 'fault', error: { code: 'engine-fault', reason: 'exception' } }])
  const back = h.host.session()
  assert.ok(back && back !== broken, 'the session reloaded')
  assert.equal(worldHash(back.world), saved)
  assert.equal(resultOf<CareerView>(await h.query({ type: 'career' })).kind, 'career')

  resultOf(await h.command({ type: 'advance-window-day' }))
  resultOf(await h.session({ type: 'save' }))
  const day2 = worldHash(h.host.session()!.world)
  const simulation = h.session({ type: 'simulate-to', target: 'season-end', parts: ['lineup', 'captains', 'tactics'], talks: true })
  await nextTurn()
  breakWorld(h.host.session()!)
  assert.equal(errorOf(await simulation), 'engine-fault/exception')
  assert.equal(h.pushes.filter((p) => p.push === 'fault').length, 2)
  assert.equal(worldHash(h.host.session()!.world), day2)

  const bare = await inWindow('prt-011')
  breakWorld(bare.host.session()!)
  assert.equal(errorOf(await bare.command({ type: 'advance-window-day' })), 'engine-fault/exception')
  assert.equal(bare.host.session(), null)
  assert.equal(errorOf(await bare.query({ type: 'career' })), 'rejected/no-session')
}

export async function prt014(): Promise<void> {
  const pack = syntheticPack()
  const good = pack.pack.coaches.find((c) => c.stars >= 5.5)!
  const low = [...pack.pack.coaches].sort((a, b) => a.stars - b.stars || a.id - b.id)[0]
  assert.ok(low.stars < 5.5)
  const h = fixtureHost()
  resultOf(await h.session({ type: 'new-career', clubId: club(), seed: 'prt-014', coachId: good.id, firstName: 'Roberto' }))
  const m = h.host.session()!.world.userManager!
  assert.equal(m.coachId, good.id)
  assert.equal(m.name.firstName, 'Roberto')
  resultOf(await h.session({ type: 'new-career', clubId: club(), seed: 'prt-014', coachId: good.id }))
  assert.equal(h.host.session()!.world.userManager!.name.firstName, userCoachFirstName(pack, 'prt-014', 0))
  resultOf(await h.session({ type: 'new-career', clubId: club(), seed: 'prt-014', coachId: low.id }))
  assert.equal(h.host.session()!.world.userManager!.coachId, low.id)
  assert.equal(errorOf(await h.session({ type: 'new-career', clubId: club(), seed: 'prt-014', coachId: good.id, firstName: 'roberto' })), 'rejected/invalid-first-name')
  assert.equal(errorOf(await h.command({ type: 'choose-coach', coachId: good.id })), 'rejected/wrong-phase')
}

/**
 * PRT-017: New Career's requests before a career. `coaches` lists every pack coach, most stars first, with no stars; `manager-name`
 * answers the engine's n-th first name and the coach's DNA code, an unknown coach rejected; `world-draw` on the four-area pack
 * answers careerWorld's divisions by heritage and the Mare Nostrum club with the most; `new-career` with `league` plays that world,
 * refusing a league or a club outside it; every answer passes assertOutgoing, and none opens a session.
 */
export async function prt017(): Promise<void> {
  const pack = syntheticPack()
  const h = fixtureHost()
  const list = resultOf<CoachListView>(await h.session({ type: 'coaches', seed: 'prt-017' }))
  const order = [...pack.pack.coaches].sort((a, b) => b.stars - a.stars || a.id - b.id).map((c) => c.id)
  assert.deepEqual(list.coaches.map((c) => c.coachId), order)
  assert.ok(list.coaches.every((c) => !('stars' in c) && !('developing' in c) && !('motivating' in c)))
  // the formation the user's clone of each coach plays on the seed, as the career gives it, with nothing saying whether it is
  // stored or drawn
  for (const c of pack.pack.coaches) {
    const row = list.coaches.find((r) => r.coachId === c.id)!
    const m = userManagerFor(pack, 'prt-017', c.id)
    assert.ok(!('error' in m))
    assert.deepEqual(row.formations, m.formations)
    assert.ok(!('formationStored' in row))
  }
  const first = pack.pack.coaches[0]
  const name = resultOf<ManagerNameView>(await h.session({ type: 'manager-name', seed: 'prt-017', coachId: first.id, n: 3 }))
  assert.equal(name.firstName, userCoachFirstName(pack, 'prt-017', 3))
  assert.equal(name.dnaCode, pack.personById.get(first.person as never)!.dnaCode)
  assert.equal(errorOf(await h.session({ type: 'manager-name', seed: 'prt-017', coachId: 999_999, n: 0 })), 'rejected/unknown-coach')
  assert.equal(h.host.session(), null)

  const four = fourAreaPack()
  const w = fixtureHost({ loadPack: async () => four })
  const draw = resultOf<WorldDrawView>(await w.session({ type: 'world-draw', seed: 'prt-017' }))
  const shape = careerWorld(four, 'prt-017')
  const heritage = (k: number) => four.clubById.get(k as never)!.heritage
  assert.equal(draw.leagues.length, 4)
  for (const l of draw.leagues) {
    for (const d of l.divisions) {
      const ids = d.clubs.map((c) => c.clubId)
      assert.deepEqual([...ids].sort((a, b) => a - b), shape.divisions[d.division].clubIds)
      assert.deepEqual(ids, [...ids].sort((a, b) => heritage(b) - heritage(a) || a - b))
    }
  }
  assert.equal(draw.suggested, [...shape.leagues[0].clubIds].sort((a, b) => heritage(b) - heritage(a) || a - b)[0])
  const coachId = testCoach(four)
  assert.equal(errorOf(await w.session({ type: 'new-career', clubId: draw.suggested, seed: 'prt-017', coachId, league: 9 })), 'rejected/unknown-league')
  assert.equal(errorOf(await w.session({ type: 'new-career', clubId: shape.leagues[1].clubIds[0], seed: 'prt-017', coachId, league: 0 })), 'rejected/unknown-club')
  for (const r of [...h.responses, ...w.responses]) assertOutgoing(r)
}

/** A host whose career is at matchday 1. */
async function atMatchday(seed: string) {
  const h = await inWindow(seed)
  while (h.host.session()!.world.phase.kind !== 'matchday') {
    // AI clubs bid for the user's surplus clones from season 1; the user turns each bid down before the next window day
    for (const d of pendingDecisions(h.host.session()!)) if (d.kind === 'negotiation-reply') resultOf(await h.command(answer(d)))
    resultOf(await h.command({ type: 'advance-window-day' }))
  }
  return h
}

// PRT-018 (PRT-012's host part): the five followed-match commands through the host, and its rejections.
export async function prt018(): Promise<void> {
  const h = await atMatchday('prt-016')
  const opened = resultOf<{ events: { type: string }[] }>(await h.command({ type: 'open-match' }))
  assert.equal(opened.events[0].type, 'match-opened')
  const f = () => h.host.session()!.match!.f
  assert.equal(errorOf(await h.command({ type: 'advance-match', toMinute: 91 })), 'rejected/minute-past-end')
  const S = () => f().m.sides[f().side]
  assert.equal(errorOf(await h.command({ type: 'substitute', outId: S().xi[5]!.id, inId: S().bench[0] })), 'rejected/not-in-a-stop')
  resultOf(await h.command({ type: 'advance-match', toMinute: 10 }))
  if (!f().stop) {
    assert.equal(errorOf(await h.command({ type: 'advance-match', toMinute: f().m.minute })), 'rejected/minute-behind')
    const stopped = resultOf<{ events: { type: string; cause: string }[] }>(await h.command({ type: 'stop-match' }))
    assert.deepEqual([stopped.events[0].type, stopped.events[0].cause], ['match-stopped', 'user'])
  }
  for (const x of [...f().short]) resultOf(await h.command({ type: 'substitute', outId: x.app.id, inId: S().bench[0] }))
  const out = S().xi.find((a, i) => i > 0 && a)!.id, inn = S().bench[0]
  resultOf(await h.command({ type: 'substitute', outId: out, inId: inn }))
  if (f().stop?.cause === 'user') {   // called at the user's own stop, made at the first stoppage of play
    assert.ok(S().called.some((c) => c.inId === inn) && !S().xi.some((a) => a?.id === inn))
    resultOf(await h.command({ type: 'advance-match', toMinute: f().m.minute + 10 }))
  }
  assert.ok(S().xi.some((a) => a?.id === inn))
  const ended = resultOf<{ events: { type: string }[] }>(await h.command({ type: 'finish-match' }))
  assert.equal(ended.events[0].type, 'match-ended')
  assert.equal(h.host.session()!.match, undefined)
  assert.equal(h.host.session()!.world.phase.kind, 'matchday')
}

// PRT-019: with a followed match open every other mutation is rejected match-open, and the journal replays the match.
export async function prt019(): Promise<void> {
  const h = await atMatchday('prt-017')
  resultOf(await h.command({ type: 'open-match' }))
  const s = h.host.session()!, before = fingerprint(s)
  assert.equal(errorOf(await h.command({ type: 'play-matchday' })), 'rejected/match-open')
  assert.equal(errorOf(await h.command({ type: 'advance-window-day' })), 'rejected/match-open')
  assert.equal(errorOf(await h.command({ type: 'release-clone', cloneId: s.match!.f.m.sides[s.match!.f.side].bench[0] })), 'rejected/match-open')
  assert.deepEqual(fingerprint(s), before)
  resultOf(await h.command({ type: 'advance-match', toMinute: 30 }))
  if (!s.match!.f.stop) resultOf(await h.command({ type: 'stop-match' }))
  resultOf(await h.command({ type: 'finish-match' }))
  // the career's options as the host gave them, the official almanac's record with them
  const r = replay(syntheticPack(), { seed: 'prt-017', userClubId: club(), coach: coach(), almanac: FIXTURE_RECORD }, s.journal)
  assert.equal(worldHash(r.world), worldHash(s.world))
}

// PRT-020 (§4.5): legend-career reads one block through almanac-loader.ts and answers its legend without provenance.
export async function prt020(): Promise<void> {
  const pack = syntheticPack()
  const [a, b, c] = [...pack.dnaById.values()].slice(0, 3)   // players 1, 2, 3, persons the same ids
  const season = (club: number) => ({ season: '1990/91', club, apps: 30, goals: 4, source: 'table' })
  const files: Record<string, unknown> = {
    '/a/index.json': { almanacVersion: 1, sourceGeneratedAt: 'x', legends: 3, blocks: [{ block: '000', first: 1, last: 2 }, { block: '001', first: 3, last: 3 }] },
    '/a/000.json': {
      almanacVersion: 1, block: '000', legends: [
        { id: a.id, seasons: [season(2), { season: '1991/92', clubName: 'Abroad FC', source: 'period' }], stays: [{ club: 2, from: 1990, to: 1991, review: true }],
          national: [{ team: 'Italy', from: 1990, to: 1991, apps: 3, goals: 1, years: [{ year: 1990, apps: 3, goals: 1, source: 'table' }] }], awards: [{ name: 'Golden Boot', season: '1990/91', source: 'wikipedia' }] },
        { id: b.id, seasons: [], stays: [], national: [], awards: [] },
      ],
    },
    '/a/001.json': { almanacVersion: 1, block: '001', legends: [{ id: c.id, seasons: [{ season: 'nineties', club: 1, source: 'table' }], stays: [], national: [], awards: [] }] },
  }
  const fetched: string[] = []
  const get = async (url: string) => {
    fetched.push(url)
    if (!(url in files)) throw new Error('404')
    return structuredClone(files[url])
  }
  const h = fixtureHost({ loadAlmanacLegend: createAlmanacLoader('/a', get) })
  const career = async (dnaId: number) => {
    const r = await h.session({ type: 'legend-career', dnaId })
    if (r.ok) assertOutgoing(r)
    return r
  }
  const first = resultOf<LegendCareerView>(await career(a.person))
  assert.deepEqual(first, {
    kind: 'legend-career', dnaId: a.person, career: {
      seasons: [{ season: '1990/91', clubName: 'Club 2', apps: 30, goals: 4, conceded: null }, { season: '1991/92', clubName: 'Abroad FC', apps: null, goals: null, conceded: null }],
      national: [{ team: 'Italy', from: 1990, to: 1991, apps: 3, goals: 1 }], awards: [{ name: 'Golden Boot', season: '1990/91', team: null }],
    },
  })
  assert.ok(!JSON.stringify(first).includes('source') && !JSON.stringify(first).includes('review'), 'no provenance reaches the UI')
  assert.deepEqual(fetched, ['/a/index.json', '/a/000.json'])
  // a second legend of the held block fetches nothing
  assert.deepEqual(resultOf<LegendCareerView>(await career(b.person)).career, { seasons: [], national: [], awards: [] })
  assert.equal(fetched.length, 2)
  // an invalid block gives null and fetches that block alone
  assert.equal(resultOf<LegendCareerView>(await career(c.person)).career, null)
  assert.deepEqual(fetched.slice(2), ['/a/001.json'])
  // a legend no block covers fetches nothing; a person with a coach profile alone answers null too; an unknown DNA is rejected
  const d = [...pack.dnaById.values()][5]
  assert.equal(resultOf<LegendCareerView>(await career(d.person)).career, null)
  assert.equal(fetched.length, 3)
  const coachPerson = [...pack.coachByPerson.keys()].find((id) => !pack.dnaById.has(id))!
  assert.equal(resultOf<LegendCareerView>(await career(coachPerson)).career, null)
  assert.equal(fetched.length, 3)
  assert.equal(errorOf(await h.session({ type: 'legend-career', dnaId: 999999 })), 'rejected/unknown-legend')
  // a missing index gives null and is read again on the next page
  const miss: string[] = []
  const h2 = fixtureHost({ loadAlmanacLegend: createAlmanacLoader('/none', async (url) => { miss.push(url); throw new Error('404') }) })
  for (let i = 0; i < 2; i++) assert.equal(resultOf<LegendCareerView>(await h2.session({ type: 'legend-career', dnaId: a.person })).career, null)
  assert.deepEqual(miss, ['/none/index.json', '/none/index.json'])
}


// export and import a career as a file, at the worker's session requests. The exported bytes are the snapshot as stored, the check
// runs every check of decodeEnvelope and then the envelope's meta against its world, and import writes the staged bytes as a new
// career. These rows are red until the requests exist in protocol.ts, decode.ts and host.ts.
interface G105Exported { exported: { bytes: Uint8Array; career: SavedCareerView } }
interface G105Staged { staged: Omit<SavedCareerView, 'careerId'> }
interface G105Imported { imported: { careerId: string } }
const g105Ask = (h: ReturnType<typeof fixtureHost>, body: Record<string, unknown>): Promise<Response> =>
  h.send({ kind: 'session', body } as unknown as Record<string, unknown>)
const g105Export = async (h: ReturnType<typeof fixtureHost>, careerId: string) =>
  resultOf<G105Exported>(await g105Ask(h, { type: 'export-career', careerId }))
const g105Check = async (h: ReturnType<typeof fixtureHost>, bytes: Uint8Array): Promise<Omit<SavedCareerView, 'careerId'>> =>
  resultOf<G105Staged>(await g105Ask(h, { type: 'check-import', bytes })).staged
const g105Import = async (h: ReturnType<typeof fixtureHost>) =>
  resultOf<G105Imported>(await g105Ask(h, { type: 'import-career' }))
const g105Drop = async (h: ReturnType<typeof fixtureHost>) =>
  resultOf<{ dropped: true }>(await g105Ask(h, { type: 'drop-import' }))
const G105_NO_AHEAD = () => new Promise<void>(() => {})
const g105Club = () => syntheticPack().league.clubIds[4]
const g105Coach = () => testCoach(syntheticPack())
function g105Host(store: MemoryStore) {
  let clock = 0
  return fixtureHost({
    store, beforeLookAhead: G105_NO_AHEAD,
    now: () => new Date(Date.UTC(2026, 11, 10, 9) + 60_000 * ++clock).toISOString(),
  })
}
const g105Content = (store: MemoryStore) => structuredClone(store.data)
const g105Pointer = (store: MemoryStore, id: string) => store.data.careers.get(id) as CareerPointer
const g105Snapshot = (store: MemoryStore, key: string) => store.data.snapshots.get(key) as SnapshotRecord
const g105Opened = async (bytes: Uint8Array) => {
  const o = await decodeEnvelope(bytes)
  if (isSaveError(o)) throw new Error(`decodeEnvelope: ${o.error}${o.detail ? ` (${o.detail})` : ''}`)
  return o
}

/** A synthetic career past its draft, through matchday 1, saved on `store`. */
async function g105Played(store: MemoryStore, seed: string) {
  const h = g105Host(store)
  resultOf(await h.session({ type: 'new-career', clubId: g105Club(), seed, coachId: g105Coach() }))
  resultOf(await h.command({ type: 'auto-complete-draft' }))
  for (let n = 0; h.host.session()!.world.phase.kind !== 'matchday'; n++) {
    assert.ok(n < 100, `${seed}: reaches matchday 1`)
    for (const d of pendingDecisions(h.host.session()!)) resultOf(await h.command(answer(d)))
    resultOf(await h.command({ type: 'advance-window-day' }))
  }
  resultOf(await h.command({ type: 'play-matchday' }))
  assert.deepEqual(h.host.session()!.world.phase, { kind: 'matchday', next: 2 })
  resultOf(await h.session({ type: 'save' }))
  await h.host.saved()
  return h
}

/** PRT-045: a career played to a matchday exports, imports on an empty store and resumes with the same world and table. */
export async function prt045(): Promise<void> {
  const source = new MemoryStore(), h = await g105Played(source, 'g105-roundtrip')
  const [careerId] = [...source.data.careers.keys()] as string[]
  const hash = worldHash(h.host.session()!.world)
  const table = resultOf(await h.query({ type: 'standings' }))
  const exported = await g105Export(h, careerId!)
  assert.ok(exported.exported.bytes instanceof Uint8Array && exported.exported.bytes.length > 0)
  assert.equal(exported.exported.career.careerId, careerId)
  assert.deepEqual([exported.exported.career.season, exported.exported.career.phase], [1, 'matchday'])
  const target = new MemoryStore(), importer = g105Host(target)
  const staged = await g105Check(importer, exported.exported.bytes)
  const { careerId: _id, ...expected } = exported.exported.career
  assert.deepEqual(staged, expected, 'check-import answers the career without careerId')
  assert.equal(target.data.careers.size, 0, 'check-import writes nothing')
  const imported = await g105Import(importer)
  assert.match(imported.imported.careerId, /^career-[1-9][0-9]*$/)
  const resumed = g105Host(target)
  resultOf(await resumed.session({ type: 'resume-career', careerId: imported.imported.careerId }))
  assert.equal(worldHash(resumed.host.session()!.world), hash)
  assert.deepEqual(resultOf(await resumed.query({ type: 'standings' })), table, 'the league table is the same')
}

/** PRT-046: importing beside existing careers leaves their pointers and snapshots byte-identical. */
export async function prt046(): Promise<void> {
  const source = new MemoryStore(), h = await g105Played(source, 'g105-beside-source')
  const [sourceId] = [...source.data.careers.keys()] as string[]
  const exported = await g105Export(h, sourceId!)
  const target = new MemoryStore()
  for (const seed of ['g105-beside-a', 'g105-beside-b']) {
    const existing = g105Host(target)
    resultOf(await existing.session({ type: 'new-career', clubId: g105Club(), seed, coachId: g105Coach() }))
    resultOf(await existing.command({ type: 'auto-complete-draft' }))
    resultOf(await existing.session({ type: 'save' }))
    await existing.host.saved()
  }
  assert.equal(target.data.careers.size, 2)
  const pointers = new Map([...target.data.careers.entries()].map(([id, p]) => [id, structuredClone(p)]))
  const snapshots = new Map([...target.data.snapshots.entries()].map(([key, rec]) => [key, structuredClone(rec)]))
  const importer = g105Host(target)
  await g105Check(importer, exported.exported.bytes)
  const imported = await g105Import(importer)
  assert.equal(pointers.has(imported.imported.careerId), false)
  assert.equal(target.data.careers.size, 3)
  for (const [id, pointer] of pointers) assert.deepEqual(target.data.careers.get(id), pointer, `career ${id}'s pointer`)
  for (const [key, rec] of snapshots) assert.deepEqual(target.data.snapshots.get(key), rec, `snapshot ${key}`)
}

/** PRT-047: exporting a career whose current snapshot fails its checks gives the previous one as stored. */
export async function prt047(): Promise<void> {
  const store = new MemoryStore(), h = g105Host(store)
  resultOf(await h.session({ type: 'new-career', clubId: g105Club(), seed: 'g105-garbled', coachId: g105Coach() }))
  resultOf(await h.command({ type: 'auto-complete-draft' }))
  resultOf(await h.session({ type: 'save' }))
  await h.host.saved()
  const [careerId] = [...store.data.careers.keys()] as string[]
  resultOf(await h.command({ type: 'advance-window-day' }))
  resultOf(await h.session({ type: 'save' }))
  await h.host.saved()
  const pointer = g105Pointer(store, careerId!)
  assert.ok(pointer.current && pointer.previous, 'a previous snapshot')
  const previous = g105Snapshot(store, pointer.previous)
  const prevMeta = (await g105Opened(previous.bytes)).envelope.meta
  const current = g105Snapshot(store, pointer.current)
  current.bytes[current.bytes.length >> 1] ^= 0xff
  const before = g105Content(store)
  const fresh = g105Host(store)
  const exported = await g105Export(fresh, careerId!)
  assert.deepEqual(exported.exported.bytes, previous.bytes, 'the previous snapshot as stored')
  const { careerId: _id, bank: _bank, ...meta } = exported.exported.career
  assert.deepEqual(meta, prevMeta, 'the previous snapshot\'s meta')
  assert.deepEqual(g105Content(store), before, 'the store is unchanged')
}

/** PRT-048: importing the same file twice gives two careers. */
export async function prt048(): Promise<void> {
  const source = new MemoryStore(), h = await g105Played(source, 'g105-twice')
  const [sourceId] = [...source.data.careers.keys()] as string[]
  const exported = await g105Export(h, sourceId!)
  const target = new MemoryStore(), importer = g105Host(target)
  const firstStaged = await g105Check(importer, exported.exported.bytes)
  const first = (await g105Import(importer)).imported.careerId
  const secondStaged = await g105Check(importer, exported.exported.bytes)
  const second = (await g105Import(importer)).imported.careerId
  assert.notEqual(first, second)
  assert.deepEqual(firstStaged, secondStaged)
  assert.equal(target.data.careers.size, 2)
  for (const id of [first, second]) {
    const resumed = g105Host(target)
    resultOf(await resumed.session({ type: 'resume-career', careerId: id }))
    assert.equal(worldHash(resumed.host.session()!.world), worldHash(h.host.session()!.world), id)
  }
  const { careers } = resultOf<{ careers: SavedCareerView[] }>(await g105Host(target).session({ type: 'list-careers' }))
  assert.deepEqual(careers.map((c) => c.careerId).sort(), [first, second].sort())
}

/** PRT-049: export-career's unknown id, unreadable save, unchanged store and save of the open career first. */
export async function prt049(): Promise<void> {
  const store = new MemoryStore(), h = await g105Played(store, 'g105-export')
  const [careerId] = [...store.data.careers.keys()] as string[]
  const fresh = g105Host(store), before = g105Content(store)
  assert.equal(errorOf(await g105Ask(fresh, { type: 'export-career', careerId: 'career-99' })), 'rejected/unknown-career')
  assert.deepEqual(g105Content(store), before, 'unknown id changes nothing')
  const exported = await g105Export(fresh, careerId!)
  assert.deepEqual(g105Content(store), before, 'exporting a stored career changes nothing')
  const pointer = g105Pointer(store, careerId!)
  assert.deepEqual(exported.exported.bytes, g105Snapshot(store, pointer.current!).bytes, 'the current snapshot as stored')

  const broken = new MemoryStore(), bh = await g105Played(broken, 'g105-noread')
  const [brokenId] = [...broken.data.careers.keys()] as string[]
  const bp = g105Pointer(broken, brokenId!)
  for (const key of [bp.current, bp.previous].filter((k): k is string => k !== null)) {
    const rec = g105Snapshot(broken, key)
    rec.bytes[rec.bytes.length >> 1] ^= 0xff
  }
  const brokenBefore = g105Content(broken)
  assert.equal(errorOf(await g105Ask(g105Host(broken), { type: 'export-career', careerId: brokenId })), 'save/garbled')
  assert.deepEqual(g105Content(broken), brokenBefore, 'a refused export changes nothing')

  const openStore = new MemoryStore(), open = g105Host(openStore)
  resultOf(await open.session({ type: 'new-career', clubId: g105Club(), seed: 'g105-open', coachId: g105Coach() }))
  resultOf(await open.command({ type: 'auto-complete-draft' }))
  resultOf(await open.session({ type: 'save' }))
  await open.host.saved()
  const [openId] = [...openStore.data.careers.keys()] as string[]
  resultOf(await open.command({ type: 'advance-window-day' }))
  const phase = open.host.session()!.world.phase
  if (phase.kind !== 'summer-window') throw new Error(`phase ${phase.kind}`)
  const openExport = await g105Export(open, openId!)
  const opened = await g105Opened(openExport.exported.bytes)
  assert.equal(worldHash(opened.world), worldHash(open.host.session()!.world), 'the open career is saved first')
  assert.deepEqual([openExport.exported.career.phase, openExport.exported.career.day], [phase.kind, phase.day])
}

/** PRT-050: staging, replacing, dropping, refusing and importing, and a store failure that keeps the staging. */
export async function prt050(): Promise<void> {
  const sourceA = new MemoryStore(), a = await g105Played(sourceA, 'g105-stage-a')
  const [aId] = [...sourceA.data.careers.keys()] as string[]
  const fileA = await g105Export(a, aId!)
  const sourceB = new MemoryStore(), b = await g105Played(sourceB, 'g105-stage-b')
  const [bId] = [...sourceB.data.careers.keys()] as string[]
  const fileB = await g105Export(b, bId!)
  assert.notEqual(worldHash(a.host.session()!.world), worldHash(b.host.session()!.world))

  const target = new MemoryStore(), h = g105Host(target), empty = g105Content(target)
  assert.equal(errorOf(await g105Ask(h, { type: 'import-career' })), 'rejected/nothing-staged')
  assert.deepEqual(await g105Drop(h), { dropped: true })
  const stagedA = await g105Check(h, fileA.exported.bytes)
  assert.deepEqual(g105Content(target), empty, 'check-import writes nothing')
  const { careerId: _id, ...expectedA } = fileA.exported.career
  assert.deepEqual(stagedA, expectedA)
  const stagedB = await g105Check(h, fileB.exported.bytes)
  assert.deepEqual(g105Content(target), empty)
  assert.deepEqual(stagedB, (({ careerId: _c, ...rest }) => rest)(fileB.exported.career))
  assert.deepEqual(await g105Drop(h), { dropped: true })
  assert.equal(errorOf(await g105Ask(h, { type: 'import-career' })), 'rejected/nothing-staged')
  await g105Check(h, fileA.exported.bytes)
  assert.equal(errorOf(await g105Ask(h, { type: 'check-import', bytes: new Uint8Array([1, 2, 3]) })), 'save/garbled')
  assert.equal(errorOf(await g105Ask(h, { type: 'import-career' })), 'rejected/nothing-staged', 'a refusal leaves nothing staged')
  await g105Check(h, fileB.exported.bytes)
  const imported = await g105Import(h)
  assert.equal(errorOf(await g105Ask(h, { type: 'import-career' })), 'rejected/nothing-staged', 'import empties the staging')
  assert.equal(target.data.careers.size, 1)
  const resumedB = g105Host(target)
  resultOf(await resumedB.session({ type: 'resume-career', careerId: imported.imported.careerId }))
  assert.equal(worldHash(resumedB.host.session()!.world), worldHash(b.host.session()!.world), 'the newer check was staged')

  const failing = new MemoryStore(), existing = await g105Played(failing, 'g105-fail-existing')
  const [existingId] = [...failing.data.careers.keys()] as string[]
  const pointers = new Map([...failing.data.careers.entries()].map(([id, p]) => [id, structuredClone(p)]))
  const snapshots = new Map([...failing.data.snapshots.entries()].map(([key, rec]) => [key, structuredClone(rec)]))
  const fh = g105Host(failing)
  await g105Check(fh, fileA.exported.bytes)
  failing.failOn({ op: 'put', store: 'snapshots' })
  assert.equal(errorOf(await g105Ask(fh, { type: 'import-career' })), 'save/store')
  assert.equal(failing.data.careers.size, 1, 'no pointer to a half-written career')
  for (const [id, pointer] of pointers) assert.deepEqual(failing.data.careers.get(id), pointer)
  for (const [key, rec] of snapshots) assert.deepEqual(failing.data.snapshots.get(key), rec)
  const retried = await g105Import(fh)
  assert.equal(failing.data.careers.size, 2)
  const resumedA = g105Host(failing)
  resultOf(await resumedA.session({ type: 'resume-career', careerId: retried.imported.careerId }))
  assert.equal(worldHash(resumedA.host.session()!.world), worldHash(a.host.session()!.world), 'the staging was kept')
  const resumedExisting = g105Host(failing)
  resultOf(await resumedExisting.session({ type: 'resume-career', careerId: existingId! }))
  assert.equal(worldHash(resumedExisting.host.session()!.world), worldHash(existing.host.session()!.world))
}

/** PRT-051: the new session requests' malformed shapes, refused by the decoder. */
export function prt051(): void {
  const refusal = (raw: unknown) => {
    const r = decodeRequest(raw)
    return 'code' in r ? `${r.code}/${r.reason}` : 'accepted'
  }
  const msg = (body: Record<string, unknown>) => ({ v: 1, id: 1, kind: 'session', body })
  const bytes = new Uint8Array([1, 2, 3])
  assert.equal(refusal(msg({ type: 'export-career', careerId: 'career-3' })), 'accepted')
  assert.equal(refusal(msg({ type: 'check-import', bytes })), 'accepted')
  assert.equal(refusal(msg({ type: 'check-import', bytes: new Uint8Array([1]) })), 'accepted')
  assert.equal(refusal(msg({ type: 'import-career' })), 'accepted')
  assert.equal(refusal(msg({ type: 'drop-import' })), 'accepted')
  const cases: [Record<string, unknown>, string][] = [
    [msg({ type: 'export-career' }), 'protocol/shape'],
    [msg({ type: 'export-career', careerId: 'career-0' }), 'protocol/invalid-field'],
    [msg({ type: 'export-career', careerId: 3 }), 'protocol/invalid-field'],
    [msg({ type: 'export-career', careerId: 'career-3', extra: 1 }), 'protocol/shape'],
    [msg({ type: 'import-career', extra: 1 }), 'protocol/shape'],
    [msg({ type: 'drop-import', extra: 1 }), 'protocol/shape'],
    [{ ...msg({ type: 'drop-import' }), extra: 1 }, 'protocol/shape'],
    [msg({ type: 'check-import' }), 'protocol/shape'],
    [msg({ type: 'check-import', bytes: null }), 'protocol/invalid-field'],
    [msg({ type: 'check-import', bytes: 'bytes' }), 'protocol/invalid-field'],
    [msg({ type: 'check-import', bytes: [1, 2, 3] }), 'protocol/invalid-field'],
    [msg({ type: 'check-import', bytes: {} }), 'protocol/invalid-field'],
    [msg({ type: 'check-import', bytes: new ArrayBuffer(3) }), 'protocol/invalid-field'],
    [msg({ type: 'check-import', bytes: new Uint8Array(0) }), 'protocol/invalid-field'],
    [msg({ type: 'check-import', bytes, extra: 1 }), 'protocol/shape'],
  ]
  for (const [m, wanted] of cases) {
    assert.equal(refusal(m), wanted, JSON.stringify(m, (_, v) => (v instanceof ArrayBuffer ? 'ArrayBuffer' : v instanceof Uint8Array ? [...v] : v)))
  }
}
