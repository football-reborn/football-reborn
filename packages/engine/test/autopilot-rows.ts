// WM-259: Season end on autopilot, the user's manager answering his club's decisions by the rules an AI club uses.
// CAR-056…CAR-062 on the synthetic 20-club fixture and the generated two-league world of UMG-023 (CAR-062's matches); CAR-063 runs
// the worker host from game/test/autopilot-rows.ts. Run by autopilot.test.ts and by specs/adapters/career-simulate.ts.
import assert from 'node:assert/strict'

import {
  WM34, WM39, WM41, WM91, WM97, ageOf, aiBid, aiPlan, aiTerms, answerDraw, applyCommand, askingPrice, autopilotStep, available, benchNeedHolds, bestOffer, buildDerived, buildPackIndex,
  careerWorld, chooseDraftPick, cloneScore, committedK, createCareer, cupGroupFixtures, decodeWorld, demand, emergencyChoice, emergencyNeed, encodeWorld, feeAnswer,
  firstWageOffer, freeAgents, generateWorld, harnessUserClub, limitBase, managersOf, marketDay, maxWage, negotiationDraws, nextStep, openNegotiation, openSession,
  pendingDecisions, renewalsDue, replay, reservationPrice, runQuery, saleCandidates, schedule, seasonTaste, squadProblems, startSeason, userDivision, validateWorld, valueView,
  worldHash, youthTurn,
  type AutopilotMark, type CloneId, type ClubId, type Command, type ManagerReportLine, type Negotiation, type NewspaperView, type Session,
  type SimulateTarget, type StopReason, type World,
} from '../src/index.ts'
import { clubsChanged } from '../src/club-index.ts'
import { CLUBS, OFFICIAL, OFFICIAL_CLUBS, SMALL, TWO } from './generate-packs.ts'
import { syntheticRuntimePack, testCoach } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')

function ok(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
}
function rejected(s: Session, cmd: Command, code: string): void {
  const hash = worldHash(s.world), journal = s.journal.length, version = s.version
  const r = applyCommand(s, cmd)
  assert.ok(!r.ok, `${cmd.type} accepted`)
  assert.equal(r.rejection.code, code, cmd.type)
  assert.equal(worldHash(s.world), hash)
  assert.equal(s.journal.length, journal)
  assert.equal(s.version, version)
}
const copyOf = (s: Session): Session => {
  const world = structuredClone(s.world)
  return { pack: s.pack, world, derived: buildDerived(world), journal: structuredClone(s.journal), version: s.version }
}
function afterDraft(seed: string, club = 0): Session {
  const s = createCareer(pack, { seed, userClubId: pack.league.clubIds[club], coach: testCoach(pack) })
  assert.ok(!('error' in s), JSON.stringify(s))
  ok(s, { type: 'auto-complete-draft' })
  assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
  return s as Session
}
const markOf = (cmd: Command): AutopilotMark | undefined => ('autopilot' in cmd ? cmd.autopilot : undefined)
const isMarked = (cmd: Command): boolean => 'autopilot' in cmd

/** Runs autopilotStep, asserting `check` before each step is applied; returns the stop and the commands applied. */
function runAutopilot(
  s: Session, { first = true, until, limit = 400, check }: { first?: boolean; until?: (s: Session) => boolean; limit?: number; check?: (s: Session, step: Command, n: number) => void } = {},
): { stop: StopReason | 'until'; steps: Command[] } {
  let nextFirst = first
  const steps: Command[] = []
  for (let n = 0; n < limit; n++) {
    if (until?.(s)) return { stop: 'until', steps }
    const step = autopilotStep(s, nextFirst)
    if ('stop' in step) return { stop: step.stop, steps }
    check?.(s, step, n)
    ok(s, step)
    steps.push(step)
    if (isMarked(step)) nextFirst = false
  }
  return assert.fail(`autopilot did not stop in ${limit} steps`)
}

/** Answers the decisions that block an unmarked walk, as the plain answers do (walk away, auto lineup, emergency signing). */
function answerAll(s: Session): void {
  for (let d = pendingDecisions(s)[0]; d; d = pendingDecisions(s)[0]) {
    if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
    else if (d.kind === 'lineup-invalid') ok(s, { type: 'auto-pick-lineup', rotation: false })
    else if (d.kind === 'squad-short') ok(s, { type: 'auto-sign-emergency' })
    else if (d.kind === 'job-offer') ok(s, { type: 'accept-offer', offerId: d.offerId })   // WM-282, WM-135: the user's board may sack him; he takes the first offer.
    else assert.fail(`unexpected decision ${d.kind}`)
  }
}
function walkTo(s: Session, done: (s: Session) => boolean, limit = 600): void {
  for (let n = 0; n < limit; n++) {
    answerAll(s)
    if (done(s)) return
    const p = s.world.phase
    if (p.kind === 'summer-window' || p.kind === 'winter-window') ok(s, { type: 'advance-window-day' })
    else if (p.kind === 'matchday') ok(s, { type: 'play-matchday' })
    else assert.fail(`walkTo cannot move in ${JSON.stringify(p)}`)
  }
  assert.fail('walkTo limit')
}

// ---------- CAR-056 ----------

/** The open purchase bids of AI clubs for clones of the user's that wait for him (stage fee, seller turn). */
const waitingBids = (s: Session): Negotiation[] =>
  (s.world.market?.negotiations ?? []).filter((n) => n.status === 'open' && n.kind === 'purchase' && n.stage === 'fee' && n.turn === 'seller' && n.sellerId === s.world.userClubId)

/** Advances the summer window without the mark until AI clubs' bids for the user's clones wait for him; none when the window ends first. */
function advanceToWaitingBids(s: Session): Negotiation[] {
  for (let n = 0; n < 30; n++) {
    if (s.world.phase.kind !== 'summer-window') return []
    const bids = waitingBids(s)
    if (bids.length && pendingDecisions(s).some((d) => d.kind === 'negotiation-reply')) {
      assert.ok(pendingDecisions(s).every((d) => d.kind === 'negotiation-reply'))
      return bids
    }
    assert.deepEqual(pendingDecisions(s), [])
    ok(s, { type: 'advance-window-day' })
  }
  return assert.fail('the summer window did not end')
}

/**
 * WM-258: whether the AI club withdraws its waiting bid as the day passes, before any answer: the fee above its budget less
 * its committed fees, or the bench place filled by another signing of the role in this window (the other needs are WDR-002's).
 * an upgrade bid when the starter it is for no longer starts;
 * a bench bid only when its clone no longer passes WM-109's need-(4) test against the bench cover read with the club's older open
 * bench bids, and exceeds no starter.
 */
function withdraws(s: Session, n: Negotiation): boolean {
  const { world, derived } = s
  const budgetK = world.clubs[n.buyerId].finance.budgetK, role = world.clones[n.cloneId].role
  // WM-312: a bid paid with the sale it names is above the budget until that sale, and is not withdrawn for its fee
  if (budgetK >= 0 && n.hidden.sellId === undefined && n.fee!.offerK > budgetK - committedK(world, n.buyerId)) return true
  const signed = world.market!.negotiations.some((x) => x !== n && x.buyerId === n.buyerId && x.status === 'completed'
    && (x.kind === 'purchase' || x.kind === 'free-agent') && world.clones[x.cloneId]?.role === role)
  if (!signed) return false
  const memo = marketDay(world, derived, false, managersOf(world, pack)), need = n.hidden.need
  if (need?.kind === 'upgrade') return !(memo.lineup(n.buyerId)?.starters.includes(need.starterId) ?? false)
  assert.equal(need?.kind, 'bench', `negotiation ${n.id}: the need of a bid whose club signed another of the role`)
  const older = world.market!.negotiations.filter((x) => x.status === 'open' && x.buyerId === n.buyerId && x.hidden.need?.kind === 'bench' && x.id < n.id).map((x) => x.cloneId)
  return !benchNeedHolds(world, derived, memo, n.buyerId, world.clones[n.cloneId], older)
}

