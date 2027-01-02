// Rows of WM-36, WM-92, WM-99, WM-109, WM-185, WM-245: a free agent signed on a matchday joins in the next window. Run by free-signing.test.ts and specs/adapters/free-signing.ts.
import assert from 'node:assert/strict'

import {
  WM34, WM36, WM39, WM91, WM97, WM108, agreedScore, aiOpen, aiPlan, ageOf, assertViewShape, buildDerived, buildPackIndex, committedK, createCareer, demand,
  emergencyChoice, enterSummary, freeAgents, inTalks, marketDay, matchdayTalks, maxWage, newScan, openNegotiation, pendingArrivals, pendingDecisions, pendingOf,
  runQuery, schedule, stepNegotiation, talksAllow,
  type Clone, type CloneCardView, type CloneId, type ClubId, type EngineEvent, type MarketNeed, type MarketView, type MatchResult,
  type Negotiation, type NegotiationsView, type NewspaperView, type Session, type SquadView, type TransferNews, type World,
} from '../src/index.ts'
import { clubsChanged } from '../src/club-index.ts'
import { talksMarks } from '../src/views.ts'
import { copyOf, ok, refused, settle, toNextSummer } from './helpers.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const RICH = 5_000_000

const eligible = (w: World, c: Clone) => ageOf(c, w.season) >= WM39.eligibleAge
const squad = (w: World, k: ClubId | null) => Object.values(w.clones).filter((c) => c.clubId === k && eligible(w, c)).sort((a, b) => a.id - b.id)
const aiClubs = (w: World) => (Object.keys(w.clubs).map(Number) as ClubId[]).filter((k) => k !== w.userClubId).sort((a, b) => a - b)
const rich = (w: World, ks: readonly ClubId[]) => { for (const k of ks) Object.assign(w.clubs[k].finance, { budgetK: RICH, expectedRevenueK: RICH }) }
const view = <T>(s: Session, q: Record<string, unknown>): T => {
  const v = runQuery(s, q as Parameters<typeof runQuery>[1])
  assertViewShape(v)
  return v as T
}
const newsOf = (events: readonly EngineEvent[]): TransferNews[] =>
  events.flatMap((e) => (e.type === 'transfer-news' ? [(e as Extract<EngineEvent, { type: 'transfer-news' }>).item] : []))
const lastNeg = (w: World): Negotiation => {
  const n = w.market?.negotiations.at(-1)
  assert.ok(n, 'a negotiation')
  return n
}
/** The clone's answer pinned to a yes (score 0, reservation wage 1, no refusal). */
const pinYes = (n: Negotiation, score = 0): void => {
  n.hidden.score = score
  delete n.refusal
  n.hidden.reservationWageK = 1
}

// ---------- careers ----------

/** Answers every decision but the replies to the negotiations in `keep`: walks away from a reply, the auto lineup, the emergency signing. */
/** One move of the career: the next matchday played or the next window day, every decision settled. */
function step(s: Session): EngineEvent[] {
  settle(s)
  const p = s.world.phase
  assert.ok(p.kind === 'matchday' || p.kind === 'summer-window' || p.kind === 'winter-window', `unexpected phase ${JSON.stringify(p)}`)
  return ok(s, { type: p.kind === 'matchday' ? 'play-matchday' : 'advance-window-day' })
}
/** Whether the career is at the phase of matchday `n`, about to be played (a function, so no assertion before narrows the phase). */
const atPhase = (s: Session, n: number): boolean => s.world.phase.kind === 'matchday' && s.world.phase.next === n
/** play-matchday after settling every other decision. */
function play(s: Session, keep: ReadonlySet<number> = new Set()): EngineEvent[] {
  settle(s, keep)
  return ok(s, { type: 'play-matchday' })
}
const copy = (w: World): Session => copyOf(pack, w, { boardKeepsUser: true })
/** The 20-club career on `seed` after auto-complete-draft: summer-window day 1 of season 1, a fresh copy each call. */
function career(seed: string): Session {
  const s = createCareer(pack, { seed, userClubId: pack.league.clubIds[0], ...testUser(pack) })
  assert.ok(!('error' in s), JSON.stringify(s))
  ok(s, { type: 'auto-complete-draft' })
  assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
  return s
}
const won = (index: number, home: boolean): MatchResult => ({
  fixture: index, homeGoals: home ? 1 : 0, awayGoals: home ? 0 : 1, scorers: [], goalMinutes: [], injuries: [], ratings: { home: [], away: [] },
  lineups: { home: { formation: '4-4-2', starters: [] }, away: { formation: '4-4-2', starters: [] } }, substitutions: [], cards: [], added: [0, 0], shootout: false,
})
/** The season's league results set at once (the lower id wins), the season's summary entered: the last point of the season. */
function toSummary(s: Session): void {
  const w = s.world
  w.divisions.forEach((v, d) => {
    const place = new Map([...v.clubIds].sort((a, b) => a - b).map((k, i) => [k, i]))
    const st = w.seasonState.divisions[d]
    st.results = schedule(st.positions).map((f) => won(f.index, place.get(f.homeId)! < place.get(f.awayId)!))
  })
  w.phase = { kind: 'season-end', stage: { name: 'summary' } }
  enterSummary(s)
}

// ---------- Seed retry and guarded walks ----------

/** Thrown when a seed cannot hold the row: the user lost his club, or (FSG-004) no free-agent attempt came up. */
class RetrySeed extends Error {}

/** The user still holds his club and the seed raises no decision this walk cannot settle. */
function kept(s: Session, user: ClubId): void {
  if (s.world.userClubId !== user) throw new RetrySeed('the board sacked the user')
}
/** A decision that holds the next step but that `settle` does not answer: the seed cannot hold the walk. */
function settleable(s: Session, user: ClubId): void {
  kept(s, user)
  if (pendingDecisions(s).some((d) => d.kind === 'squad-illegal')) throw new RetrySeed('the user\'s squad is illegal')
}
/** step with the user's club checked before and after. */
function stepKept(s: Session, user: ClubId): EngineEvent[] {
  settleable(s, user)
  const events = step(s)
  kept(s, user)
  return events
}
/** play with the user's club checked before and after. */
function playKept(s: Session, user: ClubId, keep: ReadonlySet<number> = new Set()): EngineEvent[] {
  settleable(s, user)
  const events = play(s, keep)
  kept(s, user)
  return events
}
/** Runs `body` on `base`, then `base-1` … `base-6`, until one seed holds; fails with each seed's reason. */
function withSeeds(base: string, body: (seed: string) => void): void {
  const seeds = [base, ...Array.from({ length: 6 }, (_, i) => `${base}-${i + 1}`)]
  const why: string[] = []
  for (const seed of seeds) {
    try { body(seed); return }
    catch (e) {
      if (e instanceof RetrySeed) { why.push(`${seed}: ${e.message}`); continue }
      throw e
    }
  }
  assert.fail(`no seed of ${seeds.join(', ')} held: ${why.join('; ')}`)
}

