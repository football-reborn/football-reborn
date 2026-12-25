// Row VIS-039 (DEC-37, WM-113, WM-245): the event view that reports a purchase, a pre-agreement or a free-agent signing of the user's as done carries the
// reveal's level of its clone's legend, 0 below stature 6, and no view before the agreement carries it. Expected levels are read
// from the pack's stature with DEC-37's three thresholds and the talks' ids from the market, never from views.ts. Run by
// reveal.test.ts and by specs/adapters/views.ts.
import assert from 'node:assert/strict'

import * as engine from '../src/index.ts'
import {
  WM39, ageOf, applyCommand, assertViewShape, buildPackIndex, createCareer, demand, freeAgents, pendingDecisions, runQuery, saleKeepsSquad, worldHash,
  type Clone, type CloneId, type ClubId, type Command, type EngineEvent, type EventView, type Session, type World,
} from '../src/index.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const SEED = 'vis-039'
const RICH = 5_000_000
/** DEC-37: the level of a legend of stature 7, 6.5 and 6; none below. */
const LEVEL = (stature: number): number => (stature >= 7 ? 3 : stature >= 6.5 ? 2 : stature >= 6 ? 1 : 0)
const stature = (w: World, id: CloneId): number => pack.dnaById.get(w.clones[id].dnaId)!.statureScore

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

interface Seen { completed: { id: number; level: number; how: 'command' | 'advance'; kind: string }[] }

/**
 * Each event view of the command or advance: its shape allowed; a negotiation-updated carries `reveal`, the level of its clone's
 * legend when it completes a talks of `mine` (the user's purchases and signings, by id, with their level), else 0; read with
 * another club as the user's, every level is 0; reading the views leaves the session as it was.
 */
function check(s: Session, events: readonly EngineEvent[], mine: ReadonlyMap<number, number>, how: 'command' | 'advance', seen: Seen): void {
  const before = frozen(s)
  const out = views(s, events)
  assert.deepEqual(frozen(s), before, 'reading the event views changed the session')
  const user = s.world.userClubId!
  const other = Object.keys(s.world.clubs).map(Number).find((k) => k !== user) as ClubId
  const theirs = views({ ...s, world: { ...s.world, userClubId: other } }, events)
  out.forEach((v, i) => {
    assertViewShape(v)
    if (v.type !== 'negotiation-updated') {
      assert.ok(!JSON.stringify(v).includes('"reveal"'), `${v.type} carries reveal`)
      return
    }
    const expected = v.status === 'completed' ? mine.get(v.negotiationId) ?? 0 : 0
    assert.equal((v as { reveal?: number }).reveal, expected, `talks ${v.negotiationId} ${v.status}`)
    assert.equal((theirs[i] as { reveal?: number }).reveal, 0, `talks ${v.negotiationId} ${v.status} read as another club's`)
    if (v.status === 'completed' && mine.has(v.negotiationId)) {
      const item = events[i - 1]
      seen.completed.push({ id: v.negotiationId, level: expected, how, kind: item?.type === 'transfer-news' ? item.item.kind : '' })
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

export function vis039(): void {
  const s = createCareer(pack, { seed: SEED, userClubId: pack.league.clubIds[2], ...testUser(pack) }) as Session
  ok(s, { type: 'auto-complete-draft' })
  const w = s.world, user = w.userClubId!
  // every seller says yes to the user's bid and every clone likes the move, so each talks of the user's reaches its end
  // far above the bar whatever the level term of the move (WM-97), which can pass 10 points
  s.harness = { answerU: (n) => (n.buyerId === user ? 0 : undefined), taste: (n) => (n.buyerId === user ? 100 : undefined) }
  Object.assign(w.clubs[user].finance, { budgetK: RICH, expectedRevenueK: RICH })
  const seen: Seen = { completed: [] }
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
    check(s, ok(s, { type: 'open-negotiation', cloneId: c.id, feeK: Math.max(1, 2 * c.marketValueK) }), mine, 'command', seen)
    mine.set(talksFor(s, c.id)!.id, LEVEL(stature(w, c.id)))
  }
  for (const c of signs) {
    const d = demand(w, s.derived, c.id)
    check(s, ok(s, { type: 'open-negotiation', cloneId: c.id, wageK: 2 * d.wageK, years: d.years }), mine, 'command', seen)
    mine.set(talksFor(s, c.id)!.id, LEVEL(stature(w, c.id)))
  }
  noLevelBefore(s, targets)
  settle(s, mine)
  // day 2: the sellers' yes opens the personal terms (no level yet); the free agents agree as the day begins
  check(s, ok(s, { type: 'advance-window-day' }), mine, 'advance', seen)
  for (const c of buys) {
    const n = talksFor(s, c.id)!
    assert.deepEqual([n.status, n.stage, n.turn], ['open', 'terms', 'buyer'], `the bid for ${c.id} on day 2`)
  }
  for (const c of signs) assert.equal(talksFor(s, c.id)?.status, 'completed', `the signing of ${c.id} on day 2`)
  noLevelBefore(s, buys.map((c) => c.id))
  // the user accepts each clone's ask: the deal done
  for (const c of buys) check(s, ok(s, { type: 'accept', negotiationId: talksFor(s, c.id)!.id }), mine, 'command', seen)
  for (const c of buys) assert.equal(talksFor(s, c.id)!.status, 'completed', `the purchase of ${c.id}`)

  // matchday 1 (WM-245): a purchase agreed outside the window is a pre-agreement, which reports the level on agreement
  while (s.world.phase.kind !== 'matchday') {
    settle(s, mine)
    check(s, ok(s, { type: 'advance-window-day' }), mine, 'advance', seen)
  }
  const late = Object.values(s.world.clones)
    .filter((c) => c.clubId !== null && c.clubId !== user && eligible(s.world, c) && saleKeepsSquad(s.world, c) && LEVEL(stature(s.world, c.id)) > 0 && !talksFor(s, c.id))
    .sort((a, b) => a.id - b.id)[0]
  assert.ok(late, 'a clone of stature 6 or more at an AI club on matchday 1')
  check(s, ok(s, { type: 'open-negotiation', cloneId: late.id, feeK: Math.max(1, 2 * late.marketValueK) }), mine, 'command', seen)
  mine.set(talksFor(s, late.id)!.id, LEVEL(stature(s.world, late.id)))
  settle(s, mine)
  noLevelBefore(s, [late.id])
  check(s, ok(s, { type: 'play-matchday' }), mine, 'advance', seen)
  const n = talksFor(s, late.id)!
  assert.deepEqual([n.status, n.stage, n.turn], ['open', 'terms', 'buyer'], 'the matchday bid after matchday 1')
  check(s, ok(s, { type: 'accept', negotiationId: n.id }), mine, 'command', seen)

  // every talks of the user's reported its end once, at its level (the matchday's market numbers its talks from 1 again); each
  // way a deal ends was walked
  assert.equal(seen.completed.length, buys.length + signs.length + 1, 'one completion for each talks of the user\'s')
  const walked = (how: string, kind: string, level: (l: number) => boolean) => seen.completed.some((x) => x.how === how && x.kind === kind && level(x.level))
  assert.ok(walked('command', 'purchase', (l) => l > 0), 'a purchase of stature 6 or more accepted')
  assert.ok(walked('command', 'purchase', (l) => l === 0), 'a purchase below stature 6 accepted')
  assert.ok(walked('advance', 'free-agent', (l) => l > 0), 'a signing of stature 6 or more agreed in an advance')
  assert.ok(walked('command', 'pre-agreement', (l) => l > 0), 'a pre-agreement of stature 6 or more')
}
