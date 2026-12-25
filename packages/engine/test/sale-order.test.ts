// WM-241: a club below −Cr 10.0M for 4 consecutive league matchdays receives the Accord's sale order; if it is still
// below the line WM241.window matchdays later, the Accord sells a clone to the best offer in the market. The user chooses
// whom, as a decision answered before the game moves on; an AI club sells its most valuable clone.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  WM39, WM41, WM108, WM241, ageOf, applyCommand, bestOffer, buildPackIndex, committedK, createCareer, fundamentalValue, lendClone, loansOut, pendingArrivals, pendingDecisions, reserveK, setClub, worldHash,
  type CloneId, type ClubId, type Command, type EngineEvent, type Session,
} from '../src/index.ts'
import { harnessAnswer } from '../src/harness-policy.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const DEEP = -40_000   // Cr −40.0M: below the line through any 8 matchdays of revenue

function summer(seed: string): Session {
  const s = createCareer(pack, { seed, userClubId: pack.league.clubIds[0], ...testUser(pack) })
  assert.ok(!('error' in s))
  must(s, { type: 'auto-complete-draft' })
  return s
}
function must(s: Session, cmd: Command): EngineEvent[] {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type}: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  return r.events
}
function refused(s: Session, cmd: Command, code: string) {
  const hash = worldHash(s.world)
  const r = applyCommand(s, cmd)
  assert.ok(!r.ok, `${cmd.type} accepted`)
  assert.equal(r.rejection.code, code)
  assert.equal(worldHash(s.world), hash)
}
/** Answers what blocks but the sale order: walk away, the auto lineup, the emergency signing. */
function answerOthers(s: Session) {
  for (let d = pendingDecisions(s).find((x) => x.kind !== 'sale-order'); d; d = pendingDecisions(s).find((x) => x.kind !== 'sale-order')) {
    if (d.kind === 'negotiation-reply') must(s, { type: 'walk-away', negotiationId: d.negotiationId })
    else if (d.kind === 'lineup-invalid') must(s, { type: 'auto-pick-lineup', rotation: false })
    else if (d.kind === 'squad-short') must(s, { type: 'auto-sign-emergency' })
    else assert.fail(`unexpected ${d.kind}`)
  }
}
function toMatchday(s: Session, next: number) {
  while (!(s.world.phase.kind === 'matchday' && s.world.phase.next === next)) {
    answerOthers(s)
    must(s, { type: s.world.phase.kind === 'matchday' ? 'play-matchday' : 'advance-window-day' })
  }
}
const play = (s: Session): EngineEvent[] => { answerOthers(s); return must(s, { type: 'play-matchday' }) }
const orders = (events: EngineEvent[]) => events.filter((e): e is Extract<EngineEvent, { type: 'sale-order' }> => e.type === 'sale-order')
const aiClub = (): ClubId => pack.league.clubIds[5] as ClubId
const mostValuable = (s: Session, k: ClubId) => Object.values(s.world.clones)
  .filter((c) => c.clubId === k && c.contract && !c.contract.academy && s.world.season - c.birthSeason >= 16)
  .sort((a, b) => b.marketValueK - a.marketValueK || a.id - b.id)