/**
 * FSG-001 (WM-92, WM-97, WM-99, WM-113, WM-245): at matchday 5 of season 1 the user opens a free agent's signing at twice his
 * demand for his demanded length, the clone's answer pinned to a yes; the signing opens with the clone to answer, openedDay 5 and
 * openedOnMatchday true, and the negotiations query lists it with side buyer. As matchday 5 is played the talks stay open with no
 * pending transfer; as matchday 6 is played they end completed, the
 * clone stays a free agent with a pending transfer for winter season 1, fee 0, wage the offer and length the demand, agreed on
 * matchday 6, bidders 1 and no preContract or nextSeason key; no fee is committed; matchday 6's events hold one pre-agreement item
 * with joins winter season 1 and no free-agent item; the newspaper and negotiations view carry the joins; the squad view lists him
 * among the arrivals with clubId null and fee 0; his card has the pending mark with clubId null and nextSeason false and talksMarks
 * gives bar move-agreed; the market counters' pendingArrivals rises by one; at winter-window day 1 he is at the user's club with
 * joinedSeason 1, the offered contract, no pending transfer and a free-agent news item.
 */
export function fsg001(): void {
  withSeeds('fsg-001', (seed) => {
    const s = career(seed), w = s.world, user = w.userClubId!
    rich(w, [user])
    while (!atPhase(s, 5)) stepKept(s, user)
    assert.ok(atPhase(s, 5), 'matchday 5 of season 1')
    const f = freeAgents(w).filter((c) => !inTalks(w, c.id)).sort((a, b) => a.id - b.id)[0]
    assert.ok(f, 'a free agent of eligible age in no talks')
    const dem = demand(w, s.derived, f.id), offer = 2 * dem.wageK, length = dem.years
    const pendingBefore = view<MarketView>(s, { type: 'market', filter: {} }).counters!.pendingArrivals
    const committedBefore = committedK(w, user)
    ok(s, { type: 'open-negotiation', cloneId: f.id, wageK: offer, years: length })
    const n = w.market!.negotiations.at(-1)!
    assert.deepEqual([n.kind, n.status, n.turn, n.openedDay, n.openedOnMatchday, n.sellerId], ['free-agent', 'open', 'clone', 5, true, null])
    const openItem = view<NegotiationsView>(s, { type: 'negotiations' }).items.find((i) => i.negotiationId === n.id)
    assert.ok(openItem, 'the signing is listed among the user\'s open negotiations')
    assert.equal(openItem.side, 'buyer')
    n.hidden.score = 0
    delete n.refusal
    n.hidden.reservationWageK = 1
    playKept(s, user, new Set([n.id]))
    assert.equal(n.status, 'open', 'the clone has not heard the opening on matchday 5')
    assert.equal(pendingOf(w, f.id), undefined, 'no pending transfer on matchday 5')
    const events = playKept(s, user, new Set([n.id]))
    assert.equal(n.status, 'completed')
    assert.equal(w.clones[f.id].clubId, null, 'f stays a free agent until the window opens')
    const p = pendingOf(w, f.id)
    assert.ok(p, 'a pending transfer for f')
    assert.deepEqual(p, {
      cloneId: f.id, buyerId: user, sellerId: null, feeK: 0, wageK: offer, years: length, agreedSeason: 1, agreedMatchday: 6,
      window: 'winter', season: 1, bidders: 1,
    })
    assert.equal(Object.hasOwn(p, 'preContract'), false, 'no preContract key')
    assert.equal(Object.hasOwn(p, 'nextSeason'), false, 'no nextSeason key')
    assert.equal(committedK(w, user), committedBefore, 'no fee committed')
    const forF = newsOf(events).filter((i) => i.cloneId === f.id)
    const pre = forF.filter((i) => i.kind === 'pre-agreement')
    assert.equal(pre.length, 1, `one pre-agreement item for f: ${JSON.stringify(forF)}`)
    assert.deepEqual([pre[0].fromClubId, pre[0].toClubId, pre[0].feeK, pre[0].window, pre[0].day, pre[0].bidders, pre[0].joins],
      [null, user, 0, 'season', 6, 1, { window: 'winter', season: 1 }])
    assert.equal(newsOf(events).some((i) => i.kind === 'free-agent' && i.cloneId === f.id), false, 'no free-agent item for f')
    const told = view<NewspaperView>(s, { type: 'newspaper' }).answers.find((a) => a.negotiationId === n.id)
    assert.ok(told, 'the newspaper holds the answer for the talks')
    assert.deepEqual([told.answer, told.joins], ['completed', { window: 'winter', season: 1 }])
    const ended = view<NegotiationsView>(s, { type: 'negotiations' }).ended.find((i) => i.negotiationId === n.id)
    assert.ok(ended, 'the negotiation is listed among the ended ones')
    assert.deepEqual(ended.joins, { window: 'winter', season: 1 })
    const arrival = view<SquadView>(s, { type: 'squad', clubId: user }).arrivals.find((a) => a.row.cloneId === f.id)
    assert.ok(arrival, 'f is among the squad\'s arrivals')
    assert.deepEqual({ clubId: arrival.clubId, window: arrival.window, season: arrival.season, feeK: arrival.feeK },
      { clubId: null, window: 'winter', season: 1, feeK: 0 })
    const card = view<CloneCardView>(s, { type: 'clone', cloneId: f.id })
    assert.deepEqual(card.pending, { direction: 'in', window: 'winter', season: 1, clubId: null, nextSeason: false })
    const mark = talksMarks(w, [w.clones[f.id]]).get(f.id)
    assert.equal(mark?.bar, 'move-agreed')
    assert.equal(view<MarketView>(s, { type: 'market', filter: {} }).counters!.pendingArrivals, pendingBefore + 1)
    while (!(w.phase.kind === 'winter-window' && w.phase.day === 1)) stepKept(s, user)
    kept(s, user)
    const f1 = w.clones[f.id]
    assert.ok(f1, 'f is still in the world')
    assert.equal(f1.clubId, user)
    assert.equal(f1.joinedSeason, 1)
    assert.deepEqual(f1.contract, { wageK: offer, untilSeason: 1 + length - 1, academy: false })
    assert.equal(pendingOf(w, f.id), undefined, 'no pending transfer is left for f')
    const moved = (w.news ?? []).find((i) => i.kind === 'free-agent' && i.cloneId === f.id && i.season === 1)
    assert.ok(moved, 'a free-agent item for f in season 1')
    assert.deepEqual([moved.window, moved.day, moved.fromClubId, moved.toClubId, moved.feeK], ['winter', 1, null, user, 0])
  })
}

/**
 * FSG-002 (WM-36, WM-42, WM-97, WM-245): at matchday 25 of season 1 the user opens a free agent's signing, the free agent at
 * WM-36's unsigned-seasons limit, at twice his demand for his demanded length, his answer pinned to a yes. As matchday 25 is
 * played the talks stay open; as matchday 26 is played the signing completes into a pending transfer for summer season 2, agreed on
 * matchday 26, with one pre-agreement item with joins summer season 2. The season ended by hand and continued, the clone does not
 * retire at the rollover, no club signs him on the way, and at summer-window day 1 of season 2 he is at the user's club with
 * joinedSeason 2, the offered contract, no pending transfer and a free-agent news item.
 */
