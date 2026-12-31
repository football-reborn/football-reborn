// Rows of WM-109, WM-118: a club whose talks for an upgrade, opened on its matchday turn, ended with no deal may take its turn again
// (`matchdayAgain`); a club joins another club's talks for a listed clone only `joinLead` ahead of its best target in no talks.
// Run by market-turns.test.ts and by specs/adapters/market.ts.
import assert from 'node:assert/strict'

import {
  WM34, WM91, WM108, WM109, aiOpen, aiPlan, applyCommand, buildPackIndex, createCareer, marketDay, newScan, pendingDecisions, stream,
  type Clone, type ClubId, type CloneId, type Command, type MarketDay, type Negotiation, type Scan, type Session, type World,
} from '../src/index.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
/** The pinned taste of a clone who refuses whatever the move's level: the level term (WM-97) can pass 10 points. */
const REFUSES_ANY = -100
const RICH = 5_000_000
const USER = pack.league.clubIds[0]

function ok(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type}: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
}
const aiClubs = (w: World) => (Object.keys(w.clubs).map(Number) as ClubId[]).filter((k) => k !== w.userClubId).sort((a, b) => a - b)
const rich = (w: World) => { for (const k of aiClubs(w)) Object.assign(w.clubs[k].finance, { budgetK: RICH, expectedRevenueK: RICH }) }
/** Answers every decision: walks away from a reply, the auto lineup, the emergency signing, and (WM-282) the first job offer when the user's board has sacked him. */
function settle(s: Session): void {
  for (;;) {
    const d = pendingDecisions(s)[0]
    if (!d) return
    if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
    else if (d.kind === 'lineup-invalid') ok(s, { type: 'auto-pick-lineup', rotation: false })
    else if (d.kind === 'squad-short') ok(s, { type: 'auto-sign-emergency' })
    else if (d.kind === 'job-offer') ok(s, { type: 'accept-offer', offerId: d.offerId })
    else assert.fail(`unexpected decision ${d.kind}`)
  }
}
type Rules = { matchdayAgain: number; joinLead: number }
/** Runs `f` with WM-109's rules set as `rules`, then puts them back. */
function withRules<T>(rules: Partial<Rules>, f: () => T): T {
  const rule = WM109 as unknown as Rules
  const kept = { matchdayAgain: rule.matchdayAgain, joinLead: rule.joinLead }
  Object.assign(rule, rules)
  try { return f() } finally { Object.assign(rule, kept) }
}
/** Matchday turn of club `k` (WM-109). */
const turnOf = (k: ClubId, m: number) => (m + k) % WM109.matchdayEvery === 0

/**
 * The career on `seed` at matchday `n` of season 1 with an AI club `k` whose turn it is, every AI club rich and every clone `k` talks to pinned to refuse it after the seller's yes; matchdays
 * n…n + 9 played, every reply walked away from. The purchase talks `k` opened on those matchdays.
 */
function matchdayTurn(seed: string, again: number): { k: ClubId; n: number; talks: Negotiation[]; world: World } {
  return withRules({ matchdayAgain: again }, () => {
    const s = createCareer(pack, { seed, userClubId: pack.league.clubIds[0], ...testUser(pack) })
    assert.ok(!('error' in s))
    ok(s, { type: 'auto-complete-draft' })
    const w = s.world
    // the AI club whose first turn is on matchday 2 to 8, so 10 matchdays after it end before the winter window (WM-91, after 19)
    const first = (k: ClubId) => { for (let m = 1; ; m++) if (turnOf(k, m)) return m }
    const k = aiClubs(w).find((x) => first(x) >= 2 && first(x) <= 8)
    assert.ok(k !== undefined, 'an AI club with its turn on matchday 2–8')
    const n = first(k)
    while (!(w.phase.kind === 'matchday' && w.phase.next === n)) {
      settle(s)
      ok(s, { type: w.phase.kind === 'matchday' ? 'play-matchday' : 'advance-window-day' })
    }
    rich(w)
    s.harness = { answerU: (x) => (x.buyerId === k ? 0 : undefined), taste: (x) => (x.buyerId === k ? REFUSES_ANY : undefined) }
    const talks = new Map<number, Negotiation>()
    for (let m = n; m < n + 10; m++) {
      settle(s)
      ok(s, { type: 'play-matchday' })
      for (const x of w.market?.negotiations ?? []) if (x.buyerId === k && x.kind === 'purchase' && x.openedOnMatchday === true) talks.set(x.id, x)
    }
    return { k, n, talks: [...talks.values()].sort((a, b) => a.id - b.id), world: w }
  })
}

