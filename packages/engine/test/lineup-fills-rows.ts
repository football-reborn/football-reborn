// Rows on the lineup fills the engine records when the user's eleven is made full (WM-24; CAR-070, CAR-071, CAR-072): a
// starter who left, is injured or is suspended gives his slot to another clone, one record per slot in slot order with the season,
// the next league matchday, both clones and the reason; the newspaper's lineupFills and the lineup's fills list the records of the
// next matchday whose taker is still in the eleven, with both names; a command that keeps the eleven leaves the records as they
// were, and no fill is recorded under the harness (WM-114) or with the lineup delegated (WM-257). CAR-070 and CAR-071 run on the
// synthetic 20-club fixture and CAR-072 on the official pack's four-league world. Run by lineup-fills.test.ts and by
// specs/adapters/career-fills.ts.
import assert from 'node:assert/strict'

import {
  FIRST_CUP, applyCommand, assertViewShape, buildPackIndex, createCareer, decodeWorld, divisionOf, encodeWorld, matchdayOf, pendingDecisions,
  runQuery,
  type CloneId, type CloneNameView, type ClubId, type Command, type Lineup, type LineupView, type NewspaperView, type Session, type World,
} from '../src/index.ts'
import { nameView } from '../src/views.ts'
import { playThrough } from './cup-day-rows.ts'
import { syntheticRuntimePack, testCoach } from './synthetic-pack.ts'

type FillReason = 'injured' | 'suspended' | 'left'
interface Fill { season: number; matchday: number; outId: CloneId; inId: CloneId; reason: FillReason }
interface FillView extends Fill { outName: CloneNameView | null; inName: CloneNameView | null }
type FilledWorld = World & { lineupFills?: Fill[] }
type FilledNewspaper = NewspaperView & { lineupFills?: FillView[] }
type FilledLineup = LineupView & { fills?: FillView[] }

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const career = (seed: string): Session => createCareer(pack, { seed, userClubId: pack.league.clubIds[2], coach: testCoach(pack) }) as Session

function ok(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
}
const userOf = (s: Session): ClubId => s.world.userClubId!
const held = (s: Session): Lineup => s.world.clubs[s.world.userClubId!].lineup!
const fillsOf = (s: Session): Fill[] | undefined => (s.world as FilledWorld).lineupFills

/** The next league matchday as a fill is dated (WM-24): the phase's next, the cup day's date matchday + 1, 1 or 20 in a window. */
function nextMatchday(w: World): number | null {
  const p = w.phase
  if (p.kind === 'summer-window') return 1
  if (p.kind === 'winter-window') return 20
  if (p.kind === 'matchday') return p.next
  if (p.kind === 'cup-day') return matchdayOf(p)! + 1
  return null
}

function cloneName(s: Session, id: CloneId): CloneNameView | null {
  const c = s.world.clones[id] ?? s.world.history.retired[id]
  return c ? nameView(s.pack, c.name, c.dnaId) : null
}

function viewOf(s: Session, f: Fill): FillView {
  return {
    season: f.season, matchday: f.matchday, outId: f.outId, inId: f.inId, reason: f.reason,
    outName: cloneName(s, f.outId), inName: cloneName(s, f.inId),
  }
}

function newspaperFills(s: Session): FillView[] | undefined {
  return (runQuery(s, { type: 'newspaper' }) as unknown as FilledNewspaper).lineupFills
}

function lineupFills(s: Session): FillView[] | undefined {
  return (runQuery(s, { type: 'lineup' }) as unknown as FilledLineup).fills
}

/** The records of the world's season and next league matchday whose taker is still in the user's held eleven, in record order. */
function listedFills(s: Session): FillView[] {
  const md = nextMatchday(s.world)
  if (md === null || s.world.userClubId === null) return []
  const xi = new Set(held(s).starters)
  return (fillsOf(s) ?? []).filter((f) => f.season === s.world.season && f.matchday === md && xi.has(f.inId)).map((f) => viewOf(s, f))
}

function assertInvariant(s: Session, when: string): void {
  const md = nextMatchday(s.world)
  const xi = new Set(held(s).starters)
  const want = listedFills(s)
  for (const [what, list] of [['newspaper lineupFills', newspaperFills(s)], ['lineup fills', lineupFills(s)]] as const) {
    for (const l of list ?? []) {
      assert.equal(l.season, s.world.season, `${when}: ${what} season`)
      assert.equal(l.matchday, md, `${when}: ${what} matchday`)
      assert.ok(xi.has(l.inId), `${when}: ${what} taker in the eleven`)
    }
    assert.deepEqual(list, want, `${when}: ${what} is the filtered records`)
  }
}