test('WM-241: an AI club below the line for 4 matchdays receives an order and, still below after the window, the Accord sells its most valuable clone to the best offer', () => {
  const s = summer('g99-ai')
  toMatchday(s, 1)
  const k = aiClub()
  s.world.clubs[k].finance.budgetK = DEEP
  for (let md = 1; md < WM241.matchdays; md++) {
    assert.deepEqual(orders(play(s)), [], `no order after ${md} matchdays below`)
    assert.equal(s.world.clubs[k].finance.debtMatchdays, md)
  }
  const issued = orders(play(s))
  assert.deepEqual(issued, [{ type: 'sale-order', clubId: k, stage: 'issued', matchdays: WM241.window, cloneId: null, buyerId: null, feeK: 0 }])
  assert.equal(s.world.clubs[k].finance.saleOrder?.left, WM241.window)
  for (let i = 1; i < WM241.window; i++) assert.deepEqual(orders(play(s)), [])
  const before = structuredClone(s.world), derived = s.derived   // the matchday's development rebuilds s.derived after the sale
  const events = play(s)
  const [sold] = orders(events)
  assert.equal(sold.stage, 'sold')
  assert.equal(sold.clubId, k)
  assert.equal(before.clones[sold.cloneId!].clubId, k)
  assert.equal(s.world.clones[sold.cloneId!].clubId, sold.buyerId)
  assert.notEqual(sold.buyerId, s.world.userClubId)
  // the world as the Accord read it after the matchday's money and before the matchday's development: the clone back at its club
  // on its contract there, with the matchday's starts and ratings that V* reads, and the fee back in the buyer's budget
  const pre = structuredClone(s.world)
  const back = before.clones[sold.cloneId!]
  pre.clones[sold.cloneId!] = { ...pre.clones[sold.cloneId!], clubId: back.clubId, contract: back.contract }
  pre.clubs[k].finance.budgetK -= sold.feeK
  pre.clubs[sold.buyerId!].finance.budgetK += sold.feeK
  assert.equal(sold.cloneId, mostValuable({ ...s, world: pre }, k)[0].id, 'the most valuable clone')
  const value = fundamentalValue(pre, derived, sold.cloneId!)
  // the committed fees as the matchday began, before the pre-agreements opened after the Accord's sale
  const fee = (j: ClubId) => Math.floor(Math.min(value, WM108.feeShare * Math.max(0, pre.clubs[j].finance.budgetK - committedK(before, j) - reserveK(pre, j))))
  assert.equal(sold.feeK, fee(sold.buyerId!), 'min(V*, the buyer\'s WM-108 fee limit)')
  // a club under its own order or with WM-41's 32 eligible clones, its pending arrivals and the clones it lent out counted, makes no offer
  const full = (j: ClubId) => Object.values(pre.clones).filter((c) => c.clubId === j && ageOf(c, pre.season) >= WM39.eligibleAge).length + pendingArrivals(before, j).length + loansOut(before, j).length >= WM41.max
  for (const j of Object.keys(pre.clubs).map(Number) as ClubId[]) {
    if (j === k || j === sold.buyerId || j === pre.userClubId || pre.clubs[j].finance.saleOrder || full(j)) continue
    assert.ok(fee(j) < sold.feeK || (fee(j) === sold.feeK && j > sold.buyerId!), `club ${j} offers more`)
  }
  assert.equal(s.world.clubs[k].finance.saleOrder, undefined)
  assert.equal(s.world.clubs[k].finance.debtMatchdays, undefined)
  const news = (s.world.news ?? []).filter((n) => n.kind === 'purchase' && n.cloneId === sold.cloneId)
  assert.deepEqual(news.map((n) => [n.window, n.fromClubId, n.toClubId, n.feeK]), [['season', k, sold.buyerId, sold.feeK]])
  assert.ok(Object.values(s.world.clones).filter((c) => c.clubId === k && s.world.season - c.birthSeason >= 16).length >= WM41.min)
})

test('WM-241, WM-41: a club whose squad and lent clones make 32 makes no offer', () => {
  const s = summer('g99-lent')
  const w = s.world, u = w.userClubId!, k = aiClub()
  const eligible = (club: ClubId) => Object.values(w.clones).filter((c) => c.clubId === club && ageOf(c, w.season) >= WM39.eligibleAge)
  const c = eligible(k).filter((x) => x.contract && !x.contract.academy && !x.loan).sort((a, b) => a.id - b.id)[0]
  assert.ok(c, 'a clone under contract of the seller')
  const j = pack.league.clubIds.find((x) => x !== u && x !== k)! as ClubId
  Object.assign(w.clubs[j].finance, { budgetK: 5_000_000, expectedRevenueK: 5_000_000 })
  assert.equal(bestOffer(s, c)?.buyerId, j)
  const join = () => {
    const x = Object.values(w.clones).find((y) => y.clubId === null && ageOf(y, w.season) >= WM39.eligibleAge)!
    assert.ok(x, 'a free agent')
    setClub(w, x, j)
    x.contract = { wageK: 10, untilSeason: w.season + 1, academy: false }
    x.freeSeasons = 0
  }
  while (eligible(j).length < 30) join()
  assert.equal(eligible(j).length, 30)
  assert.equal(bestOffer(s, c)?.buyerId, j)
  while (eligible(j).length < 32) join()
  const borrower = pack.league.clubIds.find((x) => x !== u && x !== j && x !== k)! as ClubId
  for (const x of eligible(j).sort((a, b) => a.id - b.id).slice(0, 2)) lendClone(w, x, borrower, 50)
  assert.equal(eligible(j).length, 30)
  assert.equal(loansOut(w, j).length, 2)
  assert.notEqual(bestOffer(s, c)?.buyerId, j)
})