/**
 * MKT-036 (WM-109): an AI club whose talks for an upgrade, opened on its matchday turn, ended with no deal takes its
 * turn again on the matchdays after and opens one more, once a turn, its draw pinned below `matchdayAgain` (set to 1); with
 * the matchday rule (`matchdayAgain` 0) it opens none before its next turn.
 */
// Its club k sells a clone whose sale waits for a replacement,
// and the club's replacement purchases join its openings
const SEED_036 = 'mkt-036-1'
export function mkt036(): void {
  assert.ok(WM109.matchdayAgain > 0 && WM109.matchdayAgain < 1)
  const before = matchdayTurn(SEED_036, 0)
  assert.equal(before.talks.length, 1, `club ${before.k} opens on its turn on matchday ${before.n} alone, not ${before.talks.length} times`)
  const { k, n, talks } = matchdayTurn(SEED_036, 1)
  assert.equal(talks.length, 2, `club ${k} opens on its turn on matchday ${n} and once more, not ${talks.length} times`)
  const [lost, again] = talks
  assert.equal(lost.openedDay, n)
  assert.equal(lost.hidden.need?.kind, 'upgrade')
  assert.equal(lost.status, 'closed')
  assert.ok(again.openedDay > n && !turnOf(k, again.openedDay), `the second talks open on a later matchday off its turn (${again.openedDay})`)
}

/** Club `k`'s first upgrade opening tried by aiOpen (its other needs refused): the target, the starter and the gain. */
function upgradeTry(s: Session, k: ClubId, day: MarketDay, scan: Scan, skip?: CloneId): { id: CloneId; starterId: CloneId; gain: number } | null {
  let out: { id: CloneId; starterId: CloneId; gain: number } | null = null
  aiOpen(s.world, s.derived, k, day, scan, (x, need, gain) => {
    if (need.kind !== 'upgrade') return false
    out = { id: x.id, starterId: need.starterId, gain }
    return true
  }, undefined, { skip: (x) => x.id === skip })
  return out
}

/**
 * MKT-037 (WM-109 need (3)): on season 1's summer-window day 1 of seeds mkt-037-0…, every AI club rich, each AI club's first upgrade target p (gain g) is set as listed by its club with another AI club's bid
 * open; the club's best target in no talks for the same starter has gain f (0 with none), and its lead is g − f. A club whose
 * lead is under `joinLead` (12) opens no talks for p, and one whose lead is 12 or more joins them; with a lead of `gainMin`
 * (8), which bench cover keeps, a club whose lead is 8 to 11 joins them.
 */