/**
 * CAR-056: the bids that wait are answered as an AI seller answers them: R is WM-94's reservation price with the negotiation's own
 * draw, feeAnswer's answer on answerDraw (WM-93), a no ending the talks rejected, otherwise a counter at feeAnswer's amount.
 * before the deadline day the seller agrees every yes bid at its own offer, opening personal terms for each, and each other bid
 * gets its counter and its AI buyer's reply on the
 * deadline day the highest yes alone is agreed and the others close outbid. The report holds every bid whose talks
 * ended (refused, no-deal, fell-through) with its club and fee, and none still open; a bid its club withdraws first (WM-258) is a
 * no-deal with no ask. Returns the lines the report should hold and the fee answers seen.
 */
function expectedBidOutcome(s: Session, bids: Negotiation[]): { lines: ManagerReportLine[]; answers: ('agree' | 'reject' | 'counter')[] } {
  const { world, derived } = s
  const memo = marketDay(world, derived, false, managersOf(world, pack))
  const groups = new Map<number, Negotiation[]>()
  for (const n of bids) {
    const list = groups.get(n.cloneId)
    if (list) list.push(n)
    else groups.set(n.cloneId, [n])
  }
  const lines: ManagerReportLine[] = [], answers: ('agree' | 'reject' | 'counter')[] = []
  const bidLine = (n: Negotiation, outcome: ManagerReportLine['outcome'], offerK: number, askK: number | null = null, feeK: number | null = null): ManagerReportLine =>
    ({ kind: 'bid', cloneId: n.cloneId, clubId: n.buyerId, outcome, offerK, askK, feeK, wageK: null, years: null })
  for (const [cloneId, group] of groups) {
    const clone = world.clones[cloneId as CloneId]
    type Live = { n: Negotiation; copy: Negotiation; offerK: number; a: { agree: number } | { counter: number }; draws: ReturnType<typeof negotiationDraws>; status: 'open' | 'closed' }
    const live: Live[] = []
    for (const n of group) {
      const offerK = n.fee!.offerK
      if (world.clubs[n.buyerId].finance.budgetK < 0 || withdraws(s, n)) {
        lines.push(bidLine(n, 'no-deal', offerK))
        continue
      }
      const draws = negotiationDraws(world, n.buyerId, n.cloneId)
      const copy = structuredClone(n)
      copy.hidden.reservationK = reservationPrice(world, clone, memo, draws.n, n.buyerId)
      const a = feeAnswer(copy, false, answerDraw(world, n), null, askingPrice(world, derived, clone, memo))
      if ('close' in a) {
        answers.push('reject')
        lines.push(bidLine(n, 'refused', offerK))
      } else {
        answers.push('agree' in a ? 'agree' : 'counter')
        live.push({ n, copy, offerK, a, draws, status: 'open' })
      }
    }
    const cloneRefuses = (n: Negotiation, draws: ReturnType<typeof negotiationDraws>): boolean =>
      cloneScore(world, derived, memo, n.buyerId, clone, seasonTaste(world, n.cloneId), draws.t).score < WM97.refuseBelow
    const yes = live.filter((x) => 'agree' in x.a)
    const p = world.phase
    const deadline = (p.kind === 'summer-window' && p.day + 1 === WM91.summer) || (p.kind === 'winter-window' && p.day + 1 === WM91.winter)
    if (deadline) {
      // on the deadline day the seller agrees the highest yes alone and the other fee-stage bids close outbid
      const winner = yes.length ? yes.reduce((best, x) => (x.offerK > best.offerK ? x : best)) : null
      if (winner) {
        if (cloneRefuses(winner.n, winner.draws)) lines.push(bidLine(winner.n, 'fell-through', winner.offerK, null, winner.offerK))
        continue
      }
    } else {
      // before the deadline the seller agrees every yes bid at its own offer; the clone may refuse each at once
      for (const x of yes) if (cloneRefuses(x.n, x.draws)) lines.push(bidLine(x.n, 'fell-through', x.offerK, null, x.offerK))
    }
    // the seller counters each live counter bid, then each AI buyer answers its counter in order
    const countered = live.filter((x) => 'counter' in x.a)
    for (const x of countered) {
      const rival = live.reduce<number | null>((best, y) => (y === x ? best : best === null || y.offerK > best ? y.offerK : best), null)
      x.copy.fee!.counterK = (x.a as { counter: number }).counter
      x.copy.fee!.rivalK = rival !== null && rival > x.offerK ? rival : null
      x.copy.turn = 'buyer'
    }
    for (const x of countered) {
      if (x.status !== 'open') continue
      const b = aiBid(x.copy, false)
      if ('close' in b) {
        lines.push(bidLine(x.n, 'no-deal', x.offerK, x.copy.fee!.counterK))
        x.status = 'closed'
      } else if ('agree' in b) {
        if (cloneRefuses(x.n, x.draws)) lines.push(bidLine(x.n, 'fell-through', x.offerK, x.copy.fee!.counterK, b.agree))
      }
    }
  }
  return { lines, answers }
}
const byCloneBuyer = (a: { cloneId: number; clubId: number | null }, b: { cloneId: number; clubId: number | null }): number =>
  a.cloneId - b.cloneId || (a.clubId ?? 0) - (b.clubId ?? 0)
const bidFields = (l: ManagerReportLine) => ({ kind: l.kind, cloneId: l.cloneId, clubId: l.clubId, outcome: l.outcome, offerK: l.offerK, askK: l.askK, feeK: l.feeK })