test('WM-241: an order is lifted when the budget is back above the line; a budget at the line is not below it', () => {
  const s = summer('g99-lift')
  toMatchday(s, 1)
  const k = aiClub()
  s.world.clubs[k].finance.budgetK = DEEP
  for (let md = 0; md < WM241.matchdays; md++) play(s)
  assert.ok(s.world.clubs[k].finance.saleOrder)
  s.world.clubs[k].finance.budgetK = 0
  const [lifted] = orders(play(s))
  assert.equal(lifted.stage, 'lifted')
  assert.equal(s.world.clubs[k].finance.saleOrder, undefined)
  assert.equal(s.world.clubs[k].finance.debtMatchdays, undefined)
})

test('WM-241: the user chooses whom the Accord sells; the order blocks the matchday until he does', () => {
  const s = summer('g99-user')
  toMatchday(s, 1)
  const u = s.world.userClubId!
  s.world.clubs[u].finance.budgetK = DEEP
  for (let md = 0; md < WM241.matchdays; md++) play(s)
  const d = pendingDecisions(s).find((x) => x.kind === 'sale-order')
  assert.ok(d && d.kind === 'sale-order', 'the order is a decision')
  assert.equal(d.matchdaysLeft, WM241.window)
  assert.deepEqual(d.cloneIds, d.cloneIds.slice().sort((a, b) => s.world.clones[b].marketValueK - s.world.clones[a].marketValueK || a - b))
  assert.deepEqual(d.cloneIds.slice(0, 1), mostValuable(s, u).slice(0, 1).map((c) => c.id))
  refused(s, { type: 'play-matchday' }, 'pending-decisions')
  const other = Object.values(s.world.clones).find((c) => c.clubId !== u && c.clubId !== null)!
  refused(s, { type: 'choose-forced-sale', cloneId: other.id }, 'not-for-sale')
  refused(s, { type: 'choose-forced-sale', cloneId: 'x' } as unknown as Command, 'not-for-sale')
  const pick = d.cloneIds[d.cloneIds.length - 1]
  must(s, { type: 'choose-forced-sale', cloneId: pick })
  assert.equal(pendingDecisions(s).find((x) => x.kind === 'sale-order'), undefined)
  let sold: ReturnType<typeof orders>[number] | undefined
  for (let i = 0; i < WM241.window && !sold; i++) sold = orders(play(s)).find((e) => e.stage === 'sold')
  assert.equal(sold?.cloneId, pick)
  assert.notEqual(s.world.clones[pick].clubId, u)
  const issue = (s.world.press?.issues ?? []).flatMap((i) => i.sections.flatMap((x) => x.items)).filter((it) => it.kind === 'sale-order')
  assert.deepEqual(issue.map((it) => it.kind === 'sale-order' && it.stage), ['issued', 'sold'])
})

test('WM-241: choose-forced-sale without an order is rejected no-sale-order', () => {
  const s = summer('g99-none')
  const mine = Object.values(s.world.clones).find((c) => c.clubId === s.world.userClubId)!
  refused(s, { type: 'choose-forced-sale', cloneId: mine.id as CloneId }, 'no-sale-order')
})

test('WM-241, WM-114: the harness raises no sale-order decision; the user\'s club follows the AI rule', () => {
  const s = summer('g99-harness')
  s.harness = { userAi: true }
  toMatchday(s, 1)
  const u = s.world.userClubId!
  s.world.clubs[u].finance.budgetK = DEEP
  const top = mostValuable(s, u)[0].id
  const events: EngineEvent[] = []
  for (let md = 0; md < WM241.matchdays + WM241.window; md++) {
    assert.equal(pendingDecisions(s).find((x) => x.kind === 'sale-order'), undefined)
    while (pendingDecisions(s).length) must(s, harnessAnswer(s))
    events.push(...must(s, { type: 'play-matchday' }))
  }
  const sold = orders(events).find((e) => e.stage === 'sold')
  assert.ok(sold, 'the Accord sold')
  assert.equal(sold.clubId, u)
  assert.ok(sold.cloneId === top || s.world.clones[top].clubId === u, 'the most valuable clone it may sell')
})