export function fsg002(): void {
  withSeeds('fsg-002', (seed) => {
    const s = career(seed), w = s.world, user = w.userClubId!
    rich(w, [user])
    while (!atPhase(s, 25)) stepKept(s, user)
    assert.ok(atPhase(s, 25), 'matchday 25 of season 1')
    const f = freeAgents(w).filter((c) => !inTalks(w, c.id)).sort((a, b) => a.id - b.id)[0]
    assert.ok(f, 'a free agent of eligible age in no talks')
    f.freeSeasons = WM36.freeAgentSeasons
    const dem = demand(w, s.derived, f.id), offer = 2 * dem.wageK, length = dem.years
    ok(s, { type: 'open-negotiation', cloneId: f.id, wageK: offer, years: length })
    const n = w.market!.negotiations.at(-1)!
    assert.deepEqual([n.kind, n.status, n.turn, n.openedDay, n.sellerId], ['free-agent', 'open', 'clone', 25, null])
    n.hidden.score = 0
    delete n.refusal
    n.hidden.reservationWageK = 1
    playKept(s, user, new Set([n.id]))
    assert.equal(n.status, 'open', 'the clone has not heard the opening on matchday 25')
    assert.equal(pendingOf(w, f.id), undefined, 'no pending transfer on matchday 25')
    const events = playKept(s, user, new Set([n.id]))
    assert.equal(n.status, 'completed')
    const p = pendingOf(w, f.id)
    assert.ok(p, 'a pending transfer for f')
    assert.deepEqual(p, {
      cloneId: f.id, buyerId: user, sellerId: null, feeK: 0, wageK: offer, years: length, agreedSeason: 1, agreedMatchday: 26,
      window: 'summer', season: 2, bidders: 1,
    })
    const pre = newsOf(events).filter((i) => i.kind === 'pre-agreement' && i.cloneId === f.id)
    assert.equal(pre.length, 1, `one pre-agreement item for f: ${JSON.stringify(pre)}`)
    assert.deepEqual(pre[0].joins, { window: 'summer', season: 2 })
    settle(s)
    kept(s, user)
    toSummary(s)
    kept(s, user)
    assert.equal(w.clones[f.id].clubId, null, 'f is still a free agent at the summary')
    assert.ok(pendingOf(w, f.id), 'his pending signing is still there at the summary')
    toNextSummer(s)
    kept(s, user)
    const f2 = w.clones[f.id]
    assert.ok(f2, 'f is still in the world after the rollover')
    assert.equal(f2.clubId, user)
    assert.equal(f2.joinedSeason, 2)
    assert.deepEqual(f2.contract, { wageK: offer, untilSeason: 2 + length - 1, academy: false })
    assert.equal(pendingOf(w, f.id), undefined, 'no pending transfer is left for f')
    const freeItems = (w.news ?? []).filter((i) => i.kind === 'free-agent' && i.cloneId === f.id && i.season === 2)
    assert.equal(freeItems.length, 1, `one free-agent item for f in season 2: ${JSON.stringify(freeItems)}`)
    assert.deepEqual([freeItems[0].window, freeItems[0].day, freeItems[0].fromClubId, freeItems[0].toClubId, freeItems[0].feeK], ['summer', 1, null, user, 0])
    assert.equal((w.news ?? []).some((i) => i.kind === 'upkeep' && i.cloneId === f.id), false, 'no club signs him on the way')
  })
}

/**
 * FSG-003 (WM-41, WM-92, WM-99, WM-185, WM-245): at matchday 5 of season 1 the user opens WM-185's choice f for his role in
 * role r at twice his demand, the answer pinned to a yes and openedDay 4 so he hears it on matchday 5; matchday 5 played, f has a
 * pending signing for the user. The next choice
 * g for the user in role r is not f, and the user opens g's signing at his demand, leaving it to the clone. No club's emergency
 * choice in role r is f or g, no AI club's matchday aiOpen attempt names either, and a second opening of f is refused clone-in-talks.
 * With all the user's clones but 10 eligible ones out injured the squad-short decision is raised, sign-emergency of f and of g is
 * refused not-a-free-agent and auto-sign-emergency signs neither; with the user's eligible squad at 31 and f pending (32) and g's
 * talks walked away from, another free agent's signing opens (openedDay 5) and, agreed as matchday 6 is played, waits for a place
 * with no pending signing; with one clone of the 31 gone, matchday 7 makes it a pending signing for winter season 1.
 */
