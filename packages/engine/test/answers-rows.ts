// Row VIS-036 (WM-113): the Home's newspaper reports each answer that moved or ended the user's own purchase or signing
// talks on the page of the day it was given, a counter waiting for him stays a decision, a deal done is told once, reading the
// page changes nothing, and a decision's Accept is marked refused exactly when the engine's command check refuses it. Expected
// values are read from the market's negotiations before and after each advance and from applyCommand, never from the answers'
// own code. Run by answers.test.ts and by specs/adapters/views.ts.
import assert from 'node:assert/strict'

import {
  WM39, ageOf, applyCommand, assertViewShape, buildDerived, buildPackIndex, createCareer, pendingDecisions, runQuery, worldHash,
  type ClubId, type Command, type Negotiation, type NewspaperView, type Session,
} from '../src/index.ts'
import { committedK } from '../src/pending.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const SEED = 'vis-036'
const career = (userAi = false): Session => {
  const s = createCareer(pack, { seed: SEED, userClubId: pack.league.clubIds[2], ...testUser(pack) }) as Session
  if (userAi) s.harness = { userAi: true }
  return s
}
function ok(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : r.rejection.code}`)
}
const frozen = (s: Session) => [worldHash(s.world), s.version, s.journal.length]
const paper = (s: Session): NewspaperView => {
  const before = frozen(s)
  const v = runQuery(s, { type: 'newspaper' })
  assert.deepEqual(frozen(s), before, 'reading the newspaper changed the session')
  assertViewShape(v)
  if (v.kind !== 'newspaper') throw new Error('newspaper')
  return v
}
const copy = (s: Session): Session => {
  const world = structuredClone(s.world)
  return { pack: s.pack, world, derived: buildDerived(world), journal: [], version: 0 }
}

type Snap = { status: Negotiation['status']; stage: Negotiation['stage']; waiting: boolean }
/** The user's purchase and signing talks as a buyer, by id. */
function mine(s: Session): Map<number, Snap & { n: Negotiation }> {
  const user = s.world.userClubId
  const out = new Map<number, Snap & { n: Negotiation }>()
  for (const n of s.world.market?.negotiations ?? []) {
    if (n.buyerId === user && (n.kind === 'purchase' || n.kind === 'free-agent')) out.set(n.id, { status: n.status, stage: n.stage, waiting: n.waiting !== undefined, n })
  }
  return out
}
/** The answers an advance gave, read from the talks before and after it: an end, the fee agreed, the deal done, a wait. */
function answersBetween(before: Map<number, Snap>, after: Map<number, Snap & { n: Negotiation }>): string[] {
  const out: string[] = []
  for (const [id, b] of before) {
    const a = after.get(id)
    if (!a || b.status !== 'open') continue
    if (a.status === 'closed') out.push(`${id}:ended:${a.n.end}:${a.n.end === 'refused' ? a.n.refusal ?? '' : ''}`)
    else if (a.status === 'completed') out.push(`${id}:completed`)
    else if (b.stage === 'fee' && a.stage === 'terms') out.push(`${id}:fee-agreed`)
    else if (!b.waiting && a.waiting) out.push(`${id}:waiting`)
  }
  return out.sort()
}
const printed = (v: NewspaperView) => v.answers.map((a) => `${a.negotiationId}:${a.answer}${a.answer === 'ended' ? `:${a.end}:${a.refusal ?? ''}` : ''}`).sort()

/**
 * the Accept of each open talks of the user whose turn is his is marked refused with the code applyCommand gives on a copy
 * of the session, among budget-negative and insufficient-budget (squad-full no longer refuses it), and with none when the
 * copy takes it.
 */
function checkAccepts(s: Session): number {
  const user = s.world.userClubId!
  const view = runQuery(s, { type: 'negotiations' })
  if (view.kind !== 'negotiations') throw new Error('negotiations')
  let mineToAnswer = 0
  for (const n of view.items) {
    if (!n.facts || n.turn !== n.side) continue
    mineToAnswer++
    const r = applyCommand(copy(s), { type: 'accept', negotiationId: n.negotiationId } as Command)
    const code = r.ok ? null : r.rejection.code
    const expected = code === 'budget-negative' || code === 'insufficient-budget' ? code : null
    assert.equal(n.facts.acceptRefused, expected, `talks ${n.negotiationId}: the Accept the command check ${code ?? 'takes'}`)
    assert.equal(n.facts.budgetK, s.world.clubs[user].finance.budgetK, 'the budget now is the club\'s')
    assert.equal(n.facts.committedK, committedK(s.world, user))
  }
  return mineToAnswer
}

/** Each reply waiting for the user: a fee counter walked away from, the terms offered at his ask (his demand at first). */
function answerReplies(s: Session): void {
  for (const d of pendingDecisions(s)) {
    if (d.kind !== 'negotiation-reply') continue
    const n = s.world.market!.negotiations.find((x) => x.id === d.negotiationId)!
    if (n.buyerId === s.world.userClubId && n.stage === 'terms' && n.kind !== 'renewal') {
      const t = n.terms!, wageK = Math.max(t.demandWageK, t.askWageK ?? 0)
      if (applyCommand(s, { type: 'counter', negotiationId: n.id, wageK, years: t.demandYears } as Command).ok) continue
    }
    ok(s, { type: 'walk-away', negotiationId: n.id })
  }
}

export function vis036(): void {
  const s = career()
  ok(s, { type: 'auto-complete-draft' })
  const user = s.world.userClubId as ClubId
  // the draws of a third of the user's talks pinned: the clone's taste far below a move, so he refuses once the fee is agreed
  // (WM-97), and the seller's answer to a quarter of his bids a counter (WM-93); the rest draw as in a career
  s.harness = {
    taste: (n) => (n.buyerId === user && n.cloneId % 3 === 0 ? -4 : undefined),
    answerU: (n) => (n.buyerId === user && n.cloneId % 4 === 1 ? 0.999 : undefined),
  }
  const tried = new Set<number>()
  let told = 0, ends = 0, agreed = 0, done = 0, accepts = 0
  const reasons = new Set<string>(), endKinds = new Map<string, number>()
  // the summer window, then matchday 1, where a purchase talks too and is answered as the matchday is played
  while (s.world.phase.kind === 'summer-window' || (s.world.phase.kind === 'matchday' && s.world.phase.next <= 2)) {
    const p = s.world.phase
    accepts += checkAccepts(s)
    answerReplies(s)
    // up to the user's six open talks, bids for AI clubs' clones at 40%, 100% and 140% of the market value within the budget
    const deadline = p.kind === 'summer-window' && p.day === 21
    if (!deadline) {
      const spend = s.world.clubs[user].finance.budgetK - committedK(s.world, user)
      const open = () => [...mine(s).values()].filter((x) => x.status === 'open').length
      const pool = Object.values(s.world.clones)
        .filter((c) => c.clubId !== null && c.clubId !== user && !tried.has(c.id) && ageOf(c, s.world.season) >= WM39.eligibleAge && c.joinedSeason !== s.world.season)
        .sort((a, b) => b.marketValueK - a.marketValueK || a.id - b.id)
      for (const c of pool) {
        if (open() >= 4) break
        const feeK = Math.round(c.marketValueK * [0.4, 1, 1.4][c.id % 3])
        if (feeK < 1 || feeK > spend) continue
        tried.add(c.id)
        applyCommand(s, { type: 'open-negotiation', cloneId: c.id, feeK } as Command)
      }
      // and on a window day a free agent at his demand
      if (p.kind === 'summer-window' && p.day % 4 === 1) {
        const fa = Object.values(s.world.clones).find((c) => c.clubId === null && !tried.has(c.id) && ageOf(c, s.world.season) >= WM39.eligibleAge)
        const card = fa ? runQuery(s, { type: 'clone', cloneId: fa.id }) : null
        if (fa && card?.kind === 'clone-card' && card.signing) {
          tried.add(fa.id)
          applyCommand(s, { type: 'open-negotiation', cloneId: fa.id, wageK: card.signing.demandWageK, years: card.signing.demandYears } as Command)
        }
      }
    }
    // the page before the advance prints only what earlier advances answered on it
    const before = new Map([...mine(s)].map(([id, x]) => [id, { status: x.status, stage: x.stage, waiting: x.waiting }]))
    const prior = paper(s).answers.length
    if (p.kind === 'summer-window') ok(s, { type: 'advance-window-day' })
    else { answerReplies(s); ok(s, { type: 'play-matchday' }) }
    const v = paper(s), expected = answersBetween(before, mine(s))
    const where = `${s.world.phase.kind} ${'day' in s.world.phase ? s.world.phase.day : (s.world.phase as { next: number }).next}`
    assert.deepEqual(printed(v), expected, `${where}: the page prints the answers of the advance into it`)
    assert.ok(prior >= 0)
    told += expected.length
    for (const a of v.answers) {
      const n = s.world.market!.negotiations.find((x) => x.id === a.negotiationId)!
      assert.equal(a.cloneId, n.cloneId)
      assert.equal(a.sellerId, n.sellerId)
      assert.equal(a.kind, n.kind)
      assert.ok(a.name && a.name.dnaCode, 'each answer names its clone')
      if (a.answer === 'ended') { ends++; endKinds.set(a.end ?? '', (endKinds.get(a.end ?? '') ?? 0) + 1); if (a.refusal) reasons.add(a.refusal) }
      if (a.answer === 'fee-agreed') { agreed++; assert.equal(a.feeK, n.fee!.agreedK) }
      if (a.answer === 'completed') {
        done++
        // the deal is told once: not again in the page's deals
        assert.equal(v.deals.some((d) => d.cloneId === a.cloneId && d.toClubId === user), false, `${where}: deal ${a.cloneId} printed twice`)
      }
    }
    // a counter that waits for the user is a decision and no answer
    for (const d of pendingDecisions(s)) {
      if (d.kind === 'negotiation-reply') {
        const n = s.world.market!.negotiations.find((x) => x.id === d.negotiationId)!
        if (n.stage === 'fee' && n.buyerId === user) assert.equal(v.answers.some((a) => a.negotiationId === n.id), false, `${where}: the counter ${n.id} printed`)
      }
    }
  }
  assert.ok(told > 0 && ends > 0 && agreed > 0, `the walk printed answers (${told}), ends (${ends}) and fees agreed (${agreed})`)
  assert.ok(done > 0, `the walk printed a deal done (${told} answers: ${ends} ends, ${agreed} fees agreed)`)
  assert.ok(accepts > 0, 'the walk checked Accepts')
  assert.ok(reasons.size > 0, `a refusal named its reason (ends: ${JSON.stringify([...endKinds])})`)

  // the harness's AI user records no answer
  const h = career(true)
  ok(h, { type: 'auto-complete-draft' })
  for (let i = 0; i < 4; i++) {
    for (const d of pendingDecisions(h)) if (d.kind === 'negotiation-reply') ok(h, { type: 'walk-away', negotiationId: d.negotiationId })
    ok(h, { type: 'advance-window-day' })
  }
  assert.equal(h.world.answers, undefined, 'no answer recorded under the harness')
}

/**
 * a purchase counter above the budget less the fees committed is marked insufficient-budget and the accept is refused; with
 * the budget raised to cover it the mark is gone and the accept is taken (the engine's check, read on a copy).
 */
export function acceptOnceCovered(): void {
  const s = career()
  ok(s, { type: 'auto-complete-draft' })
  const user = s.world.userClubId as ClubId
  const pool = Object.values(s.world.clones)
    .filter((c) => c.clubId !== null && c.clubId !== user && ageOf(c, s.world.season) >= WM39.eligibleAge)
    .sort((a, b) => b.marketValueK - a.marketValueK || a.id - b.id)
  let counter: Negotiation | undefined
  for (const c of pool) {
    if (counter) break
    const t = copy(s)
    const spend = t.world.clubs[user].finance.budgetK
    if (c.marketValueK * 0.5 > spend) continue
    if (!applyCommand(t, { type: 'open-negotiation', cloneId: c.id, feeK: Math.round(c.marketValueK * 0.5) } as Command).ok) continue
    ok(t, { type: 'advance-window-day' })
    const n = t.world.market!.negotiations.find((x) => x.buyerId === user && x.cloneId === c.id)!
    if (n.status === 'open' && n.stage === 'fee' && n.turn === 'buyer') {
      counter = n
      t.world.clubs[user].finance.budgetK = n.fee!.counterK! - 1 + committedK(t.world, user)
      const facts = () => {
        const v = runQuery(t, { type: 'negotiations' })
        if (v.kind !== 'negotiations') throw new Error('negotiations')
        return v.items.find((x) => x.negotiationId === n.id)!.facts!
      }
      assert.equal(facts().acceptRefused, 'insufficient-budget')
      const r = applyCommand(copy(t), { type: 'accept', negotiationId: n.id } as Command)
      assert.equal(r.ok ? null : r.rejection.code, 'insufficient-budget')
      t.world.clubs[user].finance.budgetK = n.fee!.counterK! + committedK(t.world, user)
      assert.equal(facts().acceptRefused, null)
      ok(t, { type: 'accept', negotiationId: n.id })
    }
  }
  assert.ok(counter, 'a seller countered a half-value bid')
}
