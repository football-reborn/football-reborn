// Rows of WM-91, WM-109, WM-118: the deadline day runs up to WM-109's `deadlineWaves` waves of openings and fast rounds,
// so a club whose talks ended that day opens again in the next wave, and the deadline day holds more of a window's deals.
// Run by deadline-waves.test.ts and by specs/adapters/market.ts.
import assert from 'node:assert/strict'

import {
  WM39, WM91, WM109, ageOf, applyCommand, buildPackIndex, createCareer, pendingDecisions, setClub,
  type Clone, type ClubId, type Command, type Negotiation, type Session, type World,
} from '../src/index.ts'
import { playCareer } from '../harness/long.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
/** The pinned taste of a clone who refuses any buyer (WM-97). */
const REFUSES = -10

function ok(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type}: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
}
const eligible = (w: World, c: Clone) => ageOf(c, w.season) >= WM39.eligibleAge
const squad = (w: World, k: ClubId) => Object.values(w.clones).filter((c) => c.clubId === k && eligible(w, c)).sort((a, b) => a.id - b.id)
const aiClubs = (w: World) => (Object.keys(w.clubs).map(Number) as ClubId[]).filter((k) => k !== w.userClubId).sort((a, b) => a - b)
/** One window day: the negotiations waiting for the user answered by walking away first (GQ-9). */
function advance(s: Session): void {
  for (;;) {
    const r = applyCommand(s, { type: 'advance-window-day' })
    if (r.ok) return
    assert.equal(r.rejection.code, 'pending-decisions', JSON.stringify(r.rejection))
    for (const d of pendingDecisions(s)) if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
  }
}
/** Runs `f` with WM-109's deadline waves set to `waves`, then puts the rule back. */
function withWaves<T>(waves: number, f: () => T): T {
  const rule = WM109 as { deadlineWaves: number }, kept = rule.deadlineWaves
  rule.deadlineWaves = waves
  try { return f() } finally { rule.deadlineWaves = kept }
}

/**
 * The career on `seed` at summer-window day 20 after Auto-complete draft, every AI club rich, one AI club `k` cut by hand to 1
 * goalkeeper, 5 defenders, 6 midfielders and 4 forwards (below two role minimums and 22, WM-41), the seller's answer to each of
 * its bids pinned to a yes and every clone it talks to pinned to refuse it, so each of its talks ends that day.
 */
function shortClub(seed: string): { s: Session; k: ClubId } {
  const s = createCareer(pack, { seed, userClubId: pack.league.clubIds[0], ...testUser(pack) })
  assert.ok(!('error' in s))
  ok(s, { type: 'auto-complete-draft' })
  const w = s.world, ks = aiClubs(w), k = ks[1], keep = { P: 1, D: 5, M: 6, F: 4 } as const
  for (const j of ks) Object.assign(w.clubs[j].finance, { budgetK: 5_000_000, expectedRevenueK: 5_000_000 })
  for (const r of ['P', 'D', 'M', 'F'] as const) {
    for (const c of squad(w, k).filter((x) => x.role === r).slice(keep[r])) { setClub(w, c, null); c.contract = null; c.freeSeasons = 0 }
  }
  w.phase = { kind: 'summer-window', day: WM91.summer - 1 }
  s.harness = { answerU: (n) => (n.buyerId === k ? 0 : undefined), taste: (n) => (n.buyerId === k ? REFUSES : undefined) }
  return { s, k }
}
const openedToday = (w: World, k: ClubId): Negotiation[] => (w.market?.negotiations ?? []).filter((n) => n.buyerId === k && n.openedDay === WM91.summer)

/**
 * MKT-033 (WM-91, WM-109): on the deadline day a club whose talks ended in a wave opens again in the next, at most WM-109's
 * 2 a wave over its 3 waves; with one wave, it opens at most 2 that day. Every talk it opened ends that day
 * (closed or completed), each side answering at most 3 times, and no open negotiation waits for an AI party with answers left
 * (one agreed at the seller's minimum waits for his replacement, WM-99).
 */