export function fsg003(): void {
  withSeeds('fsg-003', (seed) => {
    const s = career(seed), w = s.world, user = w.userClubId!
    rich(w, [user])
    while (!atPhase(s, 5)) stepKept(s, user)
    assert.ok(atPhase(s, 5), 'matchday 5 of season 1')
    const own = squad(w, user)
    assert.ok(own.length > 0, 'the user has an eligible clone')
    const r = own[0].role
    const f = emergencyChoice(w, s.derived, user, r)
    assert.ok(f, 'WM-185\'s choice for the user in role r')
    const demF = demand(w, s.derived, f.id), offerF = 2 * demF.wageK, lengthF = demF.years
    ok(s, { type: 'open-negotiation', cloneId: f.id, wageK: offerF, years: lengthF })
    const nf = w.market!.negotiations.at(-1)!
    assert.deepEqual([nf.kind, nf.status, nf.turn, nf.openedDay, nf.openedOnMatchday, nf.sellerId], ['free-agent', 'open', 'clone', 5, true, null])
    nf.hidden.score = 0
    delete nf.refusal
    nf.hidden.reservationWageK = 1
    nf.openedDay = 4
    playKept(s, user, new Set([nf.id]))
    const pf = pendingOf(w, f.id)
    assert.ok(pf, 'f has a pending signing for the user')
    assert.equal(pf.buyerId, user)
    const g = emergencyChoice(w, s.derived, user, r)
    assert.ok(g, 'a second choice for the user in role r')
    assert.notEqual(g.id, f.id, 'WM-185 skips a pending signing')
    const demG = demand(w, s.derived, g.id)
    ok(s, { type: 'open-negotiation', cloneId: g.id, wageK: demG.wageK, years: demG.years })
    const ng = w.market!.negotiations.at(-1)!
    assert.deepEqual([ng.kind, ng.cloneId, ng.status, ng.turn], ['free-agent', g.id, 'open', 'clone'])
    for (const k of (Object.keys(w.clubs).map(Number) as ClubId[]).sort((a, b) => a - b)) {
      const c = emergencyChoice(w, s.derived, k, r)
      assert.notEqual(c?.id, f.id, `club ${k}'s emergency choice is not f`)
      assert.notEqual(c?.id, g.id, `club ${k}'s emergency choice is not g`)
    }
    const attempts: { k: ClubId; cloneId: CloneId; clubId: number | null; need: string }[] = []
    for (const k of aiClubs(w)) {
      aiOpen(w, s.derived, k, marketDay(w, s.derived), newScan(w), (x, need) => {
        attempts.push({ k, cloneId: x.id, clubId: x.clubId, need: need.kind })
        return false
      }, undefined, { matchday: true })
    }
    assert.equal(attempts.some((a) => a.cloneId === f.id || a.cloneId === g.id), false,
      `an AI club tried f or g: ${JSON.stringify(attempts.filter((a) => a.cloneId === f.id || a.cloneId === g.id))}`)
    refused(s, { type: 'open-negotiation', cloneId: f.id, wageK: demF.wageK, years: demF.years }, 'clone-in-talks')

    const c1 = copy(w)
    const own1 = squad(c1.world, user)
    const keep = new Set(own1.slice(0, 10).map((c) => c.id))
    for (const c of Object.values(c1.world.clones)) if (c.clubId === user && !keep.has(c.id)) c.injuredFor = 3
    assert.ok(pendingDecisions(c1).some((d) => d.kind === 'squad-short'), 'the squad-short decision is raised')
    refused(c1, { type: 'sign-emergency', cloneId: f.id }, 'not-a-free-agent')
    refused(c1, { type: 'sign-emergency', cloneId: g.id }, 'not-a-free-agent')
    ok(c1, { type: 'auto-sign-emergency' })
    assert.equal(c1.world.clones[f.id].clubId, null, 'auto-sign-emergency signs not f')
    assert.equal(c1.world.clones[g.id].clubId, null, 'auto-sign-emergency signs not g')

    const c2 = copy(w)
    const need = 31 - squad(c2.world, user).length
    assert.ok(need >= 0, `the user's eligible squad starts at ${squad(c2.world, user).length}`)
    const adds = freeAgents(c2.world).filter((c) => c.id !== f.id && c.id !== g.id && !inTalks(c2.world, c.id)).sort((a, b) => a.id - b.id).slice(0, need)
    assert.equal(adds.length, need, 'enough free agents to bring the user\'s eligible squad to 31')
    for (const c of adds) {
      const wageK = demand(c2.world, c2.derived, c.id).wageK
      c.clubId = user
      c.contract = { wageK, untilSeason: c2.world.season + 2, academy: false }
    }
    clubsChanged(c2.world)   // clones moved by hand
    assert.equal(squad(c2.world, user).length, 31, 'the user\'s eligible squad is 31')
    assert.ok(pendingOf(c2.world, f.id), 'f is pending (32)')
    const other = freeAgents(c2.world).filter((c) => c.id !== f.id && c.id !== g.id && !inTalks(c2.world, c.id)).sort((a, b) => a.id - b.id)[0]
    assert.ok(other, 'another free agent in no talks')
    const demO = demand(c2.world, c2.derived, other.id)
    // WM-41: a full squad refuses no opening; the agreed signing waits for a free place, then is a pending signing (WM-245)
    ok(c2, { type: 'walk-away', negotiationId: ng.id })
    ok(c2, { type: 'open-negotiation', cloneId: other.id, wageK: 2 * demO.wageK, years: demO.years })
    const no = c2.world.market!.negotiations.at(-1)!
    assert.deepEqual([no.kind, no.cloneId, no.status, no.turn], ['free-agent', other.id, 'open', 'clone'])
    no.hidden.score = 0
    delete no.refusal
    no.hidden.reservationWageK = 1
    no.openedDay = 5
    playKept(c2, user, new Set([no.id]))
    assert.deepEqual([no.status, no.waiting], ['open', { wageK: 2 * demO.wageK, years: demO.years, place: 1 }], 'the agreed signing waits for a place')
    assert.equal(pendingOf(c2.world, other.id), undefined, 'no pending signing before a place is free')
    const freed = c2.world.clones[adds[0].id]
    freed.clubId = null
    freed.contract = null
    clubsChanged(c2.world)   // a clone moved by hand
    playKept(c2, user, new Set([no.id]))
    assert.equal(no.status, 'completed', 'a freed place completes the signing')
    assert.equal(c2.world.clones[other.id].clubId, null, 'he is still a free agent')
    const po = pendingOf(c2.world, other.id)
    assert.deepEqual(po && [po.buyerId, po.sellerId, po.feeK, po.wageK, po.window, po.season], [user, null, 0, 2 * demO.wageK, 'winter', 1])
  })
}

/**
 * FSG-004 (WM-108, WM-109, WM-97, WM-245): season 1 ended by hand and the career walked to matchday 10 of season 2, every AI club
 * rich, every clone unlisted and every clone at a club marked as joined in season 2; every AI club in ascending id asks aiOpen with the matchday options and refuses each candidate. Some attempt names a free
 * agent with need upgrade or replacement, none names a free agent in talks or with a pending transfer; the first such club k opens
 * h's signing at its first wage offer with that need, the clone's answer pinned to a yes and the highest score (a rival AI club may
 * open its own talk with h on matchday 10, WM-97). As matchday 10 is played k's talks stay
 * open; as matchday 11 is played they complete into a pending signing for winter season 2, agreed on matchday 11, with the agreed
 * wage and a pre-agreement item with fromClubId null, toClubId k and fee 0; k's aiPlan wage room is 38 times the agreed wage lower
 * than with that pending signing removed, and its pending arrivals hold h. At winter-window day 1 of season 2 h is at k with
 * joinedSeason 2 and a free-agent news item with fromClubId null and toClubId k.
 */