function inSummer(seed: string): Session {
  const s = career(seed)
  ok(s, { type: 'auto-complete-draft' })
  assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
  return s
}

/**
 * CAR-070: a starter released, another injured and a third suspended in the league are each recorded once, in slot order, with the
 * summer window's matchday 1; the newspaper and the lineup list the three views with both names until set-lineup drops the swapped
 * replacement's line; the records survive encodeWorld and decodeWorld; and the lists hold only the next matchday's lines whose
 * taker is still in the eleven after every command, none of matchday 1 once matchday 1 is played.
 */
export function car070(): void {
  const s = inSummer('g280-fills')
  const club = s.world.userClubId!
  assert.equal(fillsOf(s), undefined, 'no fill recorded yet')
  assert.deepEqual(newspaperFills(s), [], 'the newspaper lists no fill before any fill')
  assert.deepEqual(lineupFills(s), [], 'the lineup lists no fill before any fill')

  // a starter released: one record, reason left
  const released = held(s).starters[4]
  ok(s, { type: 'release-clone', cloneId: released })
  const left: Fill = { season: s.world.season, matchday: 1, outId: released, inId: held(s).starters[4], reason: 'left' }
  assert.deepEqual(fillsOf(s), [left], 'the released starter is recorded')

  // another starter injured, then set-tactics: a second record, reason injured
  const hurt = held(s).starters[7]
  s.world.clones[hurt].injuredFor = 3
  ok(s, { type: 'set-tactics', tactics: s.world.clubs[club].tactics })
  const injured: Fill = { season: s.world.season, matchday: 1, outId: hurt, inId: held(s).starters[7], reason: 'injured' }
  assert.deepEqual(fillsOf(s), [left, injured], 'the injured starter is recorded')

  // a third starter suspended in the league, then set-tactics: a third record, reason suspended
  const banned = held(s).starters[9]
  s.world.clones[banned].cards[divisionOf(s.world, club)] = { yellows: 0, bans: 1 }
  ok(s, { type: 'set-tactics', tactics: s.world.clubs[club].tactics })
  const suspended: Fill = { season: s.world.season, matchday: 1, outId: banned, inId: held(s).starters[9], reason: 'suspended' }
  const records = [left, injured, suspended]
  assert.deepEqual(fillsOf(s), records, 'the suspended starter is recorded')

  const expected = records.map((r) => viewOf(s, r))
  const news = runQuery(s, { type: 'newspaper' }) as unknown as FilledNewspaper
  const lineup = runQuery(s, { type: 'lineup' }) as unknown as FilledLineup
  assert.deepEqual(news.lineupFills, expected, 'the newspaper lists the three fills with both names')
  assert.deepEqual(lineup.fills, expected, 'the lineup lists the three fills with both names')
  assertViewShape(news)
  assertViewShape(lineup)

  // the first replacement swapped with a bench clone: the records stay, the swapped line goes
  const current = structuredClone(held(s))
  const swapped: Lineup = {
    ...current,
    starters: current.starters.map((id, i) => (i === 4 ? current.bench![0] : id)),
    bench: current.bench!.map((id, i) => (i === 0 ? current.starters[4] : id)),
  }
  ok(s, { type: 'set-lineup', lineup: swapped })
  assert.deepEqual(fillsOf(s), records, 'set-lineup leaves the records as they were')
  const kept = [injured, suspended].map((r) => viewOf(s, r))
  assert.deepEqual(newspaperFills(s), kept, 'the newspaper drops the swapped replacement\'s line')
  assert.deepEqual(lineupFills(s), kept, 'the lineup drops the swapped replacement\'s line')

  // the records survive the save form
  const read = decodeWorld(JSON.parse(JSON.stringify(encodeWorld(s.world))))
  assert.ok('world' in read, `the saved world is refused: ${'errors' in read ? JSON.stringify(read.errors.slice(0, 3)) : ''}`)
  assert.deepEqual((read.world as FilledWorld).lineupFills, records, 'the records survive encodeWorld and decodeWorld')

  // the window walked and matchday 1 played, the lists holding the next matchday's lines of the held eleven after every command
  const walk = (cmd: Command): void => {
    ok(s, cmd)
    assertInvariant(s, cmd.type)
  }
  const decline = (): void => {
    const offer = pendingDecisions(s).find((d) => d.kind === 'job-offer')
    if (offer?.kind === 'job-offer') walk({ type: 'accept-offer', offerId: offer.offerId })
    for (const d of pendingDecisions(s)) if (d.kind === 'negotiation-reply') walk({ type: 'walk-away', negotiationId: d.negotiationId })
  }
  for (let n = 0; !(s.world.phase.kind === 'matchday' && s.world.phase.next === 1); n++) {
    assert.ok(n < 100, 'the summer window reaches matchday 1')
    decline()
    walk({ type: 'advance-window-day' })
  }
  ok(s, { type: 'play-matchday' })
  assert.equal(nextMatchday(s.world), 2, 'matchday 2 is next after matchday 1')
  for (const list of [newspaperFills(s) ?? [], lineupFills(s) ?? []]) {
    assert.ok(list.every((l) => l.matchday !== 1), 'no matchday 1 line is listed after matchday 1')
  }
  assertInvariant(s, 'after matchday 1')
}

