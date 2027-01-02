// Executes specs/news.tsv against packages/engine (the Home's news, derived from the world at query time). One 20-club
// career on the synthetic pack is walked once, its world copied at each stop; expected values are recomputed here from the
// schedule, the results, standings and the clones, never read back from news.ts.
import assert from 'node:assert/strict'

import { answer } from '../../packages/engine/harness/metrics.ts'
import {
  FORBIDDEN_KEYS, PRESS, RECORD_ORDER, SECTION_ORDER, WM39, ageOf, applyCommand, assertViewShape, buildDerived, buildPackIndex, careerWorld, collect, createCareer,
  cupGroupFixtures, decodeWorld, divisionOf, drawOffers, fixtureList, harnessAnswer, isSuspended, issueTag, leagueDivisions, nextStep, pendingDecisions, pendingOf, publishIssue, replay,
  rollover as rollOver, runQuery, standings, tieWinner, worldHash, type CupState, type PackIndex, type TransferNews,
  type ClubId, type CloneId, type Command, type EngineEvent, type IssueRecord, type NewsItem, type NewspaperArchiveView, type NewspaperIssueView, type NewspaperView, type Phase,
  type CloneCardView, type Session, type World,
} from '../../packages/engine/src/index.ts'
import { nws027, nws028 } from '../../packages/engine/test/lively-market-rows.ts'
import { nws029 } from '../../packages/engine/test/pre-agreement-rows.ts'
import { jsonOf } from '../../packages/engine/test/codec-rows.ts'
import { MOVE_KINDS, moveOf, nws030, nws031, nws032, nws033, nws034 } from '../../packages/engine/test/season-news-rows.ts'
import { nws036, nws037 } from '../../packages/engine/test/own-deals-rows.ts'
import { nws038, nws039 } from '../../packages/engine/test/news-g286-rows.ts'
import { syntheticRuntimePack, testUser } from '../../packages/engine/test/synthetic-pack.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'
import { almanacClubs, official } from './draft.ts'

const synthetic = buildPackIndex(syntheticRuntimePack(), 'synthetic')

function ok(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
}
function step(s: Session): void {
  for (let d = pendingDecisions(s)[0]; d; d = pendingDecisions(s)[0]) {
    if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
    else ok(s, answer(s))
  }
  const p = s.world.phase
  if (p.kind === 'summer-window' || p.kind === 'winter-window') ok(s, { type: 'advance-window-day' })
  else if (p.kind === 'matchday') ok(s, { type: 'play-matchday' })
  else throw new Error(`no step from ${p.kind}`)
}
const copyOf = (world: World): Session => {
  const w = structuredClone(world)
  return { pack: synthetic, world: w, derived: buildDerived(w), journal: [], version: 0 }
}

let stops: Map<string, World> | null = null
function walk(): Map<string, World> {
  if (stops) return stops
  const at = new Map<string, World>()
  const s = createCareer(synthetic, { seed: 'nws', userClubId: synthetic.league.clubIds[0], ...testUser(synthetic) })
  assert.ok(!('error' in s), JSON.stringify(s))
  ok(s, { type: 'auto-complete-draft' })
  at.set('summer-1', structuredClone(s.world))
  const until = (done: (w: World) => boolean) => { for (let n = 0; !done(s.world); n++) { assert.ok(n < 200); step(s) } }
  until((w) => w.phase.kind === 'matchday')
  at.set('matchday-1', structuredClone(s.world))
  until((w) => w.phase.kind === 'matchday' && w.phase.next === 4)
  at.set('matchday-4', structuredClone(s.world))
  until((w) => w.phase.kind === 'winter-window')
  at.set('winter-1', structuredClone(s.world))
  until((w) => w.phase.kind === 'season-end')
  at.set('summary', structuredClone(s.world))
  stops = at
  return at
}

/** The query on a copy of the stop, checked to leave the session as it was and to pass the view's shape. */
function paper(world: World): { s: Session; v: NewspaperView } {
  const s = copyOf(world)
  const before = { hash: worldHash(s.world), version: s.version, journal: s.journal.length }
  const v = runQuery(s, { type: 'newspaper' }) as NewspaperView
  assert.deepEqual({ hash: worldHash(s.world), version: s.version, journal: s.journal.length }, before, 'the newspaper query changed the session')
  assertViewShape(v)
  assert.equal(v.kind, 'newspaper')
  return { s, v }
}
const playedOf = (label: string): number | null => ({ 'summer-1': null, 'matchday-1': null, 'matchday-4': 3, 'winter-1': 19, summary: 38 })[label] ?? null

function expectedMissing(w: World, clubId: ClubId) {
  return Object.values(w.clones).filter((c) => c.clubId === clubId && (c.injuredFor > 0 || isSuspended(c, 0)))
    .sort((a, b) => a.id - b.id).map((c) => ({ cloneId: c.id, injuredFor: c.injuredFor, suspended: isSuspended(c, 0) }))
}