export function fsg004(): void {
  withSeeds('fsg-004', (seed) => {
    const s = career(seed), w = s.world, user = w.userClubId!
    settle(s)
    kept(s, user)
    toSummary(s)
    kept(s, user)
    toNextSummer(s)
    kept(s, user)
    assert.equal(w.season, 2)
    assert.deepEqual(w.phase, { kind: 'summer-window', day: 1 })
    while (!atPhase(s, 10)) stepKept(s, user)
    assert.ok(atPhase(s, 10), 'matchday 10 of season 2')
    rich(w, aiClubs(w))
    // a free agent tops a club's ranking only when no club clone is a candidate: every clone unlisted (the market puts a listed clone
    // first) and every clone at a club marked as joined this season, so on this matchday none is bought (WM-92) or on an AI
    // club's list (WM-95)
    for (const c of Object.values(w.clones)) {
      delete c.listed
      if (c.clubId !== null) c.joinedSeason = w.season
    }
    const attempts: { k: ClubId; cloneId: CloneId; clubId: number | null; need: MarketNeed }[] = []
    for (const k of aiClubs(w)) {
      aiOpen(w, s.derived, k, marketDay(w, s.derived), newScan(w), (x, need) => {
        attempts.push({ k, cloneId: x.id, clubId: x.clubId, need })
        return false
      }, undefined, { matchday: true })
    }
    const freeAttempts = attempts.filter((a) => a.clubId === null)
    if (freeAttempts.length === 0) throw new RetrySeed('no attempt names a free agent')
    if (freeAttempts.some((a) => inTalks(w, a.cloneId))) throw new RetrySeed('an attempt names a free agent in talks or pending')
    for (const a of freeAttempts) {
      assert.equal(inTalks(w, a.cloneId), false, `an attempt names a free agent in talks or pending: ${JSON.stringify(a)}`)
    }
    const a = freeAttempts[0]
    assert.ok(a.need.kind === 'upgrade' || a.need.kind === 'replacement', `a free-agent attempt's need is ${a.need.kind}`)
    const k = a.k, h = w.clones[a.cloneId]
    assert.ok(h, 'the free agent exists')
    openNegotiation(s, k, h.id, null, { limitK: null, need: a.need })
    const n = w.market!.negotiations.at(-1)!
    assert.deepEqual([n.kind, n.cloneId, n.buyerId, n.sellerId, n.status, n.turn, n.openedDay], ['free-agent', h.id, k, null, 'open', 'clone', 10])
    const agreedWage = n.terms!.offerWageK!, agreedYears = n.terms!.offerYears ?? n.terms!.demandYears
    n.hidden.score = 100
    delete n.refusal
    n.hidden.reservationWageK = 1
    playKept(s, user)
    assert.equal(n.status, 'open', `k's talks on matchday 10: ${n.status} ${n.stage} ${n.end ?? ''}`)
    assert.equal(pendingOf(w, h.id), undefined, 'no pending signing on matchday 10')
    const events = playKept(s, user)
    assert.equal(n.status, 'completed', `k's talks: ${n.status} ${n.stage} ${n.end ?? ''}`)
    const p = pendingOf(w, h.id)
    assert.ok(p, 'a pending signing for h')
    assert.deepEqual(p, {
      cloneId: h.id, buyerId: k, sellerId: null, feeK: 0, wageK: agreedWage, years: agreedYears, agreedSeason: 2, agreedMatchday: 11,
      window: 'winter', season: 2, bidders: 1,
    })
    const pre = newsOf(events).find((i) => i.kind === 'pre-agreement' && i.cloneId === h.id)
    assert.ok(pre, 'a pre-agreement item for h')
    assert.deepEqual([pre.fromClubId, pre.toClubId, pre.feeK], [null, k, 0])
    const roomWith = aiPlan(w, k).wageRoomK
    const wc = structuredClone(w)
    wc.pendingTransfers = (wc.pendingTransfers ?? []).filter((t) => t.cloneId !== h.id)
    const roomWithout = aiPlan(wc, k).wageRoomK
    assert.equal(roomWithout - roomWith, WM34.matchdays * agreedWage, 'the pending wage lowers the wage room by 38 wages')
    assert.ok(pendingArrivals(w, k).some((t) => t.cloneId === h.id), 'k\'s pending arrivals hold h')
    while (!(w.phase.kind === 'winter-window' && w.phase.day === 1)) stepKept(s, user)
    kept(s, user)
    const h2 = w.clones[h.id]
    assert.ok(h2, 'h is still in the world')
    assert.equal(h2.clubId, k)
    assert.equal(h2.joinedSeason, 2)
    const item = (w.news ?? []).find((i) => i.kind === 'free-agent' && i.cloneId === h.id && i.season === 2)
    assert.ok(item, 'a free-agent item for h in season 2')
    assert.deepEqual([item.window, item.day, item.fromClubId, item.toClubId], ['winter', 1, null, k])
  })
}


/**
 * FSG-005 (WM-92, WM-97): three AI clubs may each hold an open signing talk with one free agent; a fourth AI club is barred,
 * a club that holds one is barred, and the user's club is held back by no other club and does not count in the AI clubs' three.
 */
export function fsg005(): void {
  const s = career('fsg-005'), w = s.world, user = w.userClubId!
  rich(w, [user, ...aiClubs(w)])
  const f = freeAgents(w).filter((c) => !inTalks(w, c.id)).sort((a, b) => a.id - b.id)[0]
  assert.ok(f, 'a free agent in no talks')
  const dem = demand(w, s.derived, f.id), offer = { wageK: 2 * dem.wageK, years: dem.years }
  const [ai1, ai2, ai3, k4] = aiClubs(w)
  const open = () => w.market!.negotiations.filter((n) => n.status === 'open' && n.kind === 'free-agent' && n.cloneId === f.id)
  const aiOpenTalk = (k: ClubId) => {
    openNegotiation(s, k, f.id, offer, { limitK: RICH, need: { kind: 'squad-minimum' } })
    const n = lastNeg(w)
    assert.deepEqual([n.kind, n.cloneId, n.buyerId, n.status], ['free-agent', f.id, k, 'open'])
  }
  aiOpenTalk(ai1)
  assert.equal(talksAllow(open(), ai2, 'free-agent', false, () => true), true, 'a second AI club may open beside one')
  aiOpenTalk(ai2)
  assert.equal(talksAllow(open(), ai3, 'free-agent', false, () => true), true, 'a third AI club may open beside two')
  aiOpenTalk(ai3)
  assert.equal(talksAllow(open(), k4, 'free-agent', false, () => true), false, 'three AI clubs bar a fourth')
  assert.equal(talksAllow(open(), ai1, 'free-agent', false, () => true), false, 'a club holds one signing with him')
  assert.equal(talksAllow(open(), user, 'free-agent', true), true, 'the user is held back by no other club')
  ok(s, { type: 'open-negotiation', cloneId: f.id, wageK: offer.wageK, years: offer.years })
  const mine = lastNeg(w)
  assert.deepEqual([mine.kind, mine.cloneId, mine.buyerId, mine.status, mine.turn], ['free-agent', f.id, user, 'open', 'clone'])
  assert.deepEqual(open().map((n) => n.buyerId).sort((a, b) => a - b), [ai1, ai2, ai3, user].sort((a, b) => a - b), 'the three AI talks and the user\'s stay open')
  assert.equal(talksAllow(open(), k4, 'free-agent', false, (k) => k !== user), false, 'the user is not counted in the AI clubs\' three')
  assert.equal(talksAllow(open(), user, 'free-agent', true), false, 'the user holds one signing with him')
  refused(s, { type: 'open-negotiation', cloneId: f.id, wageK: offer.wageK, years: offer.years }, 'clone-in-talks')
}

/**
 * FSG-006 (WM-92, WM-97, WM-113): three AI clubs hold signing talks with one free agent on summer-window day 1, their scores
 * pinned to 0.5, 1.5 and 1.0; as day 2 begins all three are still open; as day 3 begins the clone answers them together, signs
 * for the highest agreed score (the 1.5 talk) and closes the others chose-other, each with one chose-other news item fee 0.
 */