/**
 * CAR-071: a command that leaves the user's eleven holding the same 11 clones in the same slots leaves the records as they were,
 * absent while no fill has happened; the newspaper and the lineup list no fill while it is absent; and no record is written under
 * the harness (WM-114) or with the lineup delegated to the user's manager (WM-257).
 */
export function car071(): void {
  const run = (s: Session, cmd: Command): void => {
    const before = [...held(s).starters]
    const fills = structuredClone(fillsOf(s))
    ok(s, cmd)
    const after = held(s).starters
    if (after.length === before.length && after.every((id, i) => id === before[i])) {
      assert.deepEqual(fillsOf(s), fills, `${cmd.type}: the records stay when the eleven does`)
    }
    if (fillsOf(s) === undefined) {
      assert.deepEqual(newspaperFills(s), [], `${cmd.type}: the newspaper lists no fill`)
      assert.deepEqual(lineupFills(s), [], `${cmd.type}: the lineup lists no fill`)
    }
  }
  const decline = (s: Session): void => {
    const offer = pendingDecisions(s).find((d) => d.kind === 'job-offer')
    if (offer?.kind === 'job-offer') run(s, { type: 'accept-offer', offerId: offer.offerId })
    for (const d of pendingDecisions(s)) if (d.kind === 'negotiation-reply') run(s, { type: 'walk-away', negotiationId: d.negotiationId })
  }

  // the summer window walked and matchdays 1 to 4 played, every bid declined
  const s = inSummer('g280-none')
  for (let n = 0; s.world.phase.kind === 'summer-window'; n++) {
    assert.ok(n < 100, 'the summer window closes')
    decline(s)
    run(s, { type: 'advance-window-day' })
  }
  assert.deepEqual(s.world.phase, { kind: 'matchday', next: 1 })
  for (const md of [1, 2, 3, 4]) {
    assert.deepEqual(s.world.phase, { kind: 'matchday', next: md })
    decline(s)
    run(s, { type: 'play-matchday' })
  }

  // a fresh career at summer-window day 1 with every starter fit: set-lineup and set-tactics leave the records absent
  {
    const fresh = inSummer('g280-none')
    const current = structuredClone(held(fresh))
    const swapped: Lineup = {
      ...current,
      starters: current.starters.map((id, i) => (i === 2 ? current.bench![0] : id)),
      bench: current.bench!.map((id, i) => (i === 0 ? current.starters[2] : id)),
    }
    ok(fresh, { type: 'set-lineup', lineup: swapped })
    assert.equal(fillsOf(fresh), undefined, 'set-lineup leaves the records absent')
    ok(fresh, { type: 'set-tactics', tactics: fresh.world.clubs[userOf(fresh)].tactics })
    assert.equal(fillsOf(fresh), undefined, 'set-tactics leaves the records absent')
  }

  // under the harness (WM-114) no fill is recorded
  {
    const harness = inSummer('g280-none')
    harness.harness = { userAi: true }
    harness.world.clones[held(harness).starters[7]].injuredFor = 3
    ok(harness, { type: 'set-tactics', tactics: harness.world.clubs[userOf(harness)].tactics })
    assert.equal(fillsOf(harness), undefined, 'the harness records no fill')
    delete harness.harness
  }

  // with the lineup delegated to the user's manager (WM-257) no fill is recorded
  {
    const managed = inSummer('g280-none')
    ok(managed, { type: 'delegate', part: 'lineup', on: true })
    managed.world.clones[held(managed).starters[7]].injuredFor = 3
    ok(managed, { type: 'set-tactics', tactics: managed.world.clubs[userOf(managed)].tactics })
    assert.equal(fillsOf(managed), undefined, 'the manager\'s lineup records no fill')
  }
}