export function car056(): void {
  const seen = new Set<string>()
  // the first eleven worlds whose summer window brings a bid for a clone of the user's; more until all three answers are seen
  for (let i = 0, worlds = 0; worlds < 11 || seen.size < 3; i++) {
    assert.ok(i < 60, `60 seeds: ${worlds} worlds with a bid, answers ${[...seen].join(', ')}`)
    const seed = `car-056-${i}`, s = afterDraft(seed, 0)
    const bids = advanceToWaitingBids(s)
    if (!bids.length) continue
    worlds++
    for (const target of ['next-window', 'next-decision', { matchday: 3 }, 'season-end'] as SimulateTarget[]) {
      assert.deepEqual(nextStep(s, target), { stop: 'decision' }, `${seed}: nextStep toward ${JSON.stringify(target)}`)
    }
    rejected(s, { type: 'advance-window-day' }, 'pending-decisions')
    const step = autopilotStep(s, true)
    assert.ok(!('stop' in step), `${seed}: autopilotStep gives a step`)
    assert.deepEqual(step, { type: 'advance-window-day', autopilot: 'start' })
    const expected = expectedBidOutcome(s, bids)
    const nextId = Math.max(...s.world.market!.negotiations.map((n) => n.id)) + 1
    for (const a of expected.answers) seen.add(a)
    ok(s, step)
    const report = s.world.managerReport
    assert.ok(report, `${seed}: the run keeps a report`)
    const bidLines = report.lines.filter((l) => l.kind === 'bid')
    for (const l of bidLines) {
      assert.equal(l.wageK, null, `${seed}: a bid line has no wage`)
      assert.equal(l.years, null, `${seed}: a bid line has no length`)
    }
    // an AI club may also bid during the step and be answered in it; such a line belongs to talks the step opened
    const waited = (l: ManagerReportLine) => bids.some((n) => n.cloneId === l.cloneId && n.buyerId === l.clubId)
    for (const l of bidLines.filter((x) => !waited(x))) {
      assert.ok(s.world.market!.negotiations.some((n) => n.id >= nextId && n.cloneId === l.cloneId && n.buyerId === l.clubId && n.status === 'closed'), `${seed}: a line of talks the step opened`)
    }
    const got = bidLines.filter(waited).map(bidFields).sort(byCloneBuyer)
    assert.deepEqual(got, expected.lines.map(bidFields).sort(byCloneBuyer), `${seed}: the report's bid lines`)
    for (const n of waitingBids(s)) {
      assert.ok(!got.some((l) => l.kind === 'bid' && l.cloneId === n.cloneId && l.clubId === n.buyerId), `${seed}: the open bid ${n.id} is not in the report`)
    }
  }
  assert.deepEqual([...seen].sort(), ['agree', 'counter', 'reject'], 'over the seeds all three fee answers occur')
}

// ---------- CAR-057 ----------