// ---- The stored issues (NWS-007…NWS-021). One harness career (WM-114: the user's club under the AI rule)
// on the synthetic pack plays season 1, the rollover and season 2 through the API; every command, its phase change and its
// events are kept, and the view of each issue is taken when it is the latest.
interface PressStep { cmd: Command; before: Phase; season: number; events: EngineEvent[]; issues: number }
interface PressWalk {
  s: Session; steps: PressStep[]; journal: Command[]
  latest: Map<string, unknown>                    // `${season}|${tag}` → the issue's view while it was the latest
  season1: IssueRecord[]; season2: IssueRecord[]  // each season's stored issues at its summary
  atSummary1: World; atSummer2: World
}
// the board keeps the user (boardKeepsUser), so no sacking ends the walk
const PRESS_OPTS = { seed: 'nws-press', userClubId: synthetic.league.clubIds[0], ...testUser(synthetic) }
let pressWalkMemo: PressWalk | null = null
function pressWalk(): PressWalk {
  if (pressWalkMemo) return pressWalkMemo
  const s = createCareer(synthetic, PRESS_OPTS) as Session
  s.harness = { userAi: true }
  const steps: PressStep[] = [], latest = new Map<string, unknown>()
  const keep = () => {
    const v = runQuery(s, { type: 'newspaper' }) as NewspaperView
    assertViewShape(v)
    if (v.issue && v.issue.issue !== 'review') latest.set(`${v.issue.season}|${v.issue.tag}`, structuredClone(v.issue))
    else {
      // matchday 38's issue: the summary's review issue leads the Home at once, so its view is taken as published
      const last = s.world.press!.issues.at(-1)!
      const one = runQuery(s, { type: 'newspaper-issue', season: last.key.season, tag: issueTag(last.key) }) as NewspaperIssueView
      latest.set(`${one.issue.season}|${one.issue.tag}`, structuredClone(one.issue))
    }
  }
  keep()
  let season1: IssueRecord[] = [], season2: IssueRecord[] = [], atSummary1: World | null = null, atSummer2: World | null = null
  for (let n = 0; n < 2000; n++) {
    const w = s.world
    if (w.phase.kind === 'season-end' && w.phase.stage.name === 'summary') {
      if (w.season === 1 && !atSummary1) { season1 = structuredClone(w.press!.issues); atSummary1 = structuredClone(w) }
      if (w.season === 2) { season2 = structuredClone(w.press!.issues); break }
    }
    if (w.season === 2 && w.phase.kind === 'summer-window' && !atSummer2) atSummer2 = structuredClone(w)
    const step = nextStep(s, 'season-end')
    const cmd: Command = 'stop' in step ? (step.stop === 'decision' ? harnessAnswer(s) : { type: 'continue' }) : step
    const before = structuredClone(w.phase), season = w.season
    const r = applyCommand(s, cmd)
    assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : r.rejection.code}`)
    steps.push({ cmd, before, season, events: r.events, issues: s.world.press!.issues.length })
    if (r.events.some((e) => e.type === 'issue-published')) keep()
  }
  assert.ok(atSummary1 && atSummer2 && season2.length, 'the walk reached the summary of season 2')
  pressWalkMemo = { s, steps, journal: [...s.journal], latest, season1, season2, atSummary1, atSummer2 }
  return pressWalkMemo
}
const itemsOf = (i: IssueRecord): NewsItem[] => [...(i.lead ? [i.lead] : []), ...i.sections.flatMap((x) => x.items)]
/**
 * WM-113: the press walk's transfer-news events, the career's feed oldest first, and the feed's index of an issue's
 * transfer item. The rollover takes the ended season's items out of the world's news, so an issue's indexes count from the
 * first item of its season.
 */
function careerFeed(): { feed: TransferNews[]; at: (issue: IssueRecord, index: number) => number } {
  const feed = pressWalk().steps.flatMap((st) => st.events.flatMap((e) => (e.type === 'transfer-news' ? [e.item] : [])))
  return { feed, at: (issue, index) => feed.findIndex((n) => n.season === issue.key.season) + index }
}
const sectionOf = (i: IssueRecord, id: string): NewsItem[] => i.sections.find((x) => x.id === id)?.items ?? []
const withoutPress = (w: World): string => { const { press: _, ...rest } = w; return worldHash(rest as World) }

// ---- The World sections of §19.7 (NWS-013, NWS-014, NWS-022, NWS-023). One four-league harness career on the official pack,
// its user club league 0's highest heritage, plays season 1, the rollover and season 2's summer window to day 1; expected values are
// recomputed here from the cups' rounds and groups, the standings and the rollover's events.
interface WorldWalk {
  pack: PackIndex; issues: IssueRecord[]; atSummary: World; review: NewspaperView; rollover: EngineEvent[]; summer2: World; day1: IssueRecord
}
let worldWalkMemo: WorldWalk | null = null
function worldWalk(): WorldWalk {
  if (worldWalkMemo) return worldWalkMemo
  // the board keeps the user (boardKeepsUser), so no sacking ends the walk
  const pack = official(), seed = 'nws-world'
  const heritage = (k: ClubId) => pack.clubById.get(k)!.heritage
  const userClubId = [...careerWorld(pack, seed).leagues[0].clubIds].sort((a, b) => heritage(b) - heritage(a) || a - b)[0]
  const s = createCareer(pack, { seed, league: 0, userClubId, clubs: almanacClubs(), ...testUser(pack) }) as Session
  assert.ok(!('error' in s))
  s.harness = { userAi: true }
  let issues: IssueRecord[] = [], atSummary: World | null = null, review: NewspaperView | null = null, rollover: EngineEvent[] = []
  for (let n = 0; n < 4000; n++) {
    const w = s.world
    if (w.season === 2 && w.phase.kind === 'summer-window') break
    if (w.season === 1 && w.phase.kind === 'season-end' && w.phase.stage.name === 'summary' && !atSummary) {
      issues = structuredClone(w.press!.issues)
      atSummary = structuredClone(w)
      review = structuredClone(runQuery(s, { type: 'newspaper' }) as NewspaperView)
    }
    const step = nextStep(s, 'season-end')
    const cmd: Command = 'stop' in step ? (step.stop === 'decision' ? harnessAnswer(s) : { type: 'continue' }) : step
    const r = applyCommand(s, cmd)
    assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : r.rejection.code}`)
    if (r.events.some((e) => e.type === 'promoted')) rollover = r.events
  }
  assert.ok(atSummary && review && rollover.length, 'the walk reached the rollover')
  const day1 = s.world.press!.issues.find((i) => i.key.kind === 'window' && i.key.day === 1)!
  assert.ok(day1, 'the summer day-1 issue of season 2')
  worldWalkMemo = { pack, issues, atSummary, review, rollover, summer2: structuredClone(s.world), day1 }
  return worldWalkMemo
}
const worldCopy = (pack: PackIndex, world: World): Session => {
  const w = structuredClone(world)
  return { pack, world: w, derived: buildDerived(w), journal: [], version: 0 }
}
/** The matches a cup played on the date after matchday n (matchday 38: its dates 38 and 39), as drawCupDate orders them, each with its date and place. */
function dateMatches(st: CupState, n: number): { date: number; index: number; homeId: ClubId; awayId: ClubId; knockout: boolean; tie: { homeId: ClubId; awayId: ClubId; neutral: boolean; result: never } | null }[] {
  return (n === 38 ? [38, 39] : [n]).flatMap((date): { date: number; index: number; homeId: ClubId; awayId: ClubId; knockout: boolean; tie: { homeId: ClubId; awayId: ClubId; neutral: boolean; result: never } | null }[] => {
    const round = st.rounds.find((r) => r.date === date)
    if (round) return round.ties.map((t, index) => ({ date, index, homeId: t.homeId, awayId: t.awayId, knockout: true, tie: t as never }))
    const q = [3, 5, 8, 10, 13, 15].indexOf(date)
    if (q < 0 || !st.groups) return []
    const matches = st.groups.flatMap((g) => cupGroupFixtures(g).filter((f) => f.matchday === q + 1))
    return matches.map((f, index) => ({ date, index, homeId: f.homeId, awayId: f.awayId, knockout: false, tie: null }))
  })
}
const CUP_DATES = new Set([2, 6, 11, 17, 24, 38, 3, 5, 8, 10, 13, 15, 28])