/**
 * CAR-072: before matchday 3 an outfield starter who is no captain is suspended in the cup only; the league match fields him, and
 * on the cup day his slot goes to the cup's fill, recorded with matchday 4, reason suspended and both names, listed in the
 * newspaper on the cup day and on matchday 4 while the taker is in the eleven, and none of matchday 4 once matchday 4 is played.
 */
export function car072(before3: () => Session, decline: (s: Session) => void): void {
  let s = before3()
  assert.deepEqual(s.world.phase, { kind: 'matchday', next: 3 }, 'the career before matchday 3')
  const club = s.world.userClubId!
  const cups = s.world.seasonState.cups ?? []
  const cupIndex = cups.findIndex((st) => (st.groups ?? []).some((g) => g.clubIds.includes(club)))
  assert.ok(cupIndex >= 0, 'the user\'s club is in a cup group')
  const k = FIRST_CUP + cupIndex

  const before = structuredClone(held(s))
  const captains = new Set(before.captains ?? [])
  const outfield = before.starters.map((id, i) => ({ id, i })).filter((x) => x.i > 0 && !captains.has(x.id))
  assert.ok(outfield.length > 0, 'an outfield starter who is no captain')
  // the first of them whom the league match leaves fit: a hurt starter's place is filled for the injury
  let banned = outfield[0].id, slot = outfield[0].i
  for (const x of outfield) {
    s = before3()
    ;({ id: banned, i: slot } = x)
    s.world.clones[banned].cards[k] = { yellows: 0, bans: 1 }
    decline(s)
    ok(s, { type: 'play-matchday' })
    if (!s.world.clones[banned].injuredFor) break
  }
  assert.deepEqual(s.world.phase, { kind: 'cup-day', date: 3 }, 'the cup day of date 3')
  assert.ok(!held(s).starters.includes(banned), 'the banned starter left the eleven')
  const taker = held(s).starters[slot]
  assert.notEqual(taker, banned, 'another clone took his slot')
  const record: Fill = { season: s.world.season, matchday: 4, outId: banned, inId: taker, reason: 'suspended' }
  assert.deepEqual((fillsOf(s) ?? []).find((f) => f.outId === banned), record, 'the cup day records the suspended starter\'s fill')
  const view = viewOf(s, record)
  assert.ok(view.outName !== null && view.inName !== null, 'both names are given')
  // a starter hurt in Sunday's league match gives his place on the cup day too, so the lists may hold more lines than the ban's
  const news = runQuery(s, { type: 'newspaper' }) as unknown as FilledNewspaper
  assert.deepEqual((news.lineupFills ?? []).find((l) => l.outId === banned), view, 'the newspaper lists the fill on the cup day')
  assert.deepEqual((lineupFills(s) ?? []).find((l) => l.outId === banned), view, 'the lineup lists the fill on the cup day')
  assertInvariant(s, 'the cup day')

  ok(s, { type: 'play-cup-day' })
  assert.deepEqual(s.world.phase, { kind: 'matchday', next: 4 }, 'matchday 4 after the cup day')
  if (held(s).starters.includes(taker)) {
    const news4 = runQuery(s, { type: 'newspaper' }) as unknown as FilledNewspaper
    assert.deepEqual((news4.lineupFills ?? []).find((l) => l.outId === banned && l.inId === taker), view, 'the line is listed on matchday 4 while the taker is in the eleven')
  }

  decline(s)
  playThrough(s)
  const after = runQuery(s, { type: 'newspaper' }) as unknown as FilledNewspaper
  for (const list of [after.lineupFills ?? [], lineupFills(s) ?? []]) {
    assert.ok(list.every((l) => l.matchday !== 4), 'no matchday 4 line is listed after matchday 4')
  }
}