const LEAD = 12
export function mkt037(): void {
  assert.equal(WM109.joinLead, LEAD)
  const leads: { lead: number; joins: boolean; joinsAt8: boolean }[] = []
  for (let i = 0; leads.filter((x) => x.lead >= WM109.gainMin && x.lead < LEAD).length < 2 && i < 6; i++) {
    const s = createCareer(pack, { seed: `mkt-037-${i}`, userClubId: pack.league.clubIds[0], ...testUser(pack) })
    assert.ok(!('error' in s))
    ok(s, { type: 'auto-complete-draft' })
    settle(s)
    rich(s.world)
    for (const k of aiClubs(s.world)) {
      const base = marketDay(s.world, s.derived), p = upgradeTry(s, k, base, newScan(s.world))
      if (p === null) continue
      const x = s.world.clones[p.id]
      if (x.clubId === null) continue
      const alt = upgradeTry(s, k, base, newScan(s.world), p.id)
      const lead = p.gain - (alt !== null && alt.starterId === p.starterId ? alt.gain : 0)
      const rival = aiClubs(s.world).find((c) => c !== k && c !== x.clubId)!
      const listed: MarketDay = { ...base, listed: (c: Clone) => c.id === p.id || base.listed(c) }
      const joins = (at: number) => withRules({ joinLead: at }, () => {
        const scan = newScan(s.world)
        scan.bids.set(p.id, [{ kind: 'purchase', buyerId: rival, cloneId: p.id, status: 'open' } as Negotiation])
        return upgradeTry(s, k, listed, scan)?.id === p.id
      })
      leads.push({ lead, joins: joins(LEAD), joinsAt8: joins(WM109.gainMin) })
    }
  }
  const between = leads.filter((x) => x.lead >= WM109.gainMin && x.lead < LEAD), over = leads.filter((x) => x.lead >= LEAD)
  assert.ok(between.length >= 2 && over.length >= 1, `clubs with a lead of 8–11: ${between.length}, of 12 or more: ${over.length}`)
  for (const x of between) {
    assert.equal(x.joins, false, `a lead of ${x.lead} under 12 joins no other club's talks`)
    assert.equal(x.joinsAt8, true, `with a lead of 8 a lead of ${x.lead} joins them`)
  }
  for (const x of over) assert.equal(x.joins, true, `a lead of ${x.lead} joins the other club's talks`)
}

/**
 * MKT-038 (WM-118's purchases, WM-109): the turn again is drawn. In MKT-036's career on seeds mkt-038-0…, `matchdayAgain`
 * at its value (0.6), club k's upgrade talks opened on its turn on matchday n end with no deal (a seed where k opens none is left out); k opens once more before its next
 * turn exactly when stream(seed, 'matchday-again', the talks' id) draws below 0.6, and the seeds give both cases.
 */
export function mkt038(): void {
  assert.equal(WM109.matchdayAgain, 0.6)
  const seen = { again: 0, not: 0 }
  // from mkt-038-1; on mkt-038-0 club k's target scores the move 4.3 with the refusing taste and agrees terms
  for (let i = 1; i < 24 && (seen.again < 2 || seen.not < 2); i++) {
    const { k, n, talks, world } = matchdayTurn(`mkt-038-${i}`, WM109.matchdayAgain)
    // a club whose loanees fill its weak places may open no upgrade on its turn; that seed shows neither case
    if (talks.length === 0) continue
    const [lost] = talks
    assert.ok(lost && lost.openedDay === n && lost.hidden.need?.kind === 'upgrade' && lost.status === 'closed', `club ${k}'s upgrade talks on its turn end with no deal`)
    const draw = stream(world.seed, 'matchday-again', lost.id).next()
    const again = draw < WM109.matchdayAgain
    assert.equal(talks.length, again ? 2 : 1, `club ${k}, draw ${draw.toFixed(3)}: ${talks.length} talks`)
    seen[again ? 'again' : 'not']++
  }
  assert.ok(seen.again >= 2 && seen.not >= 2, `turns again ${seen.again}, none ${seen.not}`)
}

/** Runs `f` with WM-108's `nextBill` set to `on`, then puts it back. */
function withNextBill<T>(on: boolean, f: () => T): T {
  const rule = WM108 as unknown as { nextBill: boolean }
  const kept = rule.nextBill
  rule.nextBill = on
  try { return f() } finally { rule.nextBill = kept }
}
const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 1e-6, `${what}: ${a} against ${b}`)