export function fsg006(): void {
  const s = career('fsg-006'), w = s.world, user = w.userClubId!
  rich(w, [user, ...aiClubs(w)])
  const f = freeAgents(w).filter((c) => !inTalks(w, c.id)).sort((a, b) => a.id - b.id)[0]
  assert.ok(f, 'a free agent in no talks')
  const dem = demand(w, s.derived, f.id), offer = { wageK: 2 * dem.wageK, years: dem.years }
  const [a, b, c] = aiClubs(w)
  for (const k of [a, b, c]) openNegotiation(s, k, f.id, offer, { limitK: RICH, need: { kind: 'squad-minimum' } })
  const talks = w.market!.negotiations.slice(-3)
  assert.deepEqual(talks.map((n) => [n.kind, n.buyerId, n.cloneId, n.status, n.openedDay]), [
    ['free-agent', a, f.id, 'open', 1], ['free-agent', b, f.id, 'open', 1], ['free-agent', c, f.id, 'open', 1],
  ])
  const [na, nb, nc] = talks
  pinYes(na, 0.5); pinYes(nb, 1.5); pinYes(nc, 1.0)
  const winner = [...talks].sort((p, q) => agreedScore(w, q, offer.wageK) - agreedScore(w, p, offer.wageK) || p.id - q.id)[0]
  assert.equal(winner, nb, 'the highest agreed score is the 1.5 talk')
  settle(s)
  ok(s, { type: 'advance-window-day' })
  assert.deepEqual(w.phase, { kind: 'summer-window', day: 2 })
  assert.ok(talks.every((n) => n.status === 'open'), 'all three talks are still open as day 2 begins')
  assert.equal(pendingOf(w, f.id), undefined, 'no pending signing as day 2 begins')
  settle(s)
  ok(s, { type: 'advance-window-day' })
  assert.deepEqual(w.phase, { kind: 'summer-window', day: 3 })
  assert.deepEqual([winner.status, na.status, na.end, nc.status, nc.end], ['completed', 'closed', 'chose-other', 'closed', 'chose-other'])
  assert.equal(w.clones[f.id].clubId, b, 'the clone signs for the winner')
  assert.equal(w.clones[f.id].joinedSeason, 1)
  assert.deepEqual(w.clones[f.id].contract, { wageK: offer.wageK, untilSeason: offer.years, academy: false })
  const news = (w.news ?? []).filter((i) => i.cloneId === f.id)
  const signed = news.filter((i) => i.kind === 'free-agent')
  assert.equal(signed.length, 1, `one free-agent item for f: ${JSON.stringify(news)}`)
  assert.deepEqual([signed[0].window, signed[0].day, signed[0].fromClubId, signed[0].toClubId, signed[0].feeK, signed[0].wageK, signed[0].years],
    ['summer', 3, null, b, 0, offer.wageK, offer.years])
  const chose = news.filter((i) => i.kind === 'chose-other').sort((p, q) => p.fromClubId! - q.fromClubId!)
  assert.deepEqual(chose, [
    { season: 1, window: 'summer', day: 3, kind: 'chose-other', cloneId: f.id, fromClubId: a, toClubId: b, feeK: 0, wageK: 0, years: 0, name: null },
    { season: 1, window: 'summer', day: 3, kind: 'chose-other', cloneId: f.id, fromClubId: c, toClubId: b, feeK: 0, wageK: 0, years: 0, name: null },
  ])
}

/**
 * FSG-007 (WM-97, WM-253): a free agent answers no sooner than two window days after the first still-open signing opened, one
 * matchday later outside the windows, at once on the deadline day, and on window day 1 for a signing opened on matchday 19.
 */
export function fsg007(): void {
  // (a) opened on matchday 10: still open after matchday 10 is played, completed as matchday 11 is played
  {
    const s = career('fsg-007'), w = s.world, user = w.userClubId!, ai = aiClubs(w)[0]
    rich(w, [user, ai])
    for (const k of aiClubs(w)) if (k !== ai) w.clubs[k].finance.budgetK = -1
    const f = freeAgents(w).filter((c) => !inTalks(w, c.id)).sort((a, b) => a.id - b.id)[0]
    assert.ok(f, 'a free agent in no talks')
    w.phase = { kind: 'matchday', next: 10 }
    s.derived = buildDerived(w)
    const dem = demand(w, s.derived, f.id)
    openNegotiation(s, ai, f.id, { wageK: 2 * dem.wageK, years: dem.years }, { limitK: RICH, need: { kind: 'squad-minimum' } })
    const n = lastNeg(w)
    assert.deepEqual([n.kind, n.buyerId, n.openedDay, n.openedOnMatchday], ['free-agent', ai, 10, true])
    pinYes(n)
    matchdayTalks(s, 10, false)
    assert.deepEqual([n.status, n.turn], ['open', 'clone'], 'the talk stays open after matchday 10 is played')
    assert.equal(pendingOf(w, f.id), undefined, 'no pending signing after matchday 10')
    w.phase = { kind: 'matchday', next: 11 }
    matchdayTalks(s, 11, false)
    assert.equal(n.status, 'completed', 'the talk completes as matchday 11 is played')
    const p = pendingOf(w, f.id)
    assert.ok(p, 'a pending signing for f')
    assert.deepEqual([p.buyerId, p.sellerId, p.feeK, p.agreedMatchday, p.window, p.season], [ai, null, 0, 11, 'winter', 1])
  }
  // (b) opened on the winter window's deadline day: answered at once
  {
    const s = career('fsg-007'), w = s.world, user = w.userClubId!, ai = aiClubs(w)[0]
    rich(w, [user, ai])
    const f = freeAgents(w).filter((c) => !inTalks(w, c.id)).sort((a, b) => a.id - b.id)[0]
    assert.ok(f, 'a free agent in no talks')
    w.phase = { kind: 'winter-window', day: WM91.winter }
    s.derived = buildDerived(w)
    const dem = demand(w, s.derived, f.id)
    openNegotiation(s, ai, f.id, { wageK: 2 * dem.wageK, years: dem.years }, { limitK: RICH, need: { kind: 'squad-minimum' } }, undefined, WM91.winter)
    const n = lastNeg(w)
    assert.deepEqual([n.kind, n.openedDay], ['free-agent', WM91.winter])
    pinYes(n)
    stepNegotiation(s, n, true, WM91.winter, marketDay(w, s.derived))
    assert.equal(n.status, 'completed', 'the deadline day answers at once')
    assert.equal(w.clones[f.id].clubId, ai, 'the free agent signs in the winter window')
    const item = (w.news ?? []).find((i) => i.kind === 'free-agent' && i.cloneId === f.id)
    assert.ok(item, 'a free-agent item for f')
    assert.deepEqual([item.window, item.day, item.fromClubId, item.toClubId], ['winter', WM91.winter, null, ai])
  }
  // (c) opened on matchday 19: heard on winter-window day 1
  {
    const s = career('fsg-007'), w = s.world, user = w.userClubId!, ai = aiClubs(w)[0]
    rich(w, [user, ai])
    const f = freeAgents(w).filter((c) => !inTalks(w, c.id)).sort((a, b) => a.id - b.id)[0]
    assert.ok(f, 'a free agent in no talks')
    w.phase = { kind: 'matchday', next: 19 }
    s.derived = buildDerived(w)
    const dem = demand(w, s.derived, f.id)
    openNegotiation(s, ai, f.id, { wageK: 2 * dem.wageK, years: dem.years }, { limitK: RICH, need: { kind: 'squad-minimum' } })
    const n = lastNeg(w)
    assert.deepEqual([n.kind, n.openedDay, n.openedOnMatchday], ['free-agent', 19, true])
    pinYes(n)
    w.phase = { kind: 'winter-window', day: 1 }
    s.derived = buildDerived(w)
    stepNegotiation(s, n, false, 1, marketDay(w, s.derived))
    assert.equal(n.status, 'completed', 'a signing opened on a matchday is heard on window day 1')
    assert.equal(w.clones[f.id].clubId, ai, 'the free agent signs on winter-window day 1')
  }
}

