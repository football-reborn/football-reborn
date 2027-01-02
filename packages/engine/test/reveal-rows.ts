// Row VIS-039 (DEC-37, WM-113, WM-245, G367): the event views that report a deal of the user's. An immediate purchase or
// free-agent signing plays the reveal on its completed negotiation-updated; a pre-agreement or pre-contract agreed now plays
// nothing at agreement, and its later arrival (the window opening or the rollover) plays the reveal on its transfer-news
// event. 0 below stature 6, and no view before the agreement carries it. Expected levels are read from the pack's stature with
// DEC-37's three thresholds and the talks' ids from the market, never from views.ts. Run by reveal.test.ts and by
// specs/adapters/views.ts.
import assert from 'node:assert/strict'

import * as engine from '../src/index.ts'
import {
  WM34, WM39, WM97, WM253, ageOf, applyCommand, assertViewShape, buildPackIndex, createCareer, demand, freeAgents, pendingDecisions, preContractable, releaseKeepsSquad,
  retireProbability, runQuery, saleKeepsSquad, stream, worldHash,
  type Clone, type CloneId, type ClubId, type Command, type EngineEvent, type EventView, type Session, type World,
} from '../src/index.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const SEED = 'vis-039'
const RICH = 5_000_000
/** DEC-37: the level of a legend of stature 7, 6.5 and 6; none below. */
const LEVEL = (stature: number): number => (stature >= 7 ? 3 : stature >= 6.5 ? 2 : stature >= 6 ? 1 : 0)
const phaseOf = (s: Session) => s.world.phase
const stature = (w: World, id: CloneId): number => pack.dnaById.get(w.clones[id].dnaId)!.statureScore
const levelOf = (w: World, id: CloneId): number => (Object.hasOwn(w.clones, id) ? LEVEL(stature(w, id)) : 0)
/** G367: the deals whose completion or arrival plays the reveal for the user's club: an immediate purchase or free agent, or one arriving later. */
const REVEALED_KINDS: ReadonlySet<string> = new Set(['purchase', 'free-agent'])
/** G367: the completions of a deal of the user's that are checked: immediate purchases and free agents, and the later-joining kinds. */
const COMPLETION_KINDS: ReadonlySet<string> = new Set(['purchase', 'free-agent', 'pre-agreement', 'pre-contract'])

/** The events of a command or advance as the game's worker hands them on (host.ts), the session as the command left it. */
const views = (s: Session, events: readonly EngineEvent[]): EventView[] => {
  const all = engine as unknown as { eventViews?: (s: Session, e: readonly EngineEvent[]) => EventView[] }
  return all.eventViews ? all.eventViews(s, events) : events.map((e) => engine.eventView(s, e))
}
const frozen = (s: Session) => [worldHash(s.world), s.version, s.journal.length]

function ok(s: Session, cmd: Command): EngineEvent[] {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type}: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  return r.events
}
/** Answers every decision but the replies to the user's own talks: walks away from a bid, picks the lineup, signs the fill. */
function settle(s: Session, mine: ReadonlyMap<number, number>): void {
  for (let i = 0; i < 200; i++) {
    const d = pendingDecisions(s).find((x) => !(x.kind === 'negotiation-reply' && mine.has(x.negotiationId)))
    if (!d) return
    if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
    else if (d.kind === 'lineup-invalid') ok(s, { type: 'auto-pick-lineup', rotation: false })
    else if (d.kind === 'squad-short') ok(s, { type: 'auto-sign-emergency' })
    else return
  }
}

interface Seen {
  completed: { id: number; level: number; how: 'command' | 'advance'; kind: string }[]
  arrivals: { cloneId: number; level: number; how: 'command' | 'advance'; kind: string; toUser: boolean }[]
}

/** The reveal an immediate completion of `before`'s deal should carry for `user`: its level for a purchase or free agent joining him, else 0. */
function expectedNegotiation(s: Session, status: string, before: EngineEvent | undefined, user: ClubId | null): number {
  if (status !== 'completed' || before?.type !== 'transfer-news') return 0
  const item = before.item
  if (item.toClubId === null || item.toClubId !== user || !REVEALED_KINDS.has(item.kind)) return 0
  return levelOf(s.world, item.cloneId)
}
/** The reveal a transfer-news event should carry for `user`: its level when `arrival` brings a later purchase or free agent to him, else 0. */
function expectedTransfer(s: Session, e: EngineEvent, user: ClubId | null): number {
  if (e.type !== 'transfer-news' || e.arrival !== true) return 0
  const item = e.item
  if (item.toClubId === null || item.toClubId !== user || !REVEALED_KINDS.has(item.kind)) return 0
  return levelOf(s.world, item.cloneId)
}