export function mkt033(): void {
  assert.equal(WM109.deadlineWaves, 3)
  const one = withWaves(1, () => { const { s, k } = shortClub('mkt-033'); advance(s); return openedToday(s.world, k).length })
  assert.ok(one >= 1 && one <= WM109.deadlineOpenings, `with one wave the short club opens 1–${WM109.deadlineOpenings} on the deadline day, not ${one}`)
  const { s, k } = shortClub('mkt-033'), w = s.world, user = w.userClubId!
  advance(s)
  assert.deepEqual(w.phase, { kind: 'summer-window', day: WM91.summer })
  const today = openedToday(w, k)
  assert.ok(today.length > WM109.deadlineOpenings, `the short club opens again in a later wave (${today.length} talks, ${one} with one wave)`)
  assert.ok(today.length <= WM109.deadlineOpenings * WM109.deadlineWaves, `at most ${WM109.deadlineOpenings} a wave over ${WM109.deadlineWaves} waves`)
  for (const n of today) {
    assert.notEqual(n.status, 'open', `talks ${n.id} of the short club end on the deadline day`)
    for (const side of ['buyer', 'other'] as const) assert.ok((n.deadlineAnswers?.[side] ?? 0) <= WM91.deadlineAnswers, `talks ${n.id}: 3 answers a side`)
  }
  for (const j of aiClubs(w)) {
    assert.ok(openedToday(w, j).length <= WM109.deadlineOpenings * WM109.deadlineWaves, `club ${j} opened more than ${WM109.deadlineOpenings * WM109.deadlineWaves}`)
  }
  for (const n of w.market!.negotiations) {
    // a purchase agreed at the seller's minimum waits for the seller's replacement, not for an answer (WM-99)
    if (n.status !== 'open' || n.waiting) continue
    const party = n.turn === 'buyer' ? n.buyerId : n.turn === 'seller' ? n.sellerId : null
    if (party === user) continue
    assert.equal(n.deadlineAnswers?.[n.turn === 'buyer' ? 'buyer' : 'other'], WM91.deadlineAnswers, `negotiation ${n.id} waits for an AI party with answers left`)
  }
}

/** The deadline day's deals and the window deals of seasons 2…years of the harness career on `seed` (WM-118's count). */
function deadlineDeals(seed: string, years: number): { deadline: number; deals: number; loans: number } {
  let last: Session | null = null
  playCareer(pack, seed, years, 1, (x) => { last = x })
  const news = (last as Session | null)?.world.news ?? []
  const moved = new Set(news.filter((x) => x.kind === 'pre-agreement').map((x) => `${x.cloneId}:${x.toClubId}`))
  let deadline = 0, deals = 0, loans = 0
  for (let y = 2; y <= years; y++) for (const window of ['summer', 'winter'] as const) {
    loans += news.filter((x) => x.season === y && x.window === window && x.kind === 'loan').length   // WM-275
    const end = window === 'summer' ? WM91.summer : WM91.winter
    const items = news.filter((x) => x.season === y && x.window === window && (x.kind === 'purchase' || x.kind === 'free-agent')
      && !(x.day === 1 && x.kind === 'purchase' && moved.has(`${x.cloneId}:${x.toClubId}`)))   // a pre-agreed move is no window deal
    deals += items.length
    deadline += items.filter((x) => x.day === end).length
  }
  return { deadline, deals, loans }
}

/**
 * MKT-034 (WM-118): on the harness career (WM-114) of the series' first twelve seeds, mkt-034 and mkt-034-b to mkt-034-l, over 3 seasons, the deadline
 * day's share of the window deals of seasons 2 and 3 together, pre-agreed moves left out, is at least 3 points higher with the
 * deadline day's 3 waves than with one, and the window deals and loans together are no fewer (a club may borrow in a wave
 * where it would have bought, WM-275).
 */
export function mkt034(): void {
  // the series' first twelve careers, fixed, because six are too few: over 24 (mkt-034…mkt-034-x) three waves raise the deadline
  // share 15.2% → 19.4% and the deals 4074 → 4316, while a group of six moves by 1.9 to more than 3 points with its seeds
  const seeds = ['mkt-034', ...'bcdefghijkl'].map((x) => (x.length === 1 ? `mkt-034-${x}` : x))
  const sum = (rs: { deadline: number; deals: number; loans: number }[]) =>
    rs.reduce((t, r) => ({ deadline: t.deadline + r.deadline, deals: t.deals + r.deals, loans: t.loans + r.loans }), { deadline: 0, deals: 0, loans: 0 })
  const one = withWaves(1, () => sum(seeds.map((x) => deadlineDeals(x, 3))))
  const three = sum(seeds.map((x) => deadlineDeals(x, 3)))
  const share = (r: { deadline: number; deals: number }) => r.deadline / r.deals
  assert.ok(one.deals > 0 && three.deals > 0)
  assert.ok(share(three) >= share(one) + 0.03,
    `the deadline day's share ${(100 * share(three)).toFixed(1)}% (${three.deadline}/${three.deals}) against ${(100 * share(one)).toFixed(1)}% (${one.deadline}/${one.deals}) with one wave`)
  assert.ok(three.deals + three.loans >= one.deals + one.loans,
    `window deals and loans ${three.deals} + ${three.loans} against ${one.deals} + ${one.loans} with one wave`)
}