/**
 * FSG-008 (WM-97): a free agent's refusal ends his talks at once, before the two days of hearing have passed, with no news item
 * and no pending signing.
 */
export function fsg008(): void {
  const s = career('fsg-008'), w = s.world, user = w.userClubId!, ai = aiClubs(w)[0]
  rich(w, [user, ai])
  const f = freeAgents(w).filter((c) => !inTalks(w, c.id)).sort((a, b) => a.id - b.id)[0]
  assert.ok(f, 'a free agent in no talks')
  const dem = demand(w, s.derived, f.id)
  openNegotiation(s, ai, f.id, { wageK: 2 * dem.wageK, years: dem.years }, { limitK: RICH, need: { kind: 'squad-minimum' } })
  const n = lastNeg(w)
  assert.deepEqual([n.kind, n.status, n.openedDay], ['free-agent', 'open', 1])
  n.hidden.score = -2
  delete n.refusal
  n.hidden.reservationWageK = 1
  stepNegotiation(s, n, false, 2, marketDay(w, s.derived))
  assert.deepEqual([n.status, n.end], ['closed', 'refused'], 'the refusal ends the talks on day 2')
  assert.equal(w.clones[f.id].clubId, null, 'the clone stays a free agent')
  assert.equal(pendingOf(w, f.id), undefined, 'no pending signing')
  assert.equal((w.news ?? []).some((i) => i.kind === 'free-agent' && i.cloneId === f.id), false, 'no free-agent item')
}

/**
 * FSG-009 (WM-41, WM-92, WM-97): an AI club at 32 eligible clones wins a free agent's signing over two rivals, the user and
 * another AI club; the winning signing waits for a place while the rivals close chose-other with their news items; the free
 * agent's talks mark bars move-agreed for the other club's waiting talk, another club is barred and a second opening by the
 * user is refused clone-in-talks.
 */
export function fsg009(): void {
  const s = career('fsg-009'), w = s.world, user = w.userClubId!
  rich(w, [user, ...aiClubs(w)])
  const f = freeAgents(w).filter((c) => !inTalks(w, c.id)).sort((a, b) => a.id - b.id)[0]
  assert.ok(f, 'a free agent in no talks')
  const [winner, rival] = aiClubs(w)
  const need = 32 - squad(w, winner).length
  const adds = freeAgents(w).filter((c) => c.id !== f.id && !inTalks(w, c.id)).sort((a, b) => a.id - b.id).slice(0, need)
  assert.equal(adds.length, need, "enough free agents to bring the winner's eligible squad to 32")
  for (const c of adds) {
    const wageK = demand(w, s.derived, c.id).wageK
    c.clubId = winner
    c.contract = { wageK, untilSeason: w.season + 2, academy: false }
  }
  clubsChanged(w)
  assert.equal(squad(w, winner).length, 32, "the winner's eligible squad is 32")
  const dem = demand(w, s.derived, f.id), offer = { wageK: 2 * dem.wageK, years: dem.years }
  openNegotiation(s, winner, f.id, offer, { limitK: RICH, need: { kind: 'squad-minimum' } })
  const wonTalk = lastNeg(w)
  ok(s, { type: 'open-negotiation', cloneId: f.id, wageK: offer.wageK, years: offer.years })
  const mine = lastNeg(w)
  openNegotiation(s, rival, f.id, offer, { limitK: RICH, need: { kind: 'squad-minimum' } })
  const rivalTalk = lastNeg(w)
  assert.deepEqual([wonTalk.kind, wonTalk.buyerId, mine.kind, mine.buyerId, rivalTalk.kind, rivalTalk.buyerId],
    ['free-agent', winner, 'free-agent', user, 'free-agent', rival])
  pinYes(wonTalk, 2); pinYes(mine, 1); pinYes(rivalTalk, 0)
  assert.deepEqual(talksMarks(w, [w.clones[f.id]]).get(f.id), { others: 2, agreed: false, bar: null, nextSeason: false }, 'the AI winner and AI rival show as other clubs before the answer')
  stepNegotiation(s, wonTalk, false, 3, marketDay(w, s.derived))
  assert.equal(wonTalk.status, 'open', "the AI winner's signing waits for a place")
  assert.equal(wonTalk.waiting?.place, 1, 'the waiting signing holds place 1')
  assert.equal(wonTalk.waiting?.wageK, offer.wageK)
  assert.equal(wonTalk.waiting?.years, offer.years)
  assert.equal(pendingOf(w, f.id), undefined, 'no pending signing before a place is free')
  assert.deepEqual([mine.status, mine.end, rivalTalk.status, rivalTalk.end], ['closed', 'chose-other', 'closed', 'chose-other'])
  const chose = (w.news ?? []).filter((i) => i.kind === 'chose-other' && i.cloneId === f.id).sort((p, q) => p.fromClubId! - q.fromClubId!)
  const expected = [
    { season: 1, window: 'summer', day: 3, kind: 'chose-other', cloneId: f.id, fromClubId: user, toClubId: winner, feeK: 0, wageK: 0, years: 0, name: null },
    { season: 1, window: 'summer', day: 3, kind: 'chose-other', cloneId: f.id, fromClubId: rival, toClubId: winner, feeK: 0, wageK: 0, years: 0, name: null },
  ].sort((p, q) => p.fromClubId - q.fromClubId)
  assert.deepEqual(chose, expected)
  assert.equal(talksAllow(w.market!.negotiations, aiClubs(w)[2], 'free-agent', false, () => true), false, 'another club is barred while the signing waits')
  refused(s, { type: 'open-negotiation', cloneId: f.id, wageK: offer.wageK, years: offer.years }, 'clone-in-talks')
  assert.deepEqual(talksMarks(w, [w.clones[f.id]]).get(f.id), { others: 1, agreed: false, bar: 'move-agreed', nextSeason: false }, "the AI winner's waiting signing bars move-agreed")
}

/**
 * FSG-010 (WM-109 need (1), WM-97): an AI club short of a role minimum turns first to a free agent nobody is talking to, even
 * when a better free agent is in other clubs' talks; with no such better rival, it takes the best free agent by score.
 */