export function car057(): void {
  // the first marked step on day 1 opens a renewal for exactly the clones renewalsDue names for the user's club
  {
    const s = afterDraft('car-057-0', 0), user = s.world.userClubId!
    const memo = marketDay(s.world, s.derived, false, managersOf(s.world, pack))
    const due = renewalsDue(s.world, s.derived, user, memo, new Set()).map((c) => c.id).sort((a, b) => a - b)
    assert.ok(due.length > 0, 'the user\'s club has renewals due on day 1')
    const step = autopilotStep(s, true)
    assert.ok(!('stop' in step))
    assert.deepEqual(step, { type: 'advance-window-day', autopilot: 'start' })
    ok(s, step)
    const opened = [...new Set((s.world.market?.negotiations ?? []).filter((n) => n.kind === 'renewal' && n.buyerId === user).map((n) => n.cloneId))].sort((a, b) => a - b)
    assert.deepEqual(opened, due, 'the renewals the first marked step opens')
  }
  // the marked step from winter day 1 does the same
  {
    // WM-282: on seed car-057-5 the board keeps the user to winter day 1 with a renewal due.
    const s = afterDraft('car-057-5', 0), user = s.world.userClubId!
    walkTo(s, (x) => x.world.phase.kind === 'winter-window' && x.world.phase.day === 1)
    const memo = marketDay(s.world, s.derived, false, managersOf(s.world, pack))
    const talks = new Set((s.world.market?.negotiations ?? []).filter((n) => n.status === 'open').map((n) => n.cloneId))
    for (const p of s.world.pendingTransfers ?? []) talks.add(p.cloneId)
    const due = renewalsDue(s.world, s.derived, user, memo, talks).map((c) => c.id).sort((a, b) => a - b)
    assert.ok(due.length > 0, 'the user\'s club has renewals due on winter day 1')
    const step = autopilotStep(s, true)
    assert.ok(!('stop' in step))
    assert.deepEqual(step, { type: 'advance-window-day', autopilot: 'start' })
    ok(s, step)
    const opened = [...new Set((s.world.market?.negotiations ?? []).filter((n) => n.kind === 'renewal' && n.buyerId === user).map((n) => n.cloneId))].sort((a, b) => a - b)
    assert.deepEqual(opened, due, 'the renewals the marked step from winter day 1 opens')
  }
  // a renewal the user opened, with the clone's counter waiting for him, is answered by aiTerms at maxWage
  {
    const s = afterDraft('car-057-0', 0), cloneId = 140 as CloneId   // a defender on 13k a week; a goalkeeper's demand can be the least wage, with nothing under it to offer
    const d = demand(s.world, s.derived, cloneId)
    const years = Math.min(5, Math.max(d.years, s.world.clones[cloneId].contract!.untilSeason - s.world.season))
    ok(s, { type: 'open-negotiation', cloneId, wageK: Math.max(3, Math.floor(d.wageK * 0.7)), years })
    ok(s, { type: 'advance-window-day' })
    const n = s.world.market!.negotiations.find((x) => x.cloneId === cloneId && x.kind === 'renewal')!
    assert.equal(n.status, 'open'); assert.equal(n.turn, 'buyer'); assert.equal(n.stage, 'terms')
    assert.ok(n.terms!.askWageK > n.terms!.offerWageK!, 'the clone\'s counter waits')
    const offerYears = n.terms!.offerYears ?? n.terms!.demandYears
    const offerK = n.terms!.offerWageK!, askK = n.terms!.askWageK
    const memo = marketDay(s.world, s.derived, false, managersOf(s.world, pack))
    const answer = aiTerms(n, maxWage(s.world, n, memo), false)
    const step = autopilotStep(s, true)
    assert.ok(!('stop' in step)); assert.deepEqual(step, { type: 'advance-window-day', autopilot: 'start' })
    ok(s, step)
    const after = s.world.market!.negotiations.find((x) => x.id === n.id)!
    if ('agree' in answer) {
      assert.equal(after.status, 'completed')
      assert.ok((s.world.news ?? []).some((x) => x.kind === 'renewal' && x.cloneId === cloneId && x.wageK === answer.agree && x.years === offerYears), 'the renewal is agreed at the ask and the length offered')
      const line = (s.world.managerReport?.lines ?? []).find((l) => l.kind === 'renewal' && l.cloneId === cloneId)
      assert.deepEqual(line, { kind: 'renewal', cloneId, clubId: null, outcome: 'done', offerK, askK, feeK: null, wageK: answer.agree, years: offerYears })
    } else if ('counter' in answer) {
      assert.equal(after.terms!.offerWageK, answer.counter)
      assert.equal(after.turn, 'clone')
    } else {
      assert.equal(after.status, 'closed')
    }
  }
  // a free agent's signing the user opened, with the clone's counter waiting, is answered by aiTerms at maxWage
  {
    // a free agent with a demand above the least wage (id 50, 6k a matchday): an offer at 70% of it is below the 70% floor and above 60%
    const s = afterDraft('car-057-0', 0), user = s.world.userClubId!, cloneId = 50 as CloneId
    const d = demand(s.world, s.derived, cloneId)
    ok(s, { type: 'open-negotiation', cloneId, wageK: Math.max(3, Math.floor(d.wageK * 0.7)), years: d.years })
    const n = s.world.market!.negotiations.find((x) => x.cloneId === cloneId && x.kind === 'free-agent')!
    n.openedDay -= WM97.hearsDays   // WM-97: the clone hears the opening on the next day
    ok(s, { type: 'advance-window-day' })
    assert.equal(n.status, 'open'); assert.equal(n.turn, 'buyer'); assert.equal(n.stage, 'terms')
    assert.ok(n.terms!.askWageK > n.terms!.offerWageK!, 'the clone\'s counter waits')
    const offerYears = n.terms!.offerYears ?? n.terms!.demandYears
    const memo = marketDay(s.world, s.derived, false, managersOf(s.world, pack))
    const answer = aiTerms(n, maxWage(s.world, n, memo), false)
    const step = autopilotStep(s, true)
    assert.ok(!('stop' in step)); assert.deepEqual(step, { type: 'advance-window-day', autopilot: 'start' })
    ok(s, step)
    const after = s.world.market!.negotiations.find((x) => x.id === n.id)!
    if ('agree' in answer) {
      assert.equal(after.status, 'completed')
      assert.equal(s.world.clones[cloneId].clubId, user, 'the free agent signs for the user\'s club')
      assert.ok((s.world.news ?? []).some((x) => x.kind === 'free-agent' && x.cloneId === cloneId && x.toClubId === user && x.wageK === answer.agree && x.years === offerYears), 'the signing at the ask and the length offered')
    } else if ('counter' in answer) {
      assert.equal(after.terms!.offerWageK, answer.counter)
      assert.equal(after.turn, 'clone')
    } else {
      assert.equal(after.status, 'closed')
    }
  }
  // a purchase the user opened, with the seller's counter waiting, is answered by aiBid with the limit min(limitBase(0) × valueView, the plan's fee limit)
  {
    const s = afterDraft('car-057-0', 0), user = s.world.userClubId!, cloneId = 4 as CloneId
    ok(s, { type: 'open-negotiation', cloneId, feeK: 366 })   // the seller's reservation price
    ok(s, { type: 'advance-window-day' })
    const n = s.world.market!.negotiations.find((x) => x.cloneId === cloneId && x.kind === 'purchase' && x.buyerId === user)!
    assert.equal(n.status, 'open'); assert.equal(n.stage, 'fee'); assert.equal(n.turn, 'buyer'); assert.ok(n.fee!.counterK !== null, 'the seller\'s counter waits')
    const offerK = n.fee!.offerK, counterK = n.fee!.counterK!, round = n.fee!.round
    const memo = marketDay(s.world, s.derived, false, managersOf(s.world, pack))
    const limit = Math.min(limitBase(s.world, s.derived, memo, user, s.world.clones[cloneId], 0) * valueView(s.world, user, cloneId), aiPlan(s.world, user, memo).feeLimitK)
    const copy = structuredClone(n)
    copy.hidden.limitK = limit
    const answer = aiBid(copy, false)
    const step = autopilotStep(s, true)
    assert.ok(!('stop' in step)); assert.deepEqual(step, { type: 'advance-window-day', autopilot: 'start' })
    ok(s, step)
    const after = s.world.market!.negotiations.find((x) => x.id === n.id)!
    if ('agree' in answer) {
      assert.equal(after.status, 'open'); assert.equal(after.stage, 'terms')
      assert.equal(after.fee!.agreedK, answer.agree)
      assert.equal(after.terms!.offerWageK, firstWageOffer(s.world, { ...n, terms: { ...n.terms!, demandWageK: after.terms!.demandWageK, demandYears: after.terms!.demandYears } }))
    } else if ('counter' in answer) {
      assert.equal(after.status, 'open'); assert.equal(after.stage, 'fee'); assert.equal(after.turn, 'seller')
      assert.equal(after.fee!.offerK, answer.counter)
      assert.equal(after.fee!.round, round + 1)
    } else {
      assert.equal(after.status, 'closed'); assert.equal(after.end, answer.close)
    }
    assert.ok(counterK > 0 && offerK > 0)
  }
  // a purchase whose fee is agreed with no wage offered yet gets firstWageOffer for the length the clone prefers
  {
    const s = afterDraft('car-057-0', 0), user = s.world.userClubId!, cloneId = 4 as CloneId
    ok(s, { type: 'open-negotiation', cloneId, feeK: 366 })
    ok(s, { type: 'advance-window-day' })
    const open = s.world.market!.negotiations.find((x) => x.cloneId === cloneId && x.kind === 'purchase' && x.buyerId === user)!
    ok(s, { type: 'accept', negotiationId: open.id })
    const n = s.world.market!.negotiations.find((x) => x.id === open.id)!
    assert.equal(n.stage, 'terms'); assert.equal(n.turn, 'buyer'); assert.equal(n.terms!.offerWageK, null); assert.equal(n.terms!.offerYears, null)
    const expectedWage = firstWageOffer(s.world, n), expectedYears = n.terms!.demandYears
    const step = autopilotStep(s, true)
    assert.ok(!('stop' in step)); assert.deepEqual(step, { type: 'advance-window-day', autopilot: 'start' })
    ok(s, step)
    const after = s.world.market!.negotiations.find((x) => x.id === n.id)!
    assert.equal(after.terms!.offerWageK, expectedWage, 'the first wage offer')
    assert.equal(after.terms!.offerYears, expectedYears, 'for the length the clone prefers')
  }
  // over the run the user's club opens no purchase, no signing and no pre-contract, and each clone keeps the listing the user gave him
  {
    // WM-282: on seed car-057-7 the board keeps the user to the summary; a sacked user's old club would open talks as an AI club.
    const s = afterDraft('car-057-7', 0), user = s.world.userClubId!
    const mine = Object.values(s.world.clones).filter((c) => c.clubId === user && c.contract && !c.contract.academy).sort((a, b) => a.id - b.id)
    ok(s, { type: 'set-listed', cloneId: mine[0].id, listed: true })
    const listings = new Map(Object.values(s.world.clones).filter((c) => c.clubId === user).map((c) => [c.id, !!c.listed]))
    let first = true
    for (let n = 0; n < 400; n++) {
      // WM-282, WM-135: the user's board may sack him; he takes the first offer.
      const offer = pendingDecisions(s).find((d) => d.kind === 'job-offer')
      if (offer?.kind === 'job-offer') { ok(s, { type: 'accept-offer', offerId: offer.offerId }); continue }
      const step = autopilotStep(s, first)
      if ('stop' in step) { assert.equal(step.stop, 'target-reached'); break }
      assert.ok(isMarked(step) && markOf(step) === (first ? 'start' : 'on'), 'a marked step')
      ok(s, step); first = false
      for (const x of s.world.market?.negotiations ?? []) {
        if (x.buyerId === user && x.kind !== 'renewal') assert.fail(`the user's club opened a ${x.kind} for ${x.cloneId}`)
      }
      for (const item of s.world.news ?? []) {
        if (item.season === 1 && item.toClubId === user && (item.kind === 'purchase' || item.kind === 'free-agent' || item.kind === 'pre-contract' || item.kind === 'pre-agreement')) {
          assert.fail(`the user's club made a ${item.kind} for ${item.cloneId}`)
        }
      }
    }
    assert.deepEqual(s.world.phase, { kind: 'season-end', stage: { name: 'summary' } })
    for (const c of Object.values(s.world.clones).filter((x) => x.clubId === user)) {
      assert.equal(!!c.listed, listings.get(c.id), `the listing of clone ${c.id}`)
    }
  }
}

// ---------- CAR-058 ----------