/**
 * Each event view of the command or advance: its shape allowed; a transfer-news carries `reveal` (the level when an `arrival`
 * brings the user's purchase or free agent, else 0); a negotiation-updated carries `reveal` (the level when it completes the
 * user's immediate purchase or free agent, else 0, so a pre-agreement or pre-contract completes at 0); read with another club
 * as the user's, every level is 0; reading the views leaves the session as it was.
 */
function check(s: Session, events: readonly EngineEvent[], how: 'command' | 'advance', seen: Seen): void {
  const before = frozen(s)
  const out = views(s, events)
  assert.deepEqual(frozen(s), before, 'reading the event views changed the session')
  const user = s.world.userClubId!
  const other = Object.keys(s.world.clubs).map(Number).find((k) => k !== user) as ClubId
  const theirs = views({ ...s, world: { ...s.world, userClubId: other } }, events)
  out.forEach((v, i) => {
    assertViewShape(v)
    const e = events[i]
    if (v.type === 'transfer-news') {
      const expected = expectedTransfer(s, e, user)
      assert.equal(v.reveal, expected, `transfer-news ${e.type === 'transfer-news' ? `${e.item.kind} of clone ${e.item.cloneId}` : ''}`)
      assert.equal((theirs[i] as { reveal?: number }).reveal, 0, 'transfer-news read as another club\'s')
      if (e.type === 'transfer-news' && e.arrival === true) {
        seen.arrivals.push({ cloneId: e.item.cloneId, level: expected, how, kind: e.item.kind, toUser: e.item.toClubId === user })
      }
      return
    }
    if (v.type !== 'negotiation-updated') {
      assert.ok(!('reveal' in v), `${v.type} carries reveal`)
      return
    }
    const prior = i > 0 ? events[i - 1] : undefined
    const expected = expectedNegotiation(s, v.status, prior, user)
    assert.equal(v.reveal, expected, `talks ${v.negotiationId} ${v.status}`)
    assert.equal((theirs[i] as { reveal?: number }).reveal, 0, `talks ${v.negotiationId} ${v.status} read as another club's`)
    if (v.status === 'completed' && prior?.type === 'transfer-news' && prior.item.toClubId === user && COMPLETION_KINDS.has(prior.item.kind)) {
      seen.completed.push({ id: v.negotiationId, level: expected, how, kind: prior.item.kind })
    }
  })
}

/** Before an agreement: the user's talks, the targets' cards, the market and the newspaper carry no reveal key. */
function noLevelBefore(s: Session, targets: readonly CloneId[]): void {
  const queries: Record<string, unknown>[] = [{ type: 'negotiations' }, { type: 'market', filter: {} }, { type: 'newspaper' }, ...targets.map((cloneId) => ({ type: 'clone', cloneId }))]
  for (const q of queries) {
    const v = runQuery(s, q as Parameters<typeof runQuery>[1])
    assertViewShape(v)
    assert.ok(!JSON.stringify(v).includes('"reveal"'), `${String(q.type)} carries reveal`)
  }
}

const eligible = (w: World, c: Clone) => ageOf(c, w.season) >= WM39.eligibleAge
/** The talks of the user's club for `cloneId`, as a buyer. */
const talksFor = (s: Session, cloneId: CloneId) => (s.world.market?.negotiations ?? []).find((n) => n.buyerId === s.world.userClubId && n.cloneId === cloneId)
/** Clone `c` stays in the world through the end of season `season` (WM-36's retirement draw). */
const staysOn = (w: World, c: Clone, season = w.season) => stream(w.seed, 'retire', season, c.id).next() >= retireProbability(ageOf(c, season + 1), c.role, c.longevityShift)