/**
 * MKT-039 (WM-108, WM-245): on season 1 of seed mkt-039, every AI club rich, the AI club k with the most contracts ending
 * with the season has one of them renewed at twice its wage and a clone staying past the season pending out in the summer. On a
 * matchday after the winter window (20 and 25) k's wage room for a purchase is this season's plus 38 × the wages that leave its
 * bill as the next season begins: the contracts ending unrenewed, the pending sale, less the renewal's raise; on matchday 15, for a
 * renewal, and with `nextBill` off it is this season's. With the ending contract's wage raised until this season's room is −38,
 * k opens a purchase on matchday 25 and none on matchday 15 or with `nextBill` off.
 */
export function mkt039(): void {
  assert.equal(WM108.nextBill, true)
  const s = createCareer(pack, { seed: 'mkt-039', userClubId: pack.league.clubIds[0], ...testUser(pack) })
  assert.ok(!('error' in s))
  ok(s, { type: 'auto-complete-draft' })
  settle(s)
  const w = s.world
  rich(w)
  const ending = (k: ClubId) => Object.values(w.clones).filter((c) => c.clubId === k && c.contract && !c.contract.academy && c.contract.untilSeason === w.season && c.contract.renewalWageK === undefined)
  const k = [...aiClubs(w)].sort((a, b) => ending(b).length - ending(a).length || a - b)[0]
  assert.ok(ending(k).length >= 2, `club ${k} has ${ending(k).length} contracts ending with season 1`)
  const renewed = ending(k)[0], end = ending(k)[1]
  renewed.contract = { ...renewed.contract!, untilSeason: w.season + 2, renewalWageK: 2 * renewed.contract!.wageK }
  const out = Object.values(w.clones).find((c) => c.clubId === k && c.contract && !c.contract.academy && c.contract.untilSeason > w.season && c.contract.renewalWageK === undefined)!
  const buyer = aiClubs(w).find((x) => x !== k)!
  w.pendingTransfers = [...(w.pendingTransfers ?? []), {
    cloneId: out.id, buyerId: buyer, sellerId: k, feeK: 1, wageK: out.contract!.wageK, years: 2, agreedSeason: w.season, agreedMatchday: 25, bidders: 1,
    window: 'summer', season: w.season + 1,
  }]
  const room = (next: number, on: boolean, renewal = false) => {
    w.phase = { kind: 'matchday', next }
    return withNextBill(on, () => aiPlan(w, k, marketDay(w, s.derived), renewal).wageRoomK)
  }
  const leaves = () => ending(k).reduce((t, c) => t + c.contract!.wageK, 0) + out.contract!.wageK - (renewed.contract!.renewalWageK! - renewed.contract!.wageK)
  for (const m of [20, 25]) near(room(m, true), room(m, false) + WM34.matchdays * leaves(), `matchday ${m}, next season's bill`)
  near(room(15, true), room(15, false), 'matchday 15, this season\'s bill')
  near(room(25, true, true), room(25, false), 'a renewal, this season\'s bill')
  // the ending contract's wage raised until this season's room is −38 (−1k a matchday)
  end.contract = { ...end.contract!, wageK: end.contract!.wageK + (room(25, false) + WM34.matchdays) / WM34.matchdays }
  near(room(25, false), -WM34.matchdays, 'this season\'s room')
  assert.ok(room(25, true) > 0, `next season's room ${room(25, true)}`)
  const opens = (next: number, on: boolean) => {
    w.phase = { kind: 'matchday', next }
    let opened = false
    withNextBill(on, () => aiOpen(w, s.derived, k, marketDay(w, s.derived), newScan(w), () => (opened = true), undefined, { matchday: true }))
    return opened
  }
  assert.equal(opens(25, true), true, `club ${k} opens a purchase on matchday 25 with next season's bill`)
  assert.equal(opens(15, true), false, `club ${k} opens none on matchday 15`)
  assert.equal(opens(25, false), false, `club ${k} opens none on matchday 25 with this season's bill`)
}