export function car058(): void {
  // 10 clones able to play before a matchday: without the mark squad-short; with it the signing emergencyChoice names, then the matchday
  {
    const s = afterDraft('car-058-1', 0)
    walkTo(s, (x) => x.world.phase.kind === 'matchday' && x.world.phase.next === 1)
    const user = s.world.userClubId!, competition = userDivision(s.world)
    const fit = available(s.world, user, competition)
    assert.ok(fit.length > 10)
    for (const c of fit.slice(10)) c.injuredFor = 5
    assert.equal(available(s.world, user, competition).length, 10)
    const need = emergencyNeed(s.world, user, competition)!
    assert.ok(need, 'the club is short of 11')
    const expected = emergencyChoice(s.world, s.derived, user, need.role)!
    assert.ok(expected, 'a free agent emergencyChoice names')
    assert.ok(pendingDecisions(s).some((d) => d.kind === 'squad-short'))
    rejected(s, { type: 'play-matchday' }, 'squad-short')
    const step = autopilotStep(s, true)
    assert.ok(!('stop' in step)); assert.deepEqual(step, { type: 'play-matchday', autopilot: 'start' })
    ok(s, step)
    assert.equal(s.world.clones[expected.id].clubId, user, 'the signing emergencyChoice names')
    assert.deepEqual(s.world.phase, { kind: 'matchday', next: 2 })
    assert.ok((s.world.managerReport?.lines ?? []).some((l) => l.kind === 'squad-signing' && l.cloneId === expected.id), 'the report holds the signing')
  }
  // squad under WM-41's minimums on the summer window's last day, with free agents: without the mark squad-illegal; with it WM-42's upkeep fills them
  const illegalWorld = (seed: string): Session => {
    const s = afterDraft(seed, 0), user = s.world.userClubId!
    s.world.phase = { kind: 'summer-window', day: WM91.summer }
    const ai = pack.league.clubIds.find((k) => k !== user)!
    const eligible = Object.values(s.world.clones).filter((c) => c.clubId === user && ageOf(c, s.world.season) >= WM39.eligibleAge)
    const forwards = eligible.filter((c) => c.role === 'F').sort((a, b) => a.id - b.id)
    for (const c of forwards.slice(WM41.roleMin.F - 1)) c.clubId = ai
    clubsChanged(s.world)   // clones moved by hand
    s.derived = buildDerived(s.world)
    assert.ok(squadProblems(s.world, user).length > 0, 'the squad is under WM-41\'s minimums')
    return s
  }
  {
    const s = illegalWorld('car-058-2'), user = s.world.userClubId!
    assert.ok(freeAgents(s.world).length > 0, 'free agents are left')
    rejected(s, { type: 'advance-window-day' }, 'squad-illegal')
    const step = autopilotStep(s, true)
    assert.ok(!('stop' in step)); assert.deepEqual(step, { type: 'advance-window-day', autopilot: 'start' })
    ok(s, step)
    assert.deepEqual(squadProblems(s.world, user), [], 'WM-42\'s upkeep filled the minimums')
    assert.deepEqual(s.world.phase, { kind: 'matchday', next: 1 })
    assert.ok((s.world.news ?? []).some((n) => n.kind === 'upkeep' && n.toClubId === user), 'the upkeep signed for the user\'s club')
  }
  {
    const s = illegalWorld('car-058-2'), user = s.world.userClubId!
    for (const c of Object.values(s.world.clones)) if (c.clubId === null) delete s.world.clones[c.id]
    s.derived = buildDerived(s.world)
    assert.equal(freeAgents(s.world).length, 0, 'no free agent is left')
    rejected(s, { type: 'advance-window-day' }, 'squad-illegal')
    const step = autopilotStep(s, true)
    assert.ok(!('stop' in step)); assert.deepEqual(step, { type: 'advance-window-day', autopilot: 'start' })
    ok(s, step)
    assert.ok(squadProblems(s.world, user).length > 0, 'the window closes with the minimums unmet')
    assert.deepEqual(s.world.phase, { kind: 'matchday', next: 1 })
  }
  // the Accord's sale order on the last matchday below the line: no clone chosen, then one chosen
  const saleWorld = (seed: string): Session => {
    const s = afterDraft(seed, 0), user = s.world.userClubId!
    s.world.phase = { kind: 'matchday', next: WM34.matchdays }
    s.world.clubs[user].finance.budgetK = -40_000
    s.world.clubs[user].finance.saleOrder = { season: s.world.season, matchday: WM34.matchdays, left: 1, cloneId: null }
    s.derived = buildDerived(s.world)
    startSeason(s)   // a matchday needs the season's strength means
    return s
  }
  {
    const s = saleWorld('car-058-3'), user = s.world.userClubId!
    const expected = saleCandidates(s, user).find((c) => bestOffer(s, c) !== null)!
    assert.ok(expected, 'the most valuable clone the Accord may sell')
    assert.ok(pendingDecisions(s).some((d) => d.kind === 'sale-order'))
    rejected(s, { type: 'play-matchday' }, 'pending-decisions')
    const step = autopilotStep(s, true)
    assert.ok(!('stop' in step)); assert.deepEqual(step, { type: 'play-matchday', autopilot: 'start' })
    ok(s, step)
    assert.notEqual(s.world.clones[expected.id].clubId, user, 'the Accord sold the most valuable clone it may sell')
    const item = (s.world.news ?? []).find((n) => n.kind === 'purchase' && n.cloneId === expected.id && n.fromClubId === user)!
    assert.ok(item && item.toClubId !== null && item.toClubId !== user, 'a sale of the clone between two clubs')
    assert.ok((s.world.managerReport?.lines ?? []).some((l) => l.kind === 'forced-sale' && l.cloneId === expected.id && l.clubId === item.toClubId && l.feeK === item.feeK), 'the report holds the forced sale')
  }
  {
    const s = saleWorld('car-058-3'), user = s.world.userClubId!
    const candidates = saleCandidates(s, user)
    const chosen = candidates.find((c) => c.id !== candidates[0].id && bestOffer(s, c) !== null)!
    assert.ok(chosen, 'another clone the Accord may sell')
    ok(s, { type: 'choose-forced-sale', cloneId: chosen.id })
    assert.ok(!pendingDecisions(s).some((d) => d.kind === 'sale-order'))
    const step = autopilotStep(s, true)
    assert.ok(!('stop' in step)); assert.deepEqual(step, { type: 'play-matchday', autopilot: 'start' })
    ok(s, step)
    assert.notEqual(s.world.clones[chosen.id].clubId, user, 'the Accord sold the clone the user chose')
    assert.ok((s.world.news ?? []).some((n) => n.kind === 'purchase' && n.cloneId === chosen.id && n.fromClubId === user && n.toClubId !== null))
  }
}

// ---------- CAR-059 ----------