export const rows: RowExecutors = {
  // a contested purchase in the news (packages/engine/test/lively-market-rows.ts)
  'NWS-027': nws027,
  'NWS-028': nws028,
  'NWS-029': nws029,   // the pre-agreement item (packages/engine/test/pre-agreement-rows.ts)
  // the ended season's news out of the world, its moves kept (packages/engine/test/season-news-rows.ts)
  'NWS-030': nws030,
  'NWS-031': nws031,
  'NWS-032': nws032,
  'NWS-033': nws033,
  'NWS-034': nws034,
  'NWS-036': nws036,   // ownDeals (packages/engine/test/own-deals-rows.ts)
  'NWS-037': nws037,   // negotiations.completed (packages/engine/test/own-deals-rows.ts)
  // the final table before the season's first matchday and the issue numbers (packages/engine/test/news-g286-rows.ts)
  'NWS-038': nws038,
  'NWS-039': nws039,
  // NWS-035 (WM-113, WM-128): the clubs that left the world at the walk's rollover free their clones and the entering clubs
  // draft from the free agents, with no news item; each is a move of season 2's rollover, after its items. The expected moves
  // come from the world at season 1's summary and the rollover's events.
  'NWS-035'() {
    const { pack, atSummary, rollover, summer2 } = worldWalk()
    const at = (id: CloneId, from: ClubId | null, to: ClubId | null) => [2, 'rollover', 0, id, from, to, 0]
    // a clone whose contract expired at the rollover had left before his club did
    const expired = new Set(rollover.flatMap((e) => (e.type === 'transfer-news' && e.item.kind === 'expiry' ? [e.item.cloneId] : [])))
    // the rollover's own moves come in the order they happened, so a clone pre-contracted to a club that leaves the world joins
    // it and is freed by its exit, and one pre-contracted away from it is not
    const clubOf = new Map(Object.values(atSummary.clones).map((c) => [c.id, c.clubId]))
    // WM-128: a leaving club's clones under WM-39's age pass, after the league's exits, to the club that takes its place
    const exits: unknown[][] = [], passed: unknown[][] = [], left: ClubId[] = []
    const staff = (k: ClubId) => Object.values(atSummary.clones).filter((c) => clubOf.get(c.id) === k && c.id in summer2.clones && !expired.has(c.id))
    const young = (id: CloneId) => ageOf(summer2.clones[id], summer2.season) < WM39.eligibleAge
    for (const e of rollover) {
      if (e.type === 'transfer-news') clubOf.set(e.item.cloneId, e.item.toClubId)
      else if (e.type === 'club-left') { left.push(e.clubId); for (const c of staff(e.clubId)) if (!young(c.id)) exits.push(at(c.id, e.clubId, null)) }
      else if (e.type === 'club-entered') { const k = left.shift()!; for (const c of staff(k)) if (young(c.id)) { const m = at(c.id, k, e.clubId); passed.push(m); exits.push(m) } }
    }
    assert.ok(passed.length > 0, `${passed.length} clones passed to an entering club`)
    const picks = rollover.flatMap((e) => (e.type === 'entry-drafted' ? [at(e.cloneId, null, e.clubId)] : []))
    assert.ok(exits.length > 0 && picks.length > 0, `${exits.length} clones freed by the exits, ${picks.length} picks`)
    const recorded = [...exits, ...picks]
    assert.deepEqual(summer2.transfers?.filter((m) => m[0] === 2), recorded, 'the exits\' and the picks\' moves in the order they happened')
    const decoded = decodeWorld(jsonOf(summer2))
    assert.ok(!('errors' in decoded), `the world loads: ${'errors' in decoded ? JSON.stringify(decoded.errors.slice(0, 3)) : ''}`)
    // season 2's moves in the order they happened: the rollover's items, the moves recorded, the window's items
    const items = (summer2.news ?? []).filter((n) => MOVE_KINDS.has(n.kind)).map(moveOf)
    const first = items.findIndex((m) => m[1] !== 'rollover'), k = first < 0 ? items.length : first
    const season2 = [...items.slice(0, k), ...recorded, ...items.slice(k)]
    // WM-276: a loan's or a return's move carries its marker
    const view = (m: unknown[]) => ({ season: m[0], window: m[1], day: m[2], fromClubId: m[4], toClubId: m[5], feeK: m[6], ...(m[7] !== undefined ? { loan: m[7] } : {}) })
    const s = worldCopy(pack, summer2)
    const season1 = (atSummary.news ?? []).filter((n: TransferNews) => MOVE_KINDS.has(n.kind)).map(moveOf)
    const ids = [...new Set(recorded.map((m) => m[3] as CloneId))]
    const both = ids.filter((id) => recorded.filter((m) => m[3] === id).length === 2)
    for (const id of ids) {
      const card = runQuery(s, { type: 'clone', cloneId: id }) as CloneCardView
      assert.deepEqual(card.transfers, [...season1, ...season2].filter((m) => m[3] === id).map(view), `clone ${id}'s card`)
    }
    // the next rollover keeps season 2's moves in that order
    rollOver(s)
    assert.deepEqual(s.world.transfers!.filter((m) => m[0] === 2), season2, 'season 2\'s moves kept in order')
    assert.ok(ids.length > 0, `${ids.length} clones with a move recorded, ${both.length} freed and drafted`)
  },
  'NWS-001'() {
    for (const [label, world] of walk()) assert.equal(paper(world).v.played, playedOf(label), label)
  },

  'NWS-002'() {
    for (const [label, world] of walk()) {
      const { v } = paper(world)
      if (label === 'summary') { assert.equal(v.kickoff, null); continue }
      const user = world.userClubId!
      const md = world.phase.kind === 'matchday' ? world.phase.next : world.phase.kind === 'winter-window' ? 20 : 1
      const f = fixtureList(world, 0).find((x) => x.matchday === md && (x.homeId === user || x.awayId === user))!
      const k = v.kickoff!
      assert.ok(k, label)
      assert.equal(k.matchday, md)
      assert.equal(k.home, f.homeId === user)
      const upTo = playedOf(label) ?? 0
      const table = standings(world, upTo, 0)
      const results = world.seasonState.divisions[0].results
      for (const [club, id] of [[k.own, user], [k.opponent, f.homeId === user ? f.awayId : f.homeId]] as const) {
        assert.equal(club.clubId, id)
        const i = table.findIndex((r) => r.clubId === id)
        assert.equal(club.position, i + 1)
        assert.equal(club.points, table[i].points)
        const mine = fixtureList(world, 0).filter((x) => x.matchday <= upTo && results[x.index] && (x.homeId === id || x.awayId === id)).slice(-5)
        assert.deepEqual(club.last, mine.map((x) => {
          const r = results[x.index]!, own = x.homeId === id ? r.homeGoals : r.awayGoals, other = x.homeId === id ? r.awayGoals : r.homeGoals
          return own > other ? 'W' : own < other ? 'L' : 'D'
        }))
        assert.ok(club.last.length === Math.min(5, upTo), `${label}: ${club.last.length} results`)
      }
    }
  },

  'NWS-003'() {
    const world = structuredClone(walk().get('matchday-4')!)
    const user = world.userClubId!
    const own = Object.values(world.clones).filter((c) => c.clubId === user && ageOf(c, world.season) >= WM39.eligibleAge && c.injuredFor === 0).sort((a, b) => a.id - b.id)
    own[0].injuredFor = 2
    own[1].cards[0] = { yellows: 0, bans: 1 }
    const { v } = paper(world)
    const k = v.kickoff!
    const strip = (xs: { cloneId: number; injuredFor: number; suspended: boolean }[]) => xs.map(({ cloneId, injuredFor, suspended }) => ({ cloneId, injuredFor, suspended }))
    assert.deepEqual(strip(k.ownMissing), expectedMissing(world, user))
    assert.ok(k.ownMissing.some((m) => m.cloneId === own[0].id && m.injuredFor === 2 && !m.suspended))
    assert.ok(k.ownMissing.some((m) => m.cloneId === own[1].id && m.suspended))
    assert.deepEqual(strip(v.injuries), expectedMissing(world, user).filter((m) => m.injuredFor > 0))
    assert.deepEqual(strip(k.opponentMissing), expectedMissing(world, k.opponent.clubId as ClubId))
  },

  'NWS-004'() {
    const world = walk().get('matchday-4')!
    const { v } = paper(world)
    const user = world.userClubId!
    const results = world.seasonState.divisions[0].results
    const md3 = fixtureList(world, 0).filter((f) => f.matchday === 3)
    const own = md3.find((f) => f.homeId === user || f.awayId === user)!
    const r = results[own.index]!
    // the score and the scorers; the rest of the match report (each goal's minute, the sendings-off, the injuries) is UI-457's
    const { homeId, awayId, homeGoals, awayGoals, scorers } = v.result ?? {}
    assert.deepEqual(v.result && { homeId, awayId, homeGoals, awayGoals, scorers: scorers!.map((g) => ({ cloneId: g.cloneId, side: g.side })) },
      { homeId: own.homeId, awayId: own.awayId, homeGoals: r.homeGoals, awayGoals: r.awayGoals, scorers: r.scorers.map((g) => ({ cloneId: g.cloneId, side: g.side })) })
    assert.deepEqual(v.round.map((x) => [x.homeId, x.awayId, x.homeGoals, x.awayGoals]),
      md3.filter((f) => f !== own).map((f) => [f.homeId, f.awayId, results[f.index]!.homeGoals, results[f.index]!.awayGoals]))
    assert.equal(v.round.length, 9)
    const table = standings(world, 3, 0)
    const at = table.findIndex((x) => x.clubId === user)
    const keep = table.flatMap((x, i) => (i < 3 || i >= table.length - 3 || Math.abs(i - at) <= 1 ? [{ position: i + 1, clubId: x.clubId, played: x.played, points: x.points }] : []))
    assert.deepEqual(v.table, keep)
  },

  'NWS-005'() {
    const world = structuredClone(walk().get('winter-1')!)
    const user = world.userClubId!
    const [a, b] = synthetic.league.clubIds.filter((k) => k !== user)
    const clones = Object.values(world.clones).filter((c) => c.clubId !== null).sort((x, y) => x.id - y.id)
    const item = (i: number, kind: 'purchase' | 'free-agent' | 'renewal' | 'upkeep' | 'release', from: ClubId | null, to: ClubId | null, season = world.season) =>
      ({ season, window: 'summer' as const, day: 1 + i, kind, cloneId: clones[i].id, fromClubId: from, toClubId: to, feeK: 100 * i, wageK: 5, years: 2, name: null })
    // the season's AI deals and the user's moves, a renewal and an upkeep of the user's, and a deal of the season before
    world.news = [
      item(0, 'purchase', a, b, world.season - 1),
      ...[1, 2, 3, 4, 5, 6, 7].map((i) => item(i, i % 2 ? 'purchase' : 'free-agent', i % 2 ? a : null, b)),
      item(8, 'purchase', a, user), item(9, 'renewal', user, user), item(10, 'upkeep', user, user), item(11, 'release', user, null), item(12, 'release', a, null),
    ]
    const { v } = paper(world)
    const key = (n: { cloneId: number; kind: string }) => `${n.cloneId}:${n.kind}`
    assert.deepEqual(v.deals.map(key), [item(11, 'release', user, null), item(8, 'purchase', a, user), ...[7, 6, 5, 4, 3].map((i) => item(i, i % 2 ? 'purchase' : 'free-agent', null, b))].map(key))
    assert.ok(v.deals.every((d) => d.season === world.season))
  },

  'NWS-006'() {
    const world = structuredClone(walk().get('summer-1')!)
    world.userClubId = null
    world.noClub = { league: 0, offers: [] }
    const { v } = paper(world)
    assert.equal(v.kickoff, null)
    assert.equal(v.result, null)
    assert.deepEqual(v.injuries, [])
    assert.deepEqual(v.negotiations, [])
    const banned = [...FORBIDDEN_KEYS, 'rating', 'ratings', 'condition']
    // the user-match item of an issue carries its starters' ratings (WM-68), the one place the paper may (NWS-008)
    const walkKeys = (x: unknown): void => {
      if (Array.isArray(x)) x.forEach(walkKeys)
      else if (x && typeof x === 'object') {
        if ((x as { kind?: unknown }).kind === 'user-match') return
        for (const [k, val] of Object.entries(x)) { assert.ok(!banned.includes(k), `key ${k}`); walkKeys(val) }
      }
    }
    for (const w of walk().values()) walkKeys(paper(w).v)
  },

  'NWS-007'() {
    const { s, journal } = pressWalk()
    // the same career with the paper switched off: publication never changes any other part of the world
    const off = createCareer(synthetic, PRESS_OPTS) as Session
    delete off.world.press
    off.harness = { userAi: true }
    for (const cmd of journal) assert.ok(applyCommand(off, cmd).ok, cmd.type)
    assert.equal(off.world.press, undefined)
    assert.equal(withoutPress(s.world), worldHash(off.world))
    // replaying the journal reproduces press (P1)
    const again = createCareer(synthetic, PRESS_OPTS) as Session
    again.harness = { userAi: true }
    for (const cmd of journal) assert.ok(applyCommand(again, cmd).ok, cmd.type)
    assert.deepEqual(again.world.press, s.world.press)
    assert.equal(worldHash(again.world), worldHash(s.world))
    // a replay through replay(), without the harness, from the first commands: press equal to the live session's at that point
    const live = createCareer(synthetic, PRESS_OPTS) as Session
    assert.ok(applyCommand(live, { type: 'auto-complete-draft' }).ok)
    assert.deepEqual(replay(synthetic, PRESS_OPTS, live.journal).world.press, live.world.press)
  },

  'NWS-008'() {
    const { atSummary1, atSummer2, s } = pressWalk()
    const ratingKeys = (x: unknown, inside: boolean, at: string): void => {
      if (Array.isArray(x)) return x.forEach((y, i) => ratingKeys(y, inside, `${at}[${i}]`))
      if (!x || typeof x !== 'object') return
      const here = inside || (x as { kind?: unknown }).kind === 'user-match'
      for (const [k, v] of Object.entries(x)) {
        if (k === 'rating' || k === 'ratings') assert.ok(here, `${at}.${k} outside the user-match item`)
        assert.ok(!['condition', 'draftScore', 'strength', 'statureScore'].includes(k), `${at}.${k}`)
        ratingKeys(v, here, `${at}.${k}`)
      }
    }
    for (const w of [...walk().values(), atSummary1, atSummer2, s.world]) {
      const c = copyOf(w)
      for (const q of [{ type: 'newspaper' }, { type: 'newspaper-archive' }, { type: 'transfers' }] as const) {
        const v = runQuery(c, q)
        assertViewShape(v)
        ratingKeys(v, false, q.type)
      }
    }
    // a user-match item names its starters' ratings in lineup order
    const md = [...pressWalk().latest.values()].map((i) => (i as NewspaperIssueView['issue']).lead).find((l) => l?.kind === 'user-match')
    assert.ok(md && md.kind === 'user-match' && md.ratings.length === 11, 'a lead user-match with 11 starters rated')
  },

  'NWS-009'() {
    const { latest, atSummary1 } = pressWalk()
    // every issue of season 1 reads in the archive at the summary as it read when it was the latest, and after a JSON round trip
    const round = JSON.parse(JSON.stringify({ ...atSummary1, clones: Object.fromEntries(Object.entries(atSummary1.clones).map(([k, c]) => [k, { ...c, potential: Array.from(c.potential) }])) }))
    for (const [k, c] of Object.entries(round.clones as Record<string, { potential: number[] }>)) (round.clones as Record<string, unknown>)[k] = { ...c, potential: Uint8Array.from(c.potential) }
    for (const w of [atSummary1, round as World]) {
      const archive = runQuery(copyOf(w), { type: 'newspaper-archive' }) as NewspaperArchiveView
      let n = 0
      for (const issue of archive.issues.filter((i) => i.issue !== 'review')) {
        assert.deepEqual(issue, latest.get(`${issue.season}|${issue.tag}`), `${issue.tag}`)
        const one = runQuery(copyOf(w), { type: 'newspaper-issue', season: issue.season, tag: issue.tag }) as NewspaperIssueView
        assert.deepEqual(one.issue, issue)
        n++
      }
      assert.equal(n, 55)
    }
  },

  'NWS-010'() {
    const { atSummary1, atSummer2 } = pressWalk()
    const a1 = runQuery(copyOf(atSummary1), { type: 'newspaper-archive' }) as NewspaperArchiveView
    assert.deepEqual(a1.issues.map((i) => i.tag), ['r', ...[...atSummary1.press!.issues].reverse().map((i) => issueTag(i.key))])
    assert.equal(a1.issues[0].season, 1)
    // after the rollover: season 2's issues, newest first, then the review of season 1; press holds season 2 only
    assert.ok(atSummer2.press!.issues.every((i) => i.key.season === 2))
    const a2 = runQuery(copyOf(atSummer2), { type: 'newspaper-archive' }) as NewspaperArchiveView
    assert.deepEqual(a2.issues.map((i) => `${i.season}|${i.tag}`), [...[...atSummer2.press!.issues].reverse().map((i) => `2|${issueTag(i.key)}`), '1|r'])
    assert.equal(a2.issues.at(-1)!.lead?.kind, 'champion')
  },

  'NWS-011'() {
    const { season1, season2 } = pressWalk()
    const recs = (issues: IssueRecord[]) => issues.flatMap((i) => itemsOf(i).filter((x): x is Extract<NewsItem, { kind: 'record' }> => x.kind === 'record').map((r) => ({ r, i })))
    for (const issues of [season1, season2]) {
      const all = recs(issues)
      for (const { r } of all) assert.ok(RECORD_ORDER.includes(r.record))
      const goals = all.filter(({ r }) => r.record === 'season-goals').map(({ r }) => r.cloneId)
      assert.equal(new Set(goals).size, goals.length, 'season-goals once per clone per season')
      for (const { r } of all.filter(({ r }) => r.record === 'career-goals')) assert.ok(r.value > 0 && r.value % PRESS.careerGoalsStep === 0)
      const wins = all.filter(({ r }) => r.record === 'biggest-win').map(({ r }) => r.value)
      assert.ok(wins.every((v, i) => v >= PRESS.bigWin && (i === 0 || v > wins[i - 1])), `biggest wins ${wins}`)
      for (const { r } of all.filter(({ r }) => r.record === 'unbeaten-run')) assert.ok(r.value >= PRESS.unbeatenFrom && (r.value - PRESS.unbeatenFrom) % PRESS.unbeatenStep === 0)
      // records follow the record order within a section
      for (const i of issues) {
        const order = sectionOf(i, 'records').filter((x) => x.kind === 'record').map((x) => RECORD_ORDER.indexOf((x as Extract<NewsItem, { kind: 'record' }>).record))
        assert.deepEqual(order, [...order].sort((a, b) => a - b))
      }
    }
    // biggest-win recomputed from season 1's results: each matchday whose largest margin of 4 or more beats every earlier one
    const res = (season1.length && pressWalk().atSummary1.seasonState.divisions[0].results) || []
    const fx = fixtureList(pressWalk().atSummary1, 0)
    let best = 0
    const expected: number[] = []
    for (let md = 1; md <= 38; md++) {
      const today = Math.max(0, ...fx.filter((f) => f.matchday === md && res[f.index]).map((f) => Math.abs(res[f.index]!.homeGoals - res[f.index]!.awayGoals)))
      if (today >= PRESS.bigWin && today > best) expected.push(today)
      best = Math.max(best, today)
    }
    assert.deepEqual(recs(season1).filter(({ r }) => r.record === 'biggest-win').map(({ r }) => r.value), expected)
    // record-fee: strictly rising over the career, each above every earlier purchase fee
    const news = careerFeed().feed
    const fees = [...season1, ...season2].flatMap(itemsOf).filter((x): x is Extract<NewsItem, { kind: 'record' }> => x.kind === 'record' && x.record === 'record-fee')
    let top = 0
    const want = news.flatMap((n) => { if (n.kind !== 'purchase') return []; const hit = n.feeK > top; top = Math.max(top, n.feeK); return hit ? [n.feeK] : [] })
    // an issue shows at most PRESS.caps.records records and counts the rest in a `more` item, so the shown fees are
    // the rising list's tail in order, less at most the records the issues count as more
    const from = want.length - fees.length - [...season1, ...season2].reduce((t, i) => t + sectionOf(i, 'records')
      .reduce((u, x) => u + (x.kind === 'more' ? (x as Extract<NewsItem, { kind: 'more' }>).count : 0), 0), 0)
    const tail = want.slice(Math.max(0, want.indexOf(fees[0]?.value ?? -1)))
    assert.ok(fees.length === 0 || want.indexOf(fees[0].value) >= Math.max(0, from), 'the shown fees start no earlier than the counted records allow')
    let at = 0
    for (const f of fees) { at = tail.indexOf(f.value, at); assert.ok(at >= 0, `record-fee ${f.value} in the rising list`); at++ }
    assert.equal(fees.at(-1)?.value, want.at(-1), 'the last record fee is the career\'s highest purchase fee')
  },

  'NWS-012'() {
    const { season1, season2, s } = pressWalk()
    const user = s.world.userClubId!
    for (const [issues, w] of [[season1, pressWalk().atSummary1], [season2, s.world]] as const) {
      issues.forEach((issue, k) => {
        const legend = sectionOf(issue, 'legend')[0]
        if (!legend || legend.kind !== 'legend') return
        const others = itemsOf(issue).filter((x) => x !== legend)
        // the clones the issue names: its items' clones, the clone of each transfer and the scorers of the user's match
        const named = new Set(others.flatMap((x): number[] => {
          if (x.kind === 'transfer') return [w.news![x.index].cloneId]
          if (x.kind === 'user-match') return w.seasonState.divisions[x.division].results[x.fixture]!.scorers.flatMap((g) => (g.cloneId === null ? [] : [g.cloneId]))
          return 'cloneId' in x && x.cloneId !== null ? [x.cloneId] : []
        }))
        if (named.size) assert.ok(named.has(legend.cloneId), `${issueTag(issue.key)}: the legend's clone is named in the issue`)
        // the harness plays the user's club under the AI rule, so AI clubs may buy its listed clones from season 1 (WM-109 need (4))
        else if (!(w.news ?? []).some((n) => n.cloneId === legend.cloneId && n.fromClubId === user)) assert.equal(w.clones[legend.cloneId]?.clubId ?? user, user, `${issueTag(issue.key)}: the user's clone`)
        const prior = issues.slice(Math.max(0, k - PRESS.legendRepeatGap), k).flatMap((i) => sectionOf(i, 'legend')).map((x) => (x as { dnaId: number }).dnaId)
        assert.ok(!prior.includes(legend.dnaId), `${issueTag(issue.key)} repeats a DNA of the previous ${PRESS.legendRepeatGap} issues`)
      })
    }
    // the draft issue's legend is one of the user's clones
    const draft = season1[0]
    assert.equal(draft.key.kind, 'draft')
    const dl = sectionOf(draft, 'legend')[0]
    assert.ok(dl && dl.kind === 'legend')
    // DEC-12: with its DNA missing from the pack the item is dropped and the rest of the issue stays
    const raw = syntheticRuntimePack()
    const pack = buildPackIndex({ ...raw, players: raw.players.filter((p) => p.person !== dl.dnaId), people: raw.people.filter((p) => p.id !== dl.dnaId) }, 'synthetic')
    const w = structuredClone(pressWalk().atSummary1)
    w.phase = { kind: 'matchday', next: 1 }
    w.press!.issues = [season1[0]]
    const v = runQuery({ pack, world: w, derived: buildDerived(w), journal: [], version: 0 }, { type: 'newspaper' }) as NewspaperView
    assert.ok(v.issue && !v.issue.sections.some((x) => x.id === 'legend'))
    assert.equal(v.issue.lead?.kind, 'draft-open')
    void user
  },

  'NWS-013'() {
    const { issues, atSummary: w } = worldWalk()
    const user = w.userClubId!
    const secunda = (k: ClubId) => divisionOf(w, k) % 2 === 1
    let userDates = 0, upsets = 0
    for (const i of issues) {
      if (i.key.kind !== 'matchday') continue
      const n = i.key.matchday
      const got = sectionOf(i, 'cups')
      if (!CUP_DATES.has(n)) { assert.equal(got.length, 0, `m${n}: no cup date`); continue }
      const mine: string[] = [], ups: string[] = [], rest: string[] = []
      for (const st of w.seasonState.cups!) {
        const inCup = st.cup.kind === 'league' ? st.cup.league === Math.floor(divisionOf(w, user) / 2) : !!st.groups?.some((g) => g.clubIds.includes(user))
        dateMatches(st, n).forEach((m) => {
          const key = `${JSON.stringify(st.cup)}:${m.date}:${m.index}`
          if (m.homeId === user || m.awayId === user) mine.push(key)
          else if (m.knockout && secunda(tieWinner(m.tie!)) && !secunda(tieWinner(m.tie!) === m.homeId ? m.awayId : m.homeId)) ups.push(key)
          else if (inCup) rest.push(key)
        })
      }
      const others = [...ups, ...rest]
      const expected = [...mine, ...others.slice(0, 4)]
      const body = got.filter((x) => x.kind === 'cup-match').map((x) => { const c = x as Extract<NewsItem, { kind: 'cup-match' }>; return `${JSON.stringify(c.cup)}:${c.date}:${c.index}` })
      assert.deepEqual(body, expected, `m${n}: the cups section`)
      const more = got.find((x) => x.kind === 'more') as Extract<NewsItem, { kind: 'more' }> | undefined
      assert.equal(more?.count ?? 0, Math.max(0, others.length - 4), `m${n}: more`)
      if (mine.length) userDates++
      upsets += ups.length
      if (got.length) {
        const view = runQuery(worldCopy(worldWalk().pack, w), { type: 'newspaper-issue', season: 1, tag: `m${n}` }) as NewspaperIssueView
        assertViewShape(view)
        const cups = view.issue.sections.find((x) => x.id === 'cups')!.items.filter((x) => x.kind === 'cup-match') as Extract<NewspaperIssueView['issue']['sections'][number]['items'][number], { kind: 'cup-match' }>[]
        assert.deepEqual(cups.map((c) => c.case), [...mine.map(() => 'user'), ...ups.slice(0, 4).map(() => 'upset'), ...rest.slice(0, Math.max(0, 4 - ups.length)).map(() => 'tie')], `m${n}: cases`)
        for (const c of cups.filter((x) => x.case === 'user')) assert.ok(c.homeId === user || c.awayId === user)
      }
    }
    assert.ok(userDates > 0, 'the user played a cup date')
    assert.ok(upsets > 0, 'a Liga Secunda club beat a Liga Prima club')
  },

  'NWS-014'() {
    const { review, rollover, day1, pack } = worldWalk()
    const order = ['promoted', 'relegated', 'club-left', 'club-entered']
    const expected = rollover.flatMap((e) => (order.includes(e.type) ? [e as { type: string; clubId: ClubId; league: number }] : []))
      .map((e, at) => ({ e, at })).sort((a, b) => a.e.league - b.e.league || order.indexOf(a.e.type) - order.indexOf(b.e.type) || a.at - b.at)
      .map(({ e }) => ({ case: { promoted: 'promoted', relegated: 'relegated', 'club-left': 'left', 'club-entered': 'entered' }[e.type as string], clubId: e.clubId, league: e.league }))
    for (let l = 0; l < 4; l++) assert.equal(expected.filter((m) => m.league === l).length, 12, `league ${l}: 12 moves`)
    const fromReview = review.issue!.sections.find((x) => x.id === 'moves')?.items ?? []
    assert.equal(review.issue!.issue, 'review')
    assert.deepEqual(fromReview.map((m) => m.kind === 'move' ? { case: m.case, clubId: m.clubId, league: m.league } : null), expected, 'the review issue')
    assert.deepEqual(sectionOf(day1, 'moves').map((m) => m.kind === 'move' ? { case: m.move, clubId: m.clubId, league: m.league } : null), expected, 'the summer day-1 issue')
    for (const m of fromReview) {
      assert.ok(m.kind === 'move' && m.club, 'named')
      if (m.kind === 'move') assert.equal(m.club!.name, pack.clubById.get(m.clubId as ClubId)!.name)
    }
  },

  'NWS-015'() {
    const { atSummer2 } = pressWalk()
    const w = atSummer2, user = w.userClubId!
    const issue = w.press!.issues.find((i) => i.key.kind === 'window' && i.key.day === 1)!
    const retired = w.history.lastRollover!.retired
    assert.ok(retired.length > 0, 'clones retired at the rollover')
    const items = sectionOf(issue, 'retirements')
    const shown = items.filter((x) => x.kind === 'retired')
    const more = items.find((x) => x.kind === 'more')
    const own = retired.filter((r) => r.clubId === user).length
    assert.equal(shown.length, Math.min(retired.length, own + PRESS.caps.retirements))
    assert.equal(more ? (more as { count: number }).count : 0, retired.length - shown.length)
    const v = runQuery(copyOf(w), { type: 'newspaper-issue', season: 2, tag: 's1' }) as NewspaperIssueView
    const views = v.issue.sections.find((x) => x.id === 'retirements')!.items.filter((x) => x.kind === 'retired')
    for (const item of views) {
      if (item.kind !== 'retired') continue
      const rec = w.history.retired[item.cloneId as never]
      assert.ok(rec, `record of ${item.cloneId}`)
      assert.equal(item.case, rec.trophies.length ? 'honours' : 'plain')
      assert.equal(item.seasons, rec.seasons.length)
      assert.equal(item.starts, rec.seasons.reduce((a, r) => a + r.starts, 0))
      assert.equal(item.goals, rec.seasons.reduce((a, r) => a + r.goals, 0))
      assert.equal(item.trophies, rec.trophies.length)
      assert.deepEqual(item.clubs, [...new Set(rec.seasons.flatMap((r) => (r.clubId === null ? [] : [r.clubId])))])
      assert.equal(item.name?.dnaCode, rec.name.dnaCode)
      assert.equal(item.age, retired.find((r) => r.cloneId === item.cloneId)!.age)
    }
  },

  'NWS-016'() {
    const { steps, season1, season2 } = pressWalk()
    assert.equal(season1[0].key.kind, 'draft')
    assert.equal(season1[0].number, 0)
    for (const st of steps) {
      const published = st.events.filter((e) => e.type === 'issue-published').length
      const after = steps[steps.indexOf(st) + 1]?.before
      const b = st.before
      let due = false
      if (b.kind === 'matchday' && st.cmd.type === 'play-matchday') due = true
      if (!due && after && (after.kind === 'summer-window' || after.kind === 'winter-window') && !(b.kind === after.kind && b.day === after.day)) {
        due = (after.kind === 'summer-window' ? PRESS.summerDays : PRESS.winterDays).includes(after.day)
      }
      if (after) assert.equal(published, due ? 1 : 0, `${st.cmd.type} from ${b.kind} ${JSON.stringify(b).slice(0, 60)}`)
    }
    assert.equal(season1.length, 55)
    assert.equal(season2.length, 54)
    for (const issues of [season1, season2]) {
      const numbers = issues.filter((i) => i.key.kind !== 'draft').map((i) => i.number)
      assert.deepEqual(numbers, numbers.map((_, i) => i + 1))
      assert.equal(issues.filter((i) => i.key.kind === 'matchday').length, 38)
      assert.deepEqual(issues.filter((i) => i.key.kind === 'window').map((i) => issueTag(i.key)),
        [...PRESS.summerDays.map((d) => `s${d}`), ...PRESS.winterDays.map((d) => `w${d}`)])
    }
  },

  'NWS-017'() {
    const { season1, season2, atSummary1, s } = pressWalk()
    const check = (issues: IssueRecord[], w: World) => {
      const user = w.userClubId!
      const decided = (n: number) => { if (n < 1) return false; const t = standings(w, n, 0); return t[0].points - t[1].points > 3 * (38 - n) }
      for (const i of issues) {
        if (i.key.kind === 'matchday') {
          const n = i.key.matchday
          if (decided(n) && !decided(n - 1)) assert.equal(i.lead?.kind, 'title', `m${n}`)
          else {
            assert.equal(i.lead?.kind, 'user-match', `m${n}`)
            const f = fixtureList(w, 0).find((x) => x.index === (i.lead as { fixture: number }).fixture)!
            assert.ok(f.matchday === n && (f.homeId === user || f.awayId === user))
          }
        } else if (i.key.kind === 'window') {
          const last = i.key.window === 'summer' ? 21 : 10
          const allowed = ['transfer', 'record', ...(i.key.day === last ? ['window-close'] : []), ...(i.key.day === 1 ? ['window-open'] : [])]
          if (i.lead) assert.ok(allowed.includes(i.lead.kind), `${issueTag(i.key)} lead ${i.lead.kind}`)
          if (i.key.day === last && i.lead?.kind !== 'transfer' && i.lead?.kind !== 'record') assert.equal(i.lead?.kind, 'window-close')
        } else assert.equal(i.lead?.kind, 'draft-open')
      }
    }
    check(season1, atSummary1)
    check(season2, s.world)
    const v = runQuery(copyOf(atSummary1), { type: 'newspaper' }) as NewspaperView
    assert.equal(v.issue?.issue, 'review')
    assert.equal(v.issue?.lead?.kind, 'champion')
    assert.equal((v.issue!.lead as { clubId: number }).clubId, standings(atSummary1, Infinity, 0)[0].clubId)
  },

  'NWS-018'() {
    const { season1, season2, s } = pressWalk()
    const user = s.world.userClubId!
    const { feed, at } = careerFeed()
    const caps: Record<string, number> = PRESS.caps
    const order: readonly string[] = SECTION_ORDER
    for (const i of [...season1, ...season2]) {
      const ids = i.sections.map((x) => x.id)
      assert.deepEqual(ids, [...ids].sort((a, b) => order.indexOf(a) - order.indexOf(b)), issueTag(i.key))
      const news = (x: Extract<NewsItem, { kind: 'transfer' }>) => feed[at(i, x.index)]
      for (const sec of i.sections) {
        assert.ok(sec.items.length > 0)
        const mores = sec.items.filter((x) => x.kind === 'more')
        assert.ok(mores.length <= 1 && (mores.length === 0 || sec.items.at(-1) === mores[0]), `${issueTag(i.key)} ${sec.id}: one more, last`)
        const body = sec.items.filter((x) => x.kind !== 'more' && x.kind !== 'window-open' && x.kind !== 'contracts-ending')
        const own = (x: NewsItem) => (x.kind === 'transfer' ? [news(x).fromClubId, news(x).toClubId].includes(user) : 'clubId' in x && x.clubId === user)
        if (sec.id in caps && sec.id !== 'records') {
          assert.ok(body.filter((x) => !own(x)).length <= caps[sec.id], `${sec.id} cap`)
          const firstOther = body.findIndex((x) => !own(x))
          assert.ok(firstOther < 0 || body.slice(firstOther).every((x) => !own(x) || sec.id === 'growth'), `${sec.id}: the user's club first`)
        }
        if (sec.id === 'market') {
          const others = body.filter((x) => !own(x)).map((x) => news(x as Extract<NewsItem, { kind: 'transfer' }>))
          for (let k = 1; k < others.length; k++) {
            const a = others[k - 1], b = others[k]
            // a pre-agreement and its move can share an issue with the same fee, wage and clone, kept in the feed's order
            assert.ok(a.feeK > b.feeK || (a.feeK === b.feeK && (a.wageK > b.wageK || (a.wageK === b.wageK && a.cloneId <= b.cloneId))), 'market order')
          }
        }
        if (sec.id === 'injuries') {
          const others = body.filter((x) => !own(x)) as Extract<NewsItem, { kind: 'injury' }>[]
          for (let k = 1; k < others.length; k++) assert.ok(others[k - 1].matchdays > others[k].matchdays || (others[k - 1].matchdays === others[k].matchdays && others[k - 1].cloneId < others[k].cloneId))
        }
        if (sec.id === 'records') assert.ok(body.length <= PRESS.caps.records)
      }
      if (i.lead) assert.ok(!i.sections.some((x) => x.items.includes(i.lead!)) && !i.sections.some((x) => x.items.some((y) => JSON.stringify(y) === JSON.stringify(i.lead))), `${issueTag(i.key)}: the lead repeats`)
    }
  },

  'NWS-019'() {
    const { season1, season2, s, steps } = pressWalk()
    const news = s.world.news ?? []
    const { feed, at } = careerFeed()
    const counted = new Map<number, number>()
    let mores = 0
    for (const i of [...season1, ...season2]) {
      for (const x of itemsOf(i)) if (x.kind === 'transfer') counted.set(at(i, x.index), (counted.get(at(i, x.index)) ?? 0) + 1)
      for (const x of sectionOf(i, 'market')) if (x.kind === 'more') mores += x.count
    }
    // the world's cursor counts from season 2's first item, the rollover having taken season 1's out
    const end = feed.filter((n) => n.season < s.world.season).length + s.world.press!.newsCursor
    // a sale that fell through, talks taken over and talks that ended chose-other are told on page 100's market, never in an issue
    const elsewhere = (n: TransferNews) => n.kind === 'fell-through' || n.kind === 'taken-over' || n.kind === 'chose-other'
    assert.ok([...counted.values()].every((c) => c === 1), 'each item selected at most once')
    assert.ok([...counted.keys()].every((k) => !elsewhere(feed[k])), 'no issue tells an item of page 100\'s market')
    assert.equal(counted.size + mores, feed.slice(0, end).filter((n) => !elsewhere(n)).length, 'every other item up to the last cursor counted once, selected or in a more count')
    assert.ok(s.world.press!.newsCursor <= news.length)
    // deadline-day deals: the items made by the deadline day's commands reach the next matchday's issue
    const deadline = steps.findIndex((st) => st.before.kind === 'summer-window' && st.before.day === 21 && st.season === 1)
    const dayNews = steps[deadline].events.filter((e) => e.type === 'transfer-news').length
    const m1 = season1.find((i) => i.key.kind === 'matchday' && i.key.matchday === 1)!
    if (dayNews) assert.ok(sectionOf(m1, 'market').length > 0 || m1.lead?.kind === 'transfer')
  },

  'NWS-020'() {
    const { season1, season2, s } = pressWalk()
    const user = s.world.userClubId!
    let seen = 0
    for (const i of [...season1, ...season2]) {
      const items = sectionOf(i, 'growth').filter((x): x is Extract<NewsItem, { kind: 'stars' }> => x.kind === 'stars')
      const others = items.filter((x) => x.clubId !== user)
      assert.ok(others.length <= PRESS.caps.growth)
      for (const o of others) assert.ok(o.age <= PRESS.growthAge && o.changes.some((c) => c.to > c.from))
      const top = (x: typeof others[number]) => Math.max(...x.changes.filter((c) => c.to > c.from).map((c) => c.to))
      for (let k = 1; k < others.length; k++) assert.ok(top(others[k - 1]) > top(others[k]) || (top(others[k - 1]) === top(others[k]) && others[k - 1].cloneId < others[k].cloneId))
      seen += items.length
    }
    assert.ok(seen > 0, 'star changes reached the paper')
    // every star change of the user's clones on matchday n is in issue m<n>: from the walk's events
    for (const st of pressWalk().steps) {
      if (st.cmd.type !== 'play-matchday' || st.before.kind !== 'matchday') continue
      const own = new Set(st.events.filter((e) => e.type === 'stars-changed' && e.clubId === user).map((e) => (e as { cloneId: number }).cloneId))
      if (!own.size) continue
      const issue = (st.season === 1 ? season1 : season2).find((i) => i.key.kind === 'matchday' && i.key.matchday === (st.before as { next: number }).next)!
      const listed = new Set(sectionOf(issue, 'growth').filter((x) => x.kind === 'stars').map((x) => (x as { cloneId: number }).cloneId))
      for (const id of own) assert.ok(listed.has(id), `user clone ${id} on ${issueTag(issue.key)}`)
    }
  },

  'NWS-021'() {
    const world = structuredClone(walk().get('summer-1')!)
    const user = world.userClubId!
    const mine = Object.values(world.clones).filter((c) => c.clubId === user && c.contract && !c.contract.academy).sort((a, b) => a.id - b.id)
    mine[0].contract!.untilSeason = world.season
    mine[1].contract!.untilSeason = world.season
    const { s } = paper(world)
    // the card of each of the user's clones carries his renewal while talks may open
    const renewals = (sess: Session) => Object.values(sess.world.clones).filter((c) => c.clubId === user)
      .flatMap((c) => { const r = (runQuery(sess, { type: 'clone', cloneId: c.id }) as CloneCardView).renewal; return r ? [r] : [] })
    const contracts = runQuery(s, { type: 'contracts' }) as { rows: { row: { cloneId: number; role: string }; lastSeason: boolean; demandWageK: number | null; demandYears: number | null }[] }
    const order = ['P', 'D', 'M', 'F']
    const want = contracts.rows.filter((r) => r.lastSeason && r.demandWageK !== null).sort((a, b) => order.indexOf(a.row.role) - order.indexOf(b.row.role) || a.row.cloneId - b.row.cloneId)
      .map((r) => ({ cloneId: r.row.cloneId, demandWageK: r.demandWageK, demandYears: r.demandYears }))
    const ids = new Set(want.map((w) => w.cloneId))
    assert.deepEqual(renewals(s).map((r) => ({ cloneId: r.cloneId, demandWageK: r.demandWageK, demandYears: r.demandYears })).filter((r) => ids.has(r.cloneId)).sort((a, b) => want.findIndex((w) => w.cloneId === a.cloneId) - want.findIndex((w) => w.cloneId === b.cloneId)), want)
    assert.ok(want.length >= 2)
    // and every other card of a clone whose contract or youth agreement a renewal of 5 seasons reaches (extends)
    const extendable = Object.values(s.world.clones).filter((c) => c.clubId === user && c.contract && c.contract.renewalWageK === undefined
      && c.contract.untilSeason <= s.world.season + 5).map((c) => c.id).sort((a, b) => a - b)
    assert.ok(extendable.length > want.length)
    assert.deepEqual(renewals(s).map((r) => r.cloneId).sort((a, b) => a - b), extendable)
    // Renew at demand is an ordinary command: accepted in the view's state; once the renewal is open the prompt goes,
    // and the same command again is rejected with its usual code with the world unchanged
    const p = renewals(s).find((r) => r.cloneId === want[0].cloneId)!
    const cmd: Command = { type: 'open-negotiation', cloneId: p.cloneId as CloneId, wageK: p.demandWageK, years: p.demandYears }
    const r = applyCommand(s, cmd)
    assert.ok(r.ok, JSON.stringify(r))
    assert.ok(!renewals(s).some((x) => x.cloneId === p.cloneId))
    const hash = worldHash(s.world)
    const again = applyCommand(s, cmd)
    assert.ok(!again.ok)
    assert.equal(worldHash(s.world), hash)
    // the decisions block's other items are pendingDecisions as they stand; a draft action off the draft is rejected
    const off = applyCommand(s, { type: 'auto-draft-pick' })
    assert.ok(!off.ok && off.rejection.code === 'wrong-phase')
    assert.equal(worldHash(s.world), hash)
  },

  'NWS-022'() {
    const { issues, atSummary: w, pack } = worldWalk()
    const user = w.userClubId!, own = divisionOf(w, user), league = Math.floor(own / 2)
    const other = leagueDivisions(w, league).find((d) => d !== own)!
    const s = worldCopy(pack, w)
    for (const i of issues) {
      if (i.key.kind !== 'matchday') continue
      const n = i.key.matchday
      const view = (runQuery(s, { type: 'newspaper-issue', season: 1, tag: `m${n}` }) as NewspaperIssueView).issue
      const od = view.sections.find((x) => x.id === 'other-division')!.items
      assert.equal(od.length, 1)
      const item = od[0] as Extract<typeof od[number], { kind: 'other-division' }>
      assert.equal(item.division, other)
      const table = standings(w, n, other), sec = other % 2 === 1
      const places = sec ? [1, 3, 18] : [1, 17, 18]
      assert.deepEqual(item.rows.map((r) => [r.position, r.clubId, r.points, r.mark, r.former]),
        places.map((p) => [p, table[p - 1].clubId, table[p - 1].points, sec ? (p <= 3 ? 'promotion' : p >= 18 ? 'exit' : null) : (p >= 18 ? 'relegation' : null), false]), `m${n}: other division`)
      const ol = view.sections.find((x) => x.id === 'other-leagues')!.items as Extract<typeof od[number], { kind: 'other-league' }>[]
      assert.deepEqual(ol.map((x) => x.league), [0, 1, 2, 3].filter((l) => l !== league))
      for (const x of ol) {
        const divs = leagueDivisions(w, x.league)
        assert.equal(x.leader!.clubId, standings(w, n, divs[0])[0].clubId)
        let best: [ClubId, ClubId] | null = null, margin = 0
        for (const d of divs) for (const f of fixtureList(w, d)) {
          const r = f.matchday === n ? w.seasonState.divisions[d].results[f.index] : null
          if (r && Math.abs(r.homeGoals - r.awayGoals) > margin) { margin = Math.abs(r.homeGoals - r.awayGoals); best = [f.homeId, f.awayId] }
        }
        assert.deepEqual(x.win ? [x.win.homeId, x.win.awayId] : null, best, `m${n} league ${x.league}: the largest win`)
      }
    }
  },

  'NWS-023'() {
    const { summer2, pack } = worldWalk()
    const s = worldCopy(pack, summer2)
    const w = s.world, former = w.userClubId!
    w.userClubId = null
    w.noClub = { league: 0, offers: [] }
    collect(s, [{ type: 'user-sacked' }])
    drawOffers(w, 0)
    const issue = publishIssue(s, { kind: 'window', season: w.season, window: 'summer', day: 3 })
    assert.deepEqual(issue.lead, { kind: 'user-sacked', clubId: former })
    assert.deepEqual(sectionOf(issue, 'offers'), w.noClub.offers.slice(0, 3).map((o) => ({ kind: 'job-offer', offerId: o.offerId, clubId: o.clubId })))
    assert.equal(w.noClub.offers.length, 3)
    const paperView = runQuery(s, { type: 'newspaper' }) as NewspaperView
    assertViewShape(paperView)
    const view = paperView.issue!
    assert.equal(view.lead!.kind, 'user-sacked')
    for (const o of view.sections.find((x) => x.id === 'offers')!.items) {
      assert.ok(o.kind === 'job-offer' && o.division !== null && o.club !== null, 'a club with its division, named')
    }
  },
  'NWS-024'() {
    // WM-98: the renewal notice at summer day 1 and in the issue that opens the winter window, each only this season's
    // contracts; the view lists them on every day of the season and drops a renewed clone
    const s = copyOf(walk().get('summer-1')!)
    s.boardKeepsUser = true   // NWS-001's career keeps its user (testUser), and its copy with it
    const user = s.world.userClubId!
    const order = ['P', 'D', 'M', 'F']
    const ending = (w: World, season = w.season) => Object.values(w.clones)
      .filter((c) => (c.loan ? c.loan.ownerId : c.clubId) === user && c.contract && c.contract.renewalWageK === undefined
        && c.contract.untilSeason === season && pendingOf(w, c.id) === undefined)
      .sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role) || a.id - b.id).map((c) => c.id)
    const notices = (w: World) => (w.press?.issues ?? []).flatMap((i) => i.sections.flatMap((x) => x.items.flatMap((it) => (it.kind === 'contracts-ending' ? [{ key: i.key, section: x.id, it }] : []))))
    const liveIds = (v: NewspaperView) => (v.contractsEnding ?? []).flatMap((l) => l.clones.map((c) => c.cloneId))
    const atMatchday = (md: number): boolean => { const p: World['phase'] = s.world.phase; return p.kind === 'matchday' && p.next === md }
    const paperOf = () => { const v = runQuery(s, { type: 'newspaper' }) as NewspaperView; assertViewShape(v); return v }
    const summer = notices(s.world)
    assert.deepEqual(summer.map((x) => [x.key, x.section, x.it]), [[{ kind: 'window', season: 1, window: 'summer', day: 1 }, 'market', { kind: 'contracts-ending', untilSeason: 1, cloneIds: ending(s.world, 1) }]])
    assert.ok(ending(s.world, 1).length > 0)
    assert.deepEqual(liveIds(paperOf()), ending(s.world, 1), 'summer day 1: the view lists this season\'s contracts')
    // a clone of the user's put in his last season and another in the season after, before matchday 19 is played
    const later = Object.values(s.world.clones).filter((c) => c.clubId === user && c.contract && !c.contract.academy && c.contract.untilSeason > 2).sort((a, b) => a.id - b.id)
    later[0].contract!.untilSeason = 1
    later[1].contract!.untilSeason = 2
    // a matchday well after summer day 1: the view still lists this season's contracts and never next season's
    for (let n = 0; !atMatchday(4); n++) { assert.ok(n < 200); step(s) }
    const at4 = paperOf()
    assert.deepEqual(liveIds(at4), ending(s.world, 1), 'matchday 4: the view still lists this season\'s contracts')
    assert.ok(ending(s.world, 1).includes(later[0].id) && !liveIds(at4).includes(later[1].id))
    for (let n = 0; s.world.phase.kind !== 'winter-window'; n++) { assert.ok(n < 200); step(s) }
    const want = ending(s.world, 1)
    assert.ok(want.includes(later[0].id) && !want.includes(later[1].id))
    const all = notices(s.world)
    assert.equal(all.length, 2)
    assert.deepEqual(all.slice(1).map((x) => [x.key, x.section, x.it]), [[{ kind: 'matchday', season: 1, matchday: 19 }, 'market', { kind: 'contracts-ending', untilSeason: 1, cloneIds: want }]])
    // the view resolves the issue's item with the clones' names and lists the same clones live
    const v = paperOf()
    const items = (v.issue?.sections ?? []).flatMap((x) => x.items).flatMap((i) => (i.kind === 'contracts-ending' ? [i] : []))
    assert.deepEqual(items.map((i) => i.untilSeason), [1])
    assert.deepEqual(items[0].clones.map((c) => c.cloneId), want)
    assert.ok(items[0].clones.every((c) => c.name !== null))
    assert.deepEqual(liveIds(v), want, 'winter window: the view lists the same contracts')
    // a matchday after the winter window: the view still lists them, and a renewed clone is gone
    for (let n = 0; !atMatchday(25); n++) { assert.ok(n < 400); step(s) }
    const at25 = paperOf()
    const live25 = ending(s.world, 1)
    assert.deepEqual(liveIds(at25), live25, 'matchday 25: the view still lists this season\'s contracts')
    const renewed = live25[0]
    assert.ok(renewed !== undefined, 'a contract ending this season to renew')
    s.world.clones[renewed].contract = { ...s.world.clones[renewed].contract!, renewalWageK: 1 }
    assert.deepEqual(liveIds(paperOf()), live25.filter((id) => id !== renewed), 'a renewed clone leaves the live list')
  },
  'NWS-025'() {
    // WM-239: the user's sponsor contract signed at the rollover is one item of summer day 1's market section
    const { atSummary, pack } = worldWalk()
    const s = worldCopy(pack, atSummary)
    s.harness = { userAi: true }
    const user = s.world.userClubId!
    s.world.clubs[user].sponsor.until = 1 as never
    let signed: EngineEvent[] = []
    for (let n = 0; n < 4000 && !(s.world.season === 2 && s.world.phase.kind === 'summer-window'); n++) {
      const step = nextStep(s, 'season-end')
      const cmd: Command = 'stop' in step ? (step.stop === 'decision' ? harnessAnswer(s) : { type: 'continue' }) : step
      const r = applyCommand(s, cmd)
      assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : r.rejection.code}`)
      signed = [...signed, ...r.events.filter((e) => e.type === 'sponsor-signed')]
    }
    const own = signed.filter((e) => e.type === 'sponsor-signed' && e.clubId === user)
    assert.equal(own.length, 1, 'the user\'s club signed once')
    assert.ok(signed.length > own.length, 'other clubs signed too')
    const e = own[0] as Extract<EngineEvent, { type: 'sponsor-signed' }>
    const want = { kind: 'sponsor', clubId: user, brand: e.brand, feeK: e.feeK, until: e.until, renewal: e.renewal }
    assert.equal(e.renewal, true)
    const day1 = s.world.press!.issues.find((i) => i.key.kind === 'window' && i.key.day === 1)!
    assert.deepEqual(sectionOf(day1, 'market')[0], want)
    const all = s.world.press!.issues.flatMap((i) => itemsOf(i).filter((x) => x.kind === ('sponsor' as never)).map(() => i.key))
    assert.deepEqual(all, [day1.key], 'one sponsor item, in summer day 1\'s issue')
    const v = runQuery(s, { type: 'newspaper' }) as NewspaperView
    assertViewShape(v)
    const item = v.issue!.sections.find((x) => x.id === 'market')!.items[0] as unknown as Record<string, unknown>
    assert.deepEqual([item.kind, item.case, item.clubId, item.brand, item.feeK, item.until], ['sponsor', 'renewal', user, e.brand, e.feeK, e.until])
    // another club's signing is no item; the user's club entering signs a new contract
    const t = worldCopy(pack, s.world)
    const other = t.world.divisions[0].clubIds.find((k) => k !== user)!
    t.world.press!.pending = []
    collect(t, [{ type: 'sponsor-signed', clubId: other, brand: 3, feeK: 900, until: 4 as never, renewal: true }])
    assert.deepEqual(t.world.press!.pending, [])
    collect(t, [{ type: 'sponsor-signed', clubId: user, brand: 3, feeK: 900, until: 4 as never, renewal: false }])
    const issue = publishIssue(t, { kind: 'window', season: t.world.season, window: 'summer', day: 3 })
    assert.deepEqual(sectionOf(issue, 'market')[0], { kind: 'sponsor', clubId: user, brand: 3, feeK: 900, until: 4, renewal: false })
    const nv = runQuery(t, { type: 'newspaper' }) as NewspaperView
    assertViewShape(nv)
    assert.equal((nv.issue!.sections.find((x) => x.id === 'market')!.items[0] as unknown as Record<string, unknown>).case, 'new')
  },
  'NWS-026'() {
    // WM-241: the user's club's sale-order events are the market section's first items, before the sponsor item
    const s = createCareer(synthetic, { seed: 'nws-026', userClubId: synthetic.league.clubIds[0], ...testUser(synthetic) })
    assert.ok(!('error' in s))
    ok(s, { type: 'auto-complete-draft' })
    const user = s.world.userClubId!
    const other = synthetic.league.clubIds[3] as ClubId
    const buyer = synthetic.league.clubIds[7] as ClubId
    const sold = Object.values(s.world.clones).find((c) => c.clubId === user && c.contract && !c.contract.academy)!
    s.world.press!.pending = []
    const order = (clubId: ClubId, stage: 'issued' | 'lifted' | 'sold', matchdays: number, cloneId: CloneId | null, buyerId: ClubId | null, feeK: number): EngineEvent =>
      ({ type: 'sale-order', clubId, stage, matchdays, cloneId, buyerId, feeK })
    collect(s, [{ type: 'sponsor-signed', clubId: user, brand: 3, feeK: 900, until: 4 as never, renewal: true }])
    collect(s, [order(other, 'issued', 4, null, null, 0), order(user, 'issued', 4, null, null, 0), order(user, 'lifted', 2, null, null, 0), order(user, 'sold', 0, sold.id, buyer, 5_000)])
    const issue = publishIssue(s, { kind: 'matchday', season: s.world.season, matchday: 5 })
    const want = [
      { kind: 'sale-order', clubId: user, stage: 'issued', matchdays: 4, cloneId: null, buyerId: null, feeK: 0 },
      { kind: 'sale-order', clubId: user, stage: 'lifted', matchdays: 2, cloneId: null, buyerId: null, feeK: 0 },
      { kind: 'sale-order', clubId: user, stage: 'sold', matchdays: 0, cloneId: sold.id, buyerId: buyer, feeK: 5_000 },
    ]
    assert.deepEqual(sectionOf(issue, 'market').slice(0, 4), [...want, { kind: 'sponsor', clubId: user, brand: 3, feeK: 900, until: 4, renewal: true }])
    assert.equal(itemsOf(issue).filter((x) => x.kind === ('sale-order' as never)).length, 3, 'another club\'s order is no item')
    const v = runQuery(s, { type: 'newspaper' }) as NewspaperView
    assertViewShape(v)
    const items = v.issue!.sections.find((x) => x.id === 'market')!.items.slice(0, 3) as unknown as Record<string, unknown>[]
    assert.deepEqual(items.map((i) => [i.kind, i.case, i.cloneId, i.buyerId, i.feeK]), [['sale-order', 'issued', null, null, 0], ['sale-order', 'lifted', null, null, 0], ['sale-order', 'sold', sold.id, buyer, 5_000]])
    assert.deepEqual(items.map((i) => i.name === null), [true, true, false])
    assert.deepEqual(items[2].name, (runQuery(s, { type: 'clone', cloneId: sold.id }) as CloneCardView).row.name)
  },
}