export function vis039(): void {
  const s = createCareer(pack, { seed: SEED, userClubId: pack.league.clubIds[2], ...testUser(pack) }) as Session
  ok(s, { type: 'auto-complete-draft' })
  const w = s.world, user = w.userClubId!
  // every seller says yes to the user's bid and every clone likes the move, so each talks of the user's reaches its end
  // far above the bar whatever the level term of the move (WM-97), which can pass 10 points
  s.harness = { answerU: (n) => (n.buyerId === user ? 0 : undefined), taste: (n) => (n.buyerId === user ? 100 : undefined) }
  Object.assign(w.clubs[user].finance, { budgetK: RICH, expectedRevenueK: RICH })
  const seen: Seen = { completed: [], arrivals: [] }
  const mine = new Map<number, number>()
  const atClubs = Object.values(w.clones)
    .filter((c) => c.clubId !== null && c.clubId !== user && eligible(w, c) && saleKeepsSquad(w, c))
    .sort((a, b) => a.id - b.id)
  // a clone at each level and one below 6 bought; a free agent of stature 6 or more and one below signed
  const buys = [3, 2, 1, 0].map((l) => atClubs.find((c) => LEVEL(stature(w, c.id)) === l)).filter((c): c is Clone => c !== undefined)
  assert.ok(buys.some((c) => LEVEL(stature(w, c.id)) > 0) && buys.some((c) => LEVEL(stature(w, c.id)) === 0), 'clones above and below stature 6 at the AI clubs')
  const free = freeAgents(w).filter((c) => eligible(w, c)).sort((a, b) => a.id - b.id)
  const signs = [free.find((c) => LEVEL(stature(w, c.id)) > 0), free.find((c) => LEVEL(stature(w, c.id)) === 0)].filter((c): c is Clone => c !== undefined)
  assert.ok(signs.some((c) => LEVEL(stature(w, c.id)) > 0), 'a free agent of stature 6 or more')
  const targets = [...buys, ...signs].map((c) => c.id)

  // summer-window day 1: the bids at twice the market value and the signings at twice the demand
  noLevelBefore(s, targets)
  for (const c of buys) {
    check(s, ok(s, { type: 'open-negotiation', cloneId: c.id, feeK: Math.max(1, 2 * c.marketValueK) }), 'command', seen)
    mine.set(talksFor(s, c.id)!.id, LEVEL(stature(w, c.id)))
  }
  for (const c of signs) {
    const d = demand(w, s.derived, c.id)
    check(s, ok(s, { type: 'open-negotiation', cloneId: c.id, wageK: 2 * d.wageK, years: d.years }), 'command', seen)
    const sn = talksFor(s, c.id)!
    sn.openedDay -= WM97.hearsDays   // WM-97: the free agent hears the opening on the next day
    mine.set(sn.id, LEVEL(stature(w, c.id)))
  }
  noLevelBefore(s, targets)
  settle(s, mine)
  // day 2: the sellers' yes opens the personal terms (no level yet); the free agents agree as the day begins, and their
  // immediate signing plays the reveal on the completed update
  check(s, ok(s, { type: 'advance-window-day' }), 'advance', seen)
  for (const c of buys) {
    const n = talksFor(s, c.id)!
    assert.deepEqual([n.status, n.stage, n.turn], ['open', 'terms', 'buyer'], `the bid for ${c.id} on day 2`)
  }
  for (const c of signs) assert.equal(talksFor(s, c.id)?.status, 'completed', `the signing of ${c.id} on day 2`)
  noLevelBefore(s, buys.map((c) => c.id))
  // the user accepts each clone's ask: the deal done, an immediate purchase, whose completed update plays the reveal
  for (const c of buys) check(s, ok(s, { type: 'accept', negotiationId: talksFor(s, c.id)!.id }), 'command', seen)
  for (const c of buys) assert.equal(talksFor(s, c.id)!.status, 'completed', `the purchase of ${c.id}`)

  // matchday 1 (WM-245): a purchase agreed outside the window is a pre-agreement, which reports no reveal at agreement
  while (s.world.phase.kind !== 'matchday') {
    settle(s, mine)
    check(s, ok(s, { type: 'advance-window-day' }), 'advance', seen)
  }
  const late = Object.values(s.world.clones)
    .filter((c) => c.clubId !== null && c.clubId !== user && eligible(s.world, c) && saleKeepsSquad(s.world, c)
      && c.joinedSeason !== s.world.season && LEVEL(stature(s.world, c.id)) > 0 && !talksFor(s, c.id))
    .sort((a, b) => a.id - b.id)[0]
  assert.ok(late, 'a clone of stature 6 or more at an AI club on matchday 1')
  check(s, ok(s, { type: 'open-negotiation', cloneId: late.id, feeK: Math.max(1, 2 * late.marketValueK) }), 'command', seen)
  mine.set(talksFor(s, late.id)!.id, LEVEL(stature(s.world, late.id)))
  settle(s, mine)
  noLevelBefore(s, [late.id])
  check(s, ok(s, { type: 'play-matchday' }), 'advance', seen)
  const n = talksFor(s, late.id)!
  assert.deepEqual([n.status, n.stage, n.turn], ['open', 'terms', 'buyer'], 'the matchday bid after matchday 1')
  check(s, ok(s, { type: 'accept', negotiationId: n.id }), 'command', seen)

  // the window opens: the pre-agreement's purchase arrives and its transfer-news event plays the reveal
  for (;;) {
    const ph = phaseOf(s)
    if (ph.kind === 'winter-window') break
    settle(s, mine)
    const cmd: Command = ph.kind === 'matchday' ? { type: 'play-matchday' } : { type: 'advance-window-day' }
    check(s, ok(s, cmd), 'advance', seen)
  }
  const arrived = seen.arrivals.find((x) => x.toUser && x.kind === 'purchase' && x.cloneId === late.id)
  assert.ok(arrived, 'the pre-agreement purchase arrived as the winter window opened')
  assert.equal(arrived.level, LEVEL(stature(s.world, late.id)), 'the arrival reveal is the clone\'s level')

  // winter-window day 1: a pre-contract agreed now reports no reveal at agreement; at the rollover his free-agent arrival plays it.
  // Free a squad place first, so the pre-contract is not waiting for one when his club renews him.
  const rel = Object.values(s.world.clones)
    .filter((c) => c.clubId === user && eligible(s.world, c) && !c.loan && releaseKeepsSquad(s.world, c)
      && !(s.world.market?.negotiations ?? []).some((x) => x.status === 'open' && x.cloneId === c.id))
    .sort((a, b) => a.marketValueK - b.marketValueK || a.id - b.id)[0]
  assert.ok(rel, 'a clone the user may release to free a squad place')
  check(s, ok(s, { type: 'release-clone', cloneId: rel.id }), 'command', seen)
  const pc = Object.values(s.world.clones)
    .filter((c) => c.clubId !== null && c.clubId !== user && preContractable(s.world, c) && staysOn(s.world, c))
    .sort((a, b) => LEVEL(stature(s.world, b.id)) - LEVEL(stature(s.world, a.id)) || b.marketValueK - a.marketValueK || a.id - b.id)[0]
  assert.ok(pc, 'an AI club clone in his last season open to a pre-contract')
  const dem = demand(s.world, s.derived, pc.id)
  check(s, ok(s, { type: 'open-negotiation', cloneId: pc.id, wageK: 2 * dem.wageK, years: dem.years, preContract: true }), 'command', seen)
  const pn = talksFor(s, pc.id)!
  assert.deepEqual([pn.kind, pn.status, pn.stage, pn.turn], ['pre-contract', 'open', 'terms', 'clone'], 'the pre-contract opened')
  mine.set(pn.id, LEVEL(stature(s.world, pc.id)))
  // pin the clone's answer to a yes over any rival's: score 100 and reservation wage 1 (WM-97)
  pn.hidden.score = 100
  delete pn.refusal
  pn.hidden.reservationWageK = 1
  // his days of hearing other clubs (WM-253) already passed, and his club's renewal talks ended for this window (WM-98), so
  // the pre-contract alone is left to him
  pn.openedDay -= WM253.hearsDays
  s.world.market!.negotiations.push({ ...structuredClone(pn), id: 1_000_000, kind: 'renewal', buyerId: pc.clubId!, status: 'closed', end: 'refused' })
  settle(s, mine)
  check(s, ok(s, { type: 'advance-window-day' }), 'advance', seen)
  assert.equal(pn.status, 'completed', 'the pre-contract agreed on winter-window day 2')
  // carry the pre-contract alone to the last matchday, then through the rollover (as PRC-006 does)
  const sw = s.world
  sw.pendingTransfers = (sw.pendingTransfers ?? []).filter((p) => p.cloneId === pc.id)
  sw.phase = { kind: 'matchday', next: WM34.matchdays }
  delete sw.market
  settle(s, mine)
  check(s, ok(s, { type: 'play-matchday' }), 'advance', seen)
  for (;;) {
    const ph = phaseOf(s)
    if (ph.kind !== 'season-end') break
    const cmd: Command = ph.stage.name === 'summary' ? { type: 'continue' } : { type: 'auto-draft-youth' }
    check(s, ok(s, cmd), 'advance', seen)
  }
  assert.equal(s.world.season, 2, 'the rollover reached season 2')
  const pcArrival = seen.arrivals.find((x) => x.toUser && x.kind === 'free-agent' && x.cloneId === pc.id)
  assert.ok(pcArrival, 'the pre-contract arrived as a free agent at the rollover')
  assert.equal(pcArrival.level, LEVEL(stature(s.world, pc.id)), 'the pre-contract arrival reveal is the clone\'s level')

  // every talks of the user's reported its completion once, at its level: immediate purchases and free agents at their level,
  // and the later-joining pre-agreement and pre-contract at 0
  assert.equal(seen.completed.length, buys.length + signs.length + 2, 'one completion for each checked deal of the user\'s')
  const done = (how: string, kind: string, level: (l: number) => boolean) => seen.completed.some((x) => x.how === how && x.kind === kind && level(x.level))
  assert.ok(done('command', 'purchase', (l) => l > 0), 'an immediate purchase of stature 6 or more accepted')
  assert.ok(done('command', 'purchase', (l) => l === 0), 'an immediate purchase below stature 6 accepted')
  assert.ok(done('advance', 'free-agent', (l) => l > 0), 'an immediate signing of stature 6 or more agreed in an advance')
  assert.ok(done('advance', 'free-agent', (l) => l === 0), 'an immediate signing below stature 6 agreed in an advance')
  assert.ok(done('command', 'pre-agreement', (l) => l === 0), 'a pre-agreement reports no reveal at agreement')
  assert.ok(done('advance', 'pre-contract', (l) => l === 0), 'a pre-contract reports no reveal at agreement')
}