export function car059(): void {
  // the row's own seed car-059; the board keeps the user (boardKeepsUser), so a sacking no longer ends the run
  const s = afterDraft('car-059', 0)
  s.boardKeepsUser = true
  // season 1 on autopilot to its summary
  const season1 = runAutopilot(s, {
    check: (_, step, n) => {
      assert.ok(isMarked(step) && markOf(step) === (n === 0 ? 'start' : 'on'), `the mark of ${step.type}`)
    },
  })
  assert.equal(season1.stop, 'target-reached')
  assert.deepEqual(s.world.phase, { kind: 'season-end', stage: { name: 'summary' } })
  // continue: the user's youth draft turns are auto-draft-youth with the mark, each taking chooseDraftPick's prospect; the run goes
  // on through season 2 and stops with target-reached at its summary
  ok(s, { type: 'continue' })
  assert.equal(s.world.phase.kind, 'season-end')
  const user = s.world.userClubId!
  const picks: number[] = []
  let first = true
  let stop: StopReason = 'target-reached'
  for (let n = 0; n < 400; n++) {
    const step = autopilotStep(s, first)
    if ('stop' in step) { stop = step.stop; break }
    assert.ok(isMarked(step) && markOf(step) === (first ? 'start' : 'on'), `the mark of ${step.type}`)
    if (step.type === 'auto-draft-youth') {
      const phase = s.world.phase
      if (!(phase.kind === 'season-end' && phase.stage.name === 'youth-draft')) assert.fail('a youth pick in the youth draft')
      const turn = youthTurn(s.world, phase.stage.draft)
      assert.ok(turn, 'the user is on the clock')
      assert.equal(turn.clubId, user, 'the user is on the clock')
      const expected = chooseDraftPick(s.world, s.derived, user, turn.state.prospects)
      picks.push(expected)
      ok(s, step)
      assert.equal(s.world.clones[expected].clubId, user, 'the prospect chooseDraftPick names joins his club')
    } else {
      assert.ok(step.type === 'advance-window-day' || step.type === 'play-matchday', `unexpected step ${step.type}`)
      ok(s, step)
    }
    first = false
  }
  assert.equal(stop, 'target-reached')
  assert.deepEqual(s.world.phase, { kind: 'season-end', stage: { name: 'summary' } })
  assert.equal(s.world.season, 2)
  assert.ok(picks.length > 0, 'the user had youth picks')
  const lines = (s.world.managerReport?.lines ?? []).filter((l) => l.kind === 'youth')
  for (const cloneId of picks) {
    assert.ok(lines.some((l) => l.kind === 'youth' && l.cloneId === cloneId), `the report holds youth pick ${cloneId}`)
  }
}

// ---------- CAR-060 ----------

export function car060(): void {
  const snap = (s: Session) => ({ hash: worldHash(s.world), journal: s.journal.length, version: s.version })
  const userOf = (s: Session): ClubId => s.world.userClubId!
  // season-1 draft on the user's turn: decision, no command applied
  {
    const s = createCareer(pack, { seed: 'car-060', userClubId: pack.league.clubIds[0], coach: testCoach(pack) }) as Session
    assert.ok(pendingDecisions(s).some((d) => d.kind === 'draft-pick'))
    const before = snap(s)
    assert.deepEqual(autopilotStep(s, true), { stop: 'decision' })
    assert.deepEqual(snap(s), before)
  }
  // summer-window day 1: a bid waiting alone gives the marked step; beside the manager's pick it stops with decision
  {
    const s = afterDraft('car-060', 0), user = userOf(s)
    const clone = Object.values(s.world.clones).filter((c) => c.clubId === user && c.contract && !c.contract.academy && ageOf(c, s.world.season) >= WM39.eligibleAge).sort((a, b) => a.id - b.id)[0]
    const ai = pack.league.clubIds.find((k) => k !== user)!
    openNegotiation(s, ai, clone.id, { feeK: 100 }, { limitK: 1000, need: { kind: 'upgrade', starterId: clone.id } })
    assert.ok(pendingDecisions(s).some((d) => d.kind === 'negotiation-reply'))
    const step = autopilotStep(s, true)
    assert.ok(!('stop' in step), 'a bid waiting alone does not stop the autopilot')
    assert.deepEqual(step, { type: 'advance-window-day', autopilot: 'start' })
    // beside the manager's pick it stops with decision and applies no command
    const w = copyOf(s)
    w.world.retiredManager = w.world.userManager!
    w.world.userManager = null
    w.derived = buildDerived(w.world)
    assert.ok(pendingDecisions(w).some((d) => d.kind === 'choose-coach'))
    assert.ok(pendingDecisions(w).some((d) => d.kind === 'negotiation-reply'))
    const before = snap(w)
    assert.deepEqual(autopilotStep(w, true), { stop: 'decision' })
    assert.deepEqual(snap(w), before)
  }
  // youth draft: a youth pick alone gives auto-draft-youth marked; beside the manager's pick it stops with decision
  {
    const y = afterDraft('car-060', 0), user = userOf(y)
    const prospect = Object.values(y.world.clones).find((c) => c.clubId === null)!.id
    y.world.phase = { kind: 'season-end', stage: { name: 'youth-draft', draft: { order: [user], round: 0, pick: 0, prospects: [prospect] } } }
    y.derived = buildDerived(y.world)
    assert.ok(pendingDecisions(y).some((d) => d.kind === 'youth-pick'))
    const step = autopilotStep(y, true)
    assert.ok(!('stop' in step), 'a youth pick alone does not stop the autopilot')
    assert.deepEqual(step, { type: 'auto-draft-youth', autopilot: 'start' })
    const w = copyOf(y)
    w.world.retiredManager = w.world.userManager!
    w.world.userManager = null
    w.derived = buildDerived(w.world)
    assert.ok(pendingDecisions(w).some((d) => d.kind === 'choose-coach'))
    assert.ok(pendingDecisions(w).some((d) => d.kind === 'youth-pick'))
    const before = snap(w)
    assert.deepEqual(autopilotStep(w, true), { stop: 'decision' })
    assert.deepEqual(snap(w), before)
  }
  // a user without a club and an offer open: job-offer stops it with decision, no command applied
  {
    const s = afterDraft('car-060', 0)
    s.world.userClubId = null
    s.world.noClub = { league: 0, offers: [{ offerId: 1, clubId: pack.league.clubIds[0] }] }
    s.derived = buildDerived(s.world)
    assert.ok(pendingDecisions(s).some((d) => d.kind === 'job-offer'))
    const before = snap(s)
    assert.deepEqual(autopilotStep(s, true), { stop: 'decision' })
    assert.deepEqual(snap(s), before)
    // with no offer open it gets nextStep's command, unmarked
    s.world.noClub = { league: 0, offers: [] }
    s.derived = buildDerived(s.world)
    assert.deepEqual(pendingDecisions(s), [])
    const next = nextStep(s, 'season-end')
    assert.ok(!('stop' in next))
    const step = autopilotStep(s, true)
    assert.deepEqual(step, next)
    assert.ok(!('autopilot' in step), 'the step is unmarked')
  }
  // the summary stops it with target-reached, no command applied
  {
    const s = afterDraft('car-060', 0)
    s.world.phase = { kind: 'season-end', stage: { name: 'summary' } }
    s.derived = buildDerived(s.world)
    const before = snap(s)
    assert.deepEqual(autopilotStep(s, true), { stop: 'target-reached' })
    assert.deepEqual(snap(s), before)
  }
}

// ---------- CAR-061 ----------