export function fsg010(): void {
  const s = career('fsg-010'), w = s.world, user = w.userClubId!
  rich(w, [user, ...aiClubs(w)])
  const k = aiClubs(w).find((club) => {
    const own = squad(w, club)
    return own.length >= 23 && own.some((c) => c.role === 'P') && own.filter((c) => c.role !== 'P').length >= 22
  })
  assert.ok(k !== undefined, 'an AI club with enough clones outside the goalkeeper role')
  const role = 'P' as const
  for (const c of squad(w, k).filter((c) => c.role === role)) {
    c.clubId = null
    c.contract = null
    c.freeSeasons = 0
  }
  clubsChanged(w)
  s.derived = buildDerived(w)
  const day = marketDay(w, s.derived)
  const freeP = day.freeByScore(role)
  assert.ok(freeP.length >= 2, `two free goalkeepers: ${freeP.length}`)
  const better = freeP[0], worse = freeP[1]
  assert.ok(better.id !== worse.id)
  const accept = (need: MarketNeed) => need.kind === 'role-minimum' && need.role === role
  const tryOpen = (scan: ReturnType<typeof newScan>) => {
    const tried: { x: Clone; need: MarketNeed }[] = []
    aiOpen(w, s.derived, k, day, scan, (x, need) => {
      tried.push({ x, need })
      return accept(need)
    })
    return tried[0]
  }
  const fresh = newScan(w)
  const gotBetter = tryOpen(fresh)
  assert.equal(gotBetter?.x.id, better.id, `the club tries the best free goalkeeper ${better.id} first, not ${gotBetter?.x.id}`)
  assert.deepEqual(gotBetter?.need, { kind: 'role-minimum', role })
  const contested = newScan(w)
  contested.talks.add(better.id)
  const gotWorse = tryOpen(contested)
  assert.equal(gotWorse?.x.id, worse.id, `with ${better.id} in talks the club tries the free goalkeeper in no talks ${worse.id}, not ${gotWorse?.x.id}`)
  assert.deepEqual(gotWorse?.need, { kind: 'role-minimum', role })
}

/**
 * FSG-011 (WM-108 savedFee, WM-109 need (3), WM-97): an AI club whose wage room is under a free agent's demand x 38 but whose
 * room plus half its fee limit covers it tries him as an upgrade, and `maxWage` of its signing talk includes that half; for a
 * club clone with the same wage it does not, and neither is tried for a wage above the room plus that half.
 */
export function fsg011(): void {
  const s = career('fsg-011'), w = s.world, user = w.userClubId!
  const ai = aiClubs(w)
  const day = marketDay(w, s.derived)
  const free = freeAgents(w).filter((c) => !inTalks(w, c.id))
  assert.ok(free.length > 0, 'a free agent in no talks')
  /** Sets k's finances so its wage room is `roomFrac` x the wage and its fee limit `feeMult` x the wage. */
  const planFor = (world: World, k: ClubId, f: Clone, roomFrac: number, feeMult: number) => {
    const bill = marketDay(world, s.derived).bill(k), committed = committedK(world, k)
    const wage = WM34.matchdays * demand(world, s.derived, f.id).wageK
    const r = WM108.reservePct / 100, share = WM108.feeShare, from = WM108.fromBudget
    const expectedRevenueK = (roomFrac * wage - from * (feeMult * wage / share) + WM34.matchdays * bill) / WM108.wageShare
    world.clubs[k].finance.expectedRevenueK = expectedRevenueK
    world.clubs[k].finance.budgetK = r * expectedRevenueK + feeMult * wage / share + committed
    return wage
  }
  let chosen: { k: ClubId; f: Clone; need: MarketNeed } | null = null
  for (const k of ai) {
    for (const f of day.freeByScore(null)) {
      if (!free.some((x) => x.id === f.id)) continue
      const before = { ...w.clubs[k].finance }
      planFor(w, k, f, 0.75, 2)
      const tries: { x: Clone; need: MarketNeed }[] = []
      aiOpen(w, s.derived, k, marketDay(w, s.derived), newScan(w), (x, need) => { tries.push({ x, need }); return false })
      const hit = tries.find((t) => t.x.id === f.id && t.need.kind === 'upgrade')
      if (hit) { chosen = { k, f, need: hit.need }; break }
      Object.assign(w.clubs[k].finance, before)
    }
    if (chosen) break
  }
  assert.ok(chosen, 'an AI club tries a free agent as an upgrade on the saved fee')
  const { k, f, need } = chosen
  const wage = WM34.matchdays * demand(w, s.derived, f.id).wageK
  const plan = aiPlan(w, k, day)
  const saved = WM108.savedFee * Math.max(0, plan.feeLimitK)
  assert.ok(plan.wageRoomK < wage, 'the free agent\'s wage is above the wage room')
  assert.ok(wage <= plan.wageRoomK + saved, 'the room plus half the fee limit covers his wage')
  openNegotiation(s, k, f.id, null, { limitK: null, need })
  const n = lastNeg(w)
  assert.deepEqual([n.kind, n.buyerId, n.cloneId, n.status], ['free-agent', k, f.id, 'open'])
  const talkDay = marketDay(w, s.derived), talkPlan = aiPlan(w, k, talkDay)
  const talkSaved = WM108.savedFee * Math.max(0, talkPlan.feeLimitK)
  const max = maxWage(w, n, talkDay)
  assert.equal(max, (talkPlan.wageRoomK + talkSaved) / WM34.matchdays, 'the signing talk\'s maximum wage includes half the fee limit')
  assert.ok(max > talkPlan.wageRoomK / WM34.matchdays, 'without the saved fee the maximum wage would be under his demand')
  // a club clone of another club with the same wage gets no saved fee and is not tried
  const club = copy(w)
  const fc = club.world.clones[f.id]
  fc.clubId = ai[1]
  fc.contract = { wageK: demand(w, s.derived, f.id).wageK, untilSeason: w.season + 2, academy: false }
  clubsChanged(club.world)
  club.derived = buildDerived(club.world)
  assert.equal(demand(club.world, club.derived, f.id).wageK, demand(w, s.derived, f.id).wageK, 'the club clone asks the same wage')
  const clubTries: { x: Clone; need: MarketNeed }[] = []
  aiOpen(club.world, club.derived, k, marketDay(club.world, club.derived), newScan(club.world), (x, need) => { clubTries.push({ x, need }); return false })
  assert.equal(clubTries.some((t) => t.x.id === f.id), false, 'a club clone with the same wage is not tried')
  // for a wage above the room plus half its fee limit neither is tried
  const above = copy(w)
  planFor(above.world, k, f, 0.5, 0.5)
  above.derived = buildDerived(above.world)
  const aboveDay = marketDay(above.world, above.derived), abovePlan = aiPlan(above.world, k, aboveDay)
  assert.ok(wage > abovePlan.wageRoomK + WM108.savedFee * Math.max(0, abovePlan.feeLimitK), 'the wage is above the room plus half the fee limit')
  const aboveTries: { x: Clone; need: MarketNeed }[] = []
  aiOpen(above.world, above.derived, k, aboveDay, newScan(above.world), (x, need) => { aboveTries.push({ x, need }); return false })
  assert.equal(aboveTries.some((t) => t.x.id === f.id), false, 'neither is tried for the wage above the room plus half the fee limit')
  const aboveClub = copy(above.world)
  aboveClub.world.clones[f.id].clubId = ai[1]
  aboveClub.world.clones[f.id].contract = { wageK: demand(above.world, s.derived, f.id).wageK, untilSeason: w.season + 2, academy: false }
  clubsChanged(aboveClub.world)
  aboveClub.derived = buildDerived(aboveClub.world)
  const aboveClubTries: { x: Clone; need: MarketNeed }[] = []
  aiOpen(aboveClub.world, aboveClub.derived, k, marketDay(aboveClub.world, aboveClub.derived), newScan(aboveClub.world), (x, need) => { aboveClubTries.push({ x, need }); return false })
  assert.equal(aboveClubTries.some((t) => t.x.id === f.id), false, 'neither is tried for the wage above the room plus half the fee limit (club clone)')
}