export function car061(): void {
  // the row's own seed car-061; the board keeps the user (boardKeepsUser), so a sacking no longer ends the run
  const opts = { seed: 'car-061', boardKeepsUser: true, userClubId: pack.league.clubIds[0], coach: testCoach(pack) }
  const start = (): { s: Session; listedId: CloneId } => {
    const s = createCareer(pack, opts) as Session
    ok(s, { type: 'auto-complete-draft' })
    assert.equal(s.world.delegation, undefined, 'all 3 switches off')
    const mine = Object.values(s.world.clones).filter((c) => c.clubId === s.world.userClubId && c.contract && !c.contract.academy).sort((a, b) => a.id - b.id)
    const listedId = mine[0].id
    ok(s, { type: 'set-listed', cloneId: listedId, listed: true })
    assert.equal(s.world.clones[listedId].listed, true)
    return { s, listedId }
  }
  const runOnce = () => {
    const { s } = start()
    let first = true
    const steps: Command[] = []
    for (let n = 0; n < 400; n++) {
      const step = autopilotStep(s, first)
      if ('stop' in step) { assert.equal(step.stop, 'target-reached'); break }
      assert.ok(isMarked(step) && markOf(step) === (first ? 'start' : 'on'), `the mark of ${step.type}`)
      assert.ok(step.type === 'advance-window-day' || step.type === 'play-matchday', `the run's step ${step.type}`)
      ok(s, step)
      assert.equal(s.autopilot, undefined, 'Session.autopilot is unset after each step')
      assert.equal(s.world.delegation, undefined, 'the world\'s switches stay absent')
      steps.push(step); first = false
    }
    assert.deepEqual(s.world.phase, { kind: 'season-end', stage: { name: 'summary' } })
    const auto = s.journal.filter((c) => isMarked(c))
    assert.deepEqual(auto.map((c) => c.type), steps.map((c) => c.type))
    assert.deepEqual(auto.map((c) => markOf(c)), steps.map((_, i) => (i === 0 ? 'start' : 'on')))
    assert.ok(auto.every((c) => c.type === 'advance-window-day' || c.type === 'play-matchday'))
    assert.equal(worldHash(replay(pack, opts, s.journal).world), worldHash(s.world), 'the journal replay gives the same world')
    return { hash: worldHash(s.world), report: structuredClone(s.world.managerReport) }
  }
  const a = runOnce(), b = runOnce()
  assert.equal(a.hash, b.hash, 'two runs give the same world hash')
  assert.deepEqual(a.report, b.report, 'two runs give the same report')
  assert.ok(a.report, 'the run keeps a report')
  // stopped at matchday 10, its world written and read as a save: validate-world passes with its report and it steps on to the same hash
  const { s } = start()
  let first = true
  for (let n = 0; n < 400; n++) {
    if (s.world.phase.kind === 'matchday' && s.world.phase.next === 10) break
    const step = autopilotStep(s, first)
    assert.ok(!('stop' in step), 'the run toward matchday 10')
    assert.ok(isMarked(step) && markOf(step) === (first ? 'start' : 'on'), `the mark of ${step.type}`)
    ok(s, step); first = false
  }
  assert.deepEqual(s.world.phase, { kind: 'matchday', next: 10 })
  const encoded = JSON.parse(JSON.stringify(encodeWorld(s.world)))
  assert.deepEqual(validateWorld(encoded), [])
  const read = decodeWorld(encoded)
  assert.ok(!('errors' in read), 'the read save decodes')
  if ('errors' in read) return
  assert.deepEqual(read.world.managerReport, s.world.managerReport, 'the save keeps the report')
  assert.equal(worldHash(read.world), worldHash(s.world), 'the read save has the same hash')
  const cont = (x: Session): void => {
    x.boardKeepsUser = true   // the session's, which neither the save nor the copy keeps
    for (let n = 0; n < 400; n++) {
      const step = autopilotStep(x, false)
      if ('stop' in step) { assert.equal(step.stop, 'target-reached'); return }
      assert.ok(isMarked(step) && markOf(step) === 'on', `the mark of ${step.type} after the save`)
      ok(x, step)
    }
    assert.fail('the run after the save did not stop')
  }
  const original = copyOf(s), decoded = openSession(pack, read.world, s.journal)
  cont(original); cont(decoded)
  assert.equal(worldHash(decoded.world), worldHash(original.world), 'the read save steps on to the same hash')
  assert.equal(worldHash(decoded.world), a.hash, 'and to the full run\'s hash')
}

// ---------- CAR-062 ----------

/** The matches of the user's club played this season: his friendlies, his league fixtures and his cup matches. */
function userMatches(world: World, user: ClubId): number {
  let n = 0
  for (const f of world.seasonState.friendlies ?? []) if ((f.homeId === user || f.awayId === user) && f.result !== null) n++
  const st = world.seasonState.divisions[userDivision(world)]
  for (const f of schedule(st.positions)) if ((f.homeId === user || f.awayId === user) && st.results[f.index] !== null) n++
  for (const cup of world.seasonState.cups ?? []) {
    for (const round of cup.rounds) for (const t of round.ties) if ((t.homeId === user || t.awayId === user) && t.result !== null) n++
    for (const group of cup.groups ?? []) {
      const fixtures = cupGroupFixtures(group)
      group.results.forEach((r, i) => { if (r !== null && (fixtures[i].homeId === user || fixtures[i].awayId === user)) n++ })
    }
  }
  return n
}

export function car062(): void {
  const seen = { refused: false, noDeal: false, outbidOrTakenOver: false }
  let kept: Session | null = null
  let totalBidLines = 0, totalCollected = 0
  // the row's own ten seeds, car-062-0 to car-062-8 and car-062-12 (car-062-12 replaces car-062-9, whose sale talk no
  // longer ends outbid with the starting budgets of WM-46), the board keeping the user (boardKeepsUser) through the season
  // and its review; before, each change of the match results moved the row to the first ten seeds whose boards happened to keep him.
  const seeds = [...Array.from({ length: 9 }, (_, i) => `car-062-${i}`), 'car-062-12']
  for (const seed of seeds) {
    const s = afterDraft(seed, 0), user = s.world.userClubId!
    s.boardKeepsUser = true
    // list the best non-starter the user may list, so AI clubs can bid for him and the seeds see a sale talk ended outbid (deadline day or a completed deal) or, on an old save, taken-over 
    const starters = new Set(s.world.clubs[user].lineup?.starters ?? [])
    const listed = Object.values(s.world.clones)
      .filter((c) => c.clubId === user && c.contract && !c.contract.academy && ageOf(c, s.world.season) >= WM39.eligibleAge && c.joinedSeason !== s.world.season && !starters.has(c.id))
      .sort((a, b) => b.marketValueK - a.marketValueK || a.id - b.id)[0]
    ok(s, { type: 'set-listed', cloneId: listed.id, listed: true })
    // keyed by the talk itself: negotiation ids restart in each window's market
    const collected = new Map<Negotiation, { end: Negotiation['end'] }>()
    const collect = (n: Negotiation | undefined): void => {
      if (!n || n.sellerId !== user) return
      if (n.status === 'closed' || n.status === 'completed') collected.set(n, { end: n.end ?? null })
    }
    let first = true
    for (let n = 0; n < 400; n++) {
      const step = autopilotStep(s, first)
      if ('stop' in step) { assert.equal(step.stop, 'target-reached'); break }
      assert.ok(isMarked(step) && markOf(step) === (first ? 'start' : 'on'), `${seed}: the mark of ${step.type}`)
      const before = new Map((s.world.market?.negotiations ?? []).map((x) => [x.id, x]))
      const r = applyCommand(s, step)
      if (!r.ok) assert.fail(`${seed}: ${step.type} rejected: ${JSON.stringify(r.rejection)}`)
      const events = r.events
      for (const x of s.world.market?.negotiations ?? []) collect(x)
      for (const e of events) if (e.type === 'negotiation-updated' && (e.status === 'closed' || e.status === 'completed')) collect(before.get(e.negotiationId))
      first = false
    }
    assert.deepEqual(s.world.phase, { kind: 'season-end', stage: { name: 'summary' } })
    if (!kept) kept = s
    const report = s.world.managerReport
    assert.ok(report, `${seed}: the report`)
    assert.equal(report!.season, 1)
    const lines = report!.lines
    assert.ok(lines.every((l) => l.kind !== 'purchase' && l.kind !== 'signing' && l.kind !== 'pre-contract'), `${seed}: the user opened no talks`)
    const bidLines = lines.filter((l) => l.kind === 'bid')
    const renewalLines = lines.filter((l) => l.kind === 'renewal')
    const news = (s.world.news ?? []).filter((n) => n.season === 1)
    for (const item of news.filter((n) => n.kind === 'purchase' && n.fromClubId === user && n.toClubId !== null && n.toClubId !== user)) {
      assert.ok(bidLines.some((l) => l.outcome === 'done' && l.cloneId === item.cloneId && l.clubId === item.toClubId && l.feeK === item.feeK),
        `${seed}: the sale of ${item.cloneId} is a bid line done with the same buyer and fee`)
    }
    for (const item of news.filter((n) => n.kind === 'renewal' && n.fromClubId === user)) {
      assert.ok(renewalLines.some((l) => l.outcome === 'done' && l.cloneId === item.cloneId && l.wageK === item.wageK && l.years === item.years),
        `${seed}: the renewal of ${item.cloneId} is a renewal line done with the same wage and length`)
    }
    for (const l of bidLines) {
      if (l.outcome === 'refused') {
        seen.refused = true
        assert.ok(l.offerK !== null && l.offerK > 0, `${seed}: a refused bid carries the fee offered`)
        assert.equal(l.askK, null)
        assert.equal(l.feeK, null)
      }
      if (l.outcome === 'no-deal') {
        if (l.askK !== null) seen.noDeal = true
        assert.ok(l.offerK !== null && l.offerK > 0, `${seed}: a no-deal bid carries the last offer`)
        assert.ok(l.askK === null || l.askK > 0, `${seed}: a no-deal bid after a counter carries the counter`)
        assert.equal(l.feeK, null)
      }
      if (l.outcome === 'done') assert.ok(l.feeK !== null && l.feeK > 0, `${seed}: a done bid carries the fee`)
      if (l.outcome === 'fell-through') assert.ok(l.feeK !== null && l.feeK > 0, `${seed}: a fell-through bid carries the fee agreed`)
    }
    const view = runQuery(s, { type: 'newspaper' }) as NewspaperView
    assert.ok(view.report, `${seed}: the newspaper query carries the report`)
    assert.equal(view.report!.season, report!.season)
    assert.equal(view.report!.matches, report!.matches)
    assert.equal(view.report!.lines.length, lines.length)
    view.report!.lines.forEach((vl, i) => {
      const { name, inWorld, ...rest } = vl
      assert.deepEqual(rest, { ...lines[i], joins: lines[i].joins ?? null, share: lines[i].share ?? null, refusal: lines[i].refusal ?? null }, `${seed}: view line ${i} is the report line`)
      assert.ok(name, `${seed}: view line ${i} names its clone`)
      assert.equal(inWorld, Object.hasOwn(s.world.clones, vl.cloneId), `${seed}: view line ${i} says whether he is still in the world`)
    })
    // a talk ended because the clone chose another club (chose-other) has no line either (manager-report.ts)
    const counted = [...collected.values()].filter((c) => c.end !== 'outbid' && c.end !== 'taken-over' && c.end !== 'chose-other').length
    if ([...collected.values()].some((c) => c.end === 'outbid' || c.end === 'taken-over')) seen.outbidOrTakenOver = true
    totalBidLines += bidLines.length
    totalCollected += counted
  }
  assert.ok(seen.refused, 'a bid the manager refused is in the report')
  assert.ok(seen.noDeal, 'a bid that ended no-deal after he asked more is in the report')
  assert.equal(totalBidLines, totalCollected, 'one bid line for each closed or completed sale talk whose end is none of outbid, taken-over and chose-other')
  assert.ok(seen.outbidOrTakenOver, 'a sale talk ended outbid (on the deadline day or when a deal completed; taken-over stays readable in old saves) over the seeds')
  // the generated two-league world of UMG-023: matches counts the friendlies, the league and the cup matches of the user's club
  {
    const g = generateWorld({ almanac: SMALL, almanacClubs: CLUBS, official: OFFICIAL, officialClubs: OFFICIAL_CLUBS, size: TWO, seed: 'g155' })
    const small = buildPackIndex(g.pack, 'g155-small')
    // the career on seed g155-1 in g155's world, the board keeping the user 
    const userClubId = harnessUserClub(small, careerWorld(small, 'g155-1', [], TWO))
    const t = createCareer(small, { seed: 'g155-1', league: 0, userClubId, clubs: g.clubs, coach: 17, size: TWO, boardKeepsUser: true })
    assert.ok(!('error' in t), JSON.stringify(t))
    ok(t as Session, { type: 'auto-complete-draft' })
    let first = true
    for (let n = 0; n < 400; n++) {
      const step = autopilotStep(t as Session, first)
      if ('stop' in step) { assert.equal(step.stop, 'target-reached'); break }
      assert.ok(isMarked(step) && markOf(step) === (first ? 'start' : 'on'), `two-league: the mark of ${step.type}`)
      ok(t as Session, step); first = false
    }
    assert.deepEqual((t as Session).world.phase, { kind: 'season-end', stage: { name: 'summary' } })
    const report = (t as Session).world.managerReport
    assert.ok(report, 'two-league: the report')
    assert.equal(report!.matches, userMatches((t as Session).world, (t as Session).world.userClubId!))
    assert.ok(report!.matches > WM34.matchdays, 'friendlies and cup matches count beside the league')
  }
  // continue, the youth draft and one unmarked window day; on a copy a second run
  {
    const s = kept!
    const old = structuredClone(s.world.managerReport)
    ok(s, { type: 'continue' })
    assert.deepEqual(s.world.managerReport, old, 'the report stays through continue')
    for (let n = 0; n < 100 && !(s.world.phase.kind === 'summer-window' && s.world.phase.day === 1); n++) {
      const decisions = pendingDecisions(s)
      if (decisions.some((d) => d.kind === 'youth-pick')) ok(s, { type: 'auto-draft-youth' })
      else assert.fail(`unexpected youth-draft decision ${JSON.stringify(decisions)}`)
      assert.deepEqual(s.world.managerReport, old, 'the report stays through the youth draft')
    }
    assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
    assert.deepEqual(s.world.managerReport, old)
    ok(s, { type: 'advance-window-day' })
    assert.equal(s.world.managerReport, undefined, 'the unmarked window day deletes the report')
    const second = copyOf(s)
    const step = autopilotStep(second, true)
    assert.ok(!('stop' in step)); assert.deepEqual(step, { type: 'advance-window-day', autopilot: 'start' })
    ok(second, step)
    assert.ok(second.world.managerReport, 'the second run starts a new report')
    assert.equal(second.world.managerReport!.season, 2)
  }
}
