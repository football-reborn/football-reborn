// Rows of WM-93, WM-94, WM-97, WM-109, WM-110: the seller's answer to an offer is a draw against its
// hidden price, no offer is refused on its size, and an AI club bids on a join chance it estimates, so the clone may still refuse
// it. Run by chance-market.test.ts and by specs/adapters/negotiation.ts.
import assert from 'node:assert/strict'

import {
  WM34, WM39, WM91, WM93, WM97, WM99, ageOf, ambitionZ, answerDraw, applyCommand, askingPrice, buildDerived, buildPackIndex, cloneScore, createCareer, endChance, feeAnswer,
  joinChance, managersOf, marketDay, moveParts, pendingDecisions, phi, placeAt, wouldStart, yesChance,
  type Clone, type ClubId, type Command, type EngineEvent, type MarketDay, type Negotiation, type Session, type World,
} from '../src/index.ts'
import { idleOf } from '../src/ai/market-score.ts'
import { notKey } from './key-clones.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')

function summer(seed: string): Session {
  const s = createCareer(pack, { seed, userClubId: pack.league.clubIds[0], ...testUser(pack) })
  assert.ok(!('error' in s))
  ok(s, { type: 'auto-complete-draft' })
  assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
  return s
}
function ok(s: Session, cmd: Command): EngineEvent[] {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type}: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  return r.events
}
/** Walks away from every reply waiting for the user. */
function settle(s: Session): void {
  for (let i = 0; i < 50; i++) {
    const d = pendingDecisions(s)[0]
    if (d?.kind !== 'negotiation-reply') return
    ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
  }
}
const squad = (w: World, k: ClubId) => Object.values(w.clones).filter((c) => c.clubId === k && ageOf(c, w.season) >= WM39.eligibleAge).sort((a, b) => a.id - b.id)
const aiClubs = (w: World) => (Object.keys(w.clubs).map(Number) as ClubId[]).filter((k) => k !== w.userClubId).sort((a, b) => a - b)
const last = (w: World): Negotiation => w.market!.negotiations.at(-1)!
type Seen = 'agreed' | 'rejected' | 'counter'

/**
 * The user's purchase `n`, opened before `advance-window-day`, answered as WM-93 answers it for its own seeded draw: the fee agreed
 * at F on a yes, the talks closed `rejected`, or a counter at max(R, F + 10%) with the buyer to answer, capped at a listed clone's
 * asking price with R counted at most it. An AI seller agrees every bid its draw says yes to, so the user's bid gets its own
 * answer and never closes outbid before the deadline day (a rival's higher bid that the seller
 * agrees does not close the offer: seed g17n-10).
 */
function answered(n: Negotiation, want: ReturnType<typeof feeAnswer>, F: number): Seen {
  assert.notEqual(n.end, 'outbid', `negotiation ${n.id}: a bid closes outbid only on the deadline day or when a deal completes`)
  if ('agree' in want) {
    assert.equal(n.fee!.agreedK, F, `negotiation ${n.id}: the seller's yes agrees the offer`)
    return 'agreed'
  }
  if ('close' in want) {
    assert.deepEqual([n.status, n.end], ['closed', 'rejected'], `negotiation ${n.id}: the seller ends the talks`)
    return 'rejected'
  }
  assert.deepEqual([n.status, n.fee!.counterK, n.turn], ['open', want.counter, 'buyer'], `negotiation ${n.id}: the seller's counter`)
  return 'counter'
}

/**
 * NEG-035 (WM-93, WM-94): on each of 30 seeds, at summer-window day 1, the first AI club's budget set to −1000k, so it lists
 * every clone outside its lineup and sells at 0.75 of its price; the user, his budget raised, offers 35% of the market value for
 * its oldest listed clone outside the lineup (the most valuable among equals), whose price the age lowers too. The next window
 * day the seller answers with its own seeded draw, as WM-93 says, and the user's bid gets that answer whatever another club's
 * bid does; over the seeds it agrees on some and ends the talks on others (before it, a rival's higher yes closed the user's
 * bid outbid or left it waiting).
 */
export function neg035(): void {
  const seen: Record<Seen, number> = { agreed: 0, rejected: 0, counter: 0 }
  for (let i = 1; i <= 30; i++) {
    const s = summer(`g17n-${i}`), w = s.world, k = aiClubs(w)[0]
    w.clubs[k].finance.budgetK = -1000
    w.clubs[w.userClubId!].finance.budgetK = 5_000_000
    const day: MarketDay = marketDay(w, s.derived), xi = new Set(day.lineup(k)?.starters ?? [])
    const x = squad(w, k).filter((c) => !xi.has(c.id) && day.listed(c))
      .sort((a, b) => ageOf(b, w.season) - ageOf(a, w.season) || b.marketValueK - a.marketValueK || a.id - b.id)[0]
    assert.ok(x, `seed g17n-${i}: a listed clone of the club in debt`)
    const F = Math.floor(0.35 * x.marketValueK)
    ok(s, { type: 'open-negotiation', cloneId: x.id, feeK: F })
    const n = last(w)
    assert.deepEqual([n.cloneId, n.fee!.offerK, n.status], [x.id, F, 'open'], 'an offer at 35% of the market value opens')
    const memo = marketDay(w, s.derived, false, managersOf(w, s.pack), s.exPlayers)
    const want = feeAnswer(structuredClone(n), false, answerDraw(w, n), null, askingPrice(w, s.derived, x, memo))
    ok(s, { type: 'advance-window-day' })
    // WM-310 (2): the counter comes down with the price when the day's value step lowers it
    if ('counter' in want) want.counter = Math.min(want.counter, askingPrice(w, s.derived, x, marketDay(w, s.derived, false, managersOf(w, s.pack), s.exPlayers)) ?? want.counter)
    seen[answered(n, want, F)]++
  }
  assert.ok(seen.agreed >= 1, `the seller agrees 35% of the market value on some seeds: ${JSON.stringify(seen)}`)
  assert.ok(seen.rejected >= 1, `the seller ends the talks on others: ${JSON.stringify(seen)}`)
}

/**
 * NEG-036 (WM-93): 200 seeded draws of the seller's answer (rounds 1–200 of one negotiation) at each offer of 0.35, 0.5, 0.75,
 * 1, 1.3 and 1.6 times its price R. The share of yeses rises with F / R: above 0 and under 0.2 at 0.5, between 0.4 and 0.6 at R,
 * above 0.6 from 1.3; the share of ended talks falls from 0.35 to R and is at most 0.45 at every offer; every other answer is
 * a counter at max(R, F + 10%).
 */
export function neg036(): void {
  const s = summer('g17n-36'), w = s.world, k = aiClubs(w)[0]
  const x = squad(w, k).sort((a, b) => b.marketValueK - a.marketValueK || a.id - b.id)[0]
  ok(s, { type: 'open-negotiation', cloneId: x.id, feeK: WM99.fee.min })
  const base = last(w), R = 1000, DRAWS = 200
  const askingK = askingPrice(w, s.derived, x, marketDay(w, s.derived, false, managersOf(w, s.pack), s.exPlayers))
  const xs = [0.35, 0.5, 0.75, 1, 1.3, 1.6]
  const yes: number[] = [], end: number[] = []
  for (const r of xs) {
    let y = 0, e = 0
    for (let i = 1; i <= DRAWS; i++) {
      const n = structuredClone(base)
      n.hidden.reservationK = R
      Object.assign(n.fee!, { offerK: Math.round(r * R), round: i })
      const u = answerDraw(w, n)
      assert.ok(u >= 0 && u < 1)
      const a = feeAnswer(n, false, u, null, askingK)
      if ('agree' in a) y++
      else if ('close' in a) e++
      else assert.equal(a.counter, Math.ceil(Math.max(R, (n.fee!.offerK * (100 + WM93.counterPct)) / 100)))
    }
    yes.push(y / DRAWS)
    end.push(e / DRAWS)
  }
  for (let i = 1; i < xs.length; i++) assert.ok(yes[i] > yes[i - 1], `yeses rise from ${xs[i - 1]} to ${xs[i]}: ${yes.join(', ')}`)
  assert.ok(yes[0] > 0, `a yes at 0.35 R: ${yes[0]}`)
  assert.ok(yes[1] > 0 && yes[1] < 0.2, `small but above zero at 0.5 R: ${yes[1]}`)
  assert.ok(yes[3] >= 0.4 && yes[3] <= 0.6, `about one half at R: ${yes[3]}`)
  assert.ok(yes[4] > 0.6 && yes[5] > 0.6, `high from 1.3 R: ${yes[4]}, ${yes[5]}`)
  for (let i = 1; i <= 3; i++) assert.ok(end[i] < end[i - 1], `ended talks fall from ${xs[i - 1]} to ${xs[i]}: ${end.join(', ')}`)
  assert.ok(end.every((e) => e <= 0.45), `ended talks at most 0.45: ${end.join(', ')}`)
}

/** The summer window of seed g17n-play, every reply walked away from, with the state each day's openings read. */
interface Opening { n: Negotiation; pre: World; derived: ReturnType<typeof buildDerived>; memo: MarketDay; firstK: number }
let played: { s: Session; openings: Opening[] } | null = null
function playSummer(): { s: Session; openings: Opening[] } {
  if (played) return played
  const s = summer('g17n-play'), w = s.world, openings: Opening[] = []
  while (w.phase.kind === 'summer-window') {
    const d = w.phase.day
    settle(s)
    applyCommand(s, { type: 'play-friendly' })
    const pre = structuredClone(w), derived = buildDerived(pre), memo = marketDay(pre, derived, false, managersOf(pre, s.pack))
    const held = w.market, before = new Set((held?.negotiations ?? []).map((n) => n.id))
    ok(s, { type: 'advance-window-day' })
    const market = held ?? w.market
    for (const n of market?.negotiations ?? []) {
      if (before.has(n.id) || n.kind !== 'purchase' || n.openedDay !== d || n.openedOnMatchday || n.buyerId === w.userClubId) continue
      openings.push({ n, pre, derived, memo, firstK: n.fee!.offerK })
    }
  }
  return (played = { s, openings })
}

/**
 * NEG-037 (WM-93, WM-99, WM-110): no offer is refused on its size. At any F / R down to 0.01 a yes has a chance above 0 and the
 * end of the talks a chance of at most 0.4, so a counter is always possible. The user opens a purchase at 1k, WM-99's minimum,
 * and one at 1% of the market value, for clones worth 1000k or more, with no rejection; the next day each is answered as WM-93
 * says for its draw. Over the summer window of a synthetic career the AI clubs open purchases at first offers under half of
 * the market value and above 0.7 of it (there is no floor at half and no cap at 0.7).
 */
export function neg037(): void {
  for (const x of [0.01, 0.1, 0.35, 0.5]) {
    assert.ok(yesChance(x) > 0, `a yes at ${x} R`)
    assert.ok(endChance(x) <= WM93.endMax && WM93.endMax < 1, `the end at ${x} R is never certain`)
  }
  const s = summer('g17n-37'), w = s.world, k = aiClubs(w)[1]
  Object.assign(w.clubs[w.userClubId!].finance, { budgetK: 5_000_000, expectedRevenueK: 5_000_000 })
  const [a, b] = squad(w, k).filter((c) => c.marketValueK >= 1000).filter(notKey(w)).sort((p, q) => q.marketValueK - p.marketValueK || p.id - q.id)
  assert.ok(a && b, 'two clones worth 1000k or more')
  const offers: [Clone, number][] = [[a, WM99.fee.min], [b, Math.floor(b.marketValueK / 100)]]
  const memo = marketDay(w, s.derived, false, managersOf(w, s.pack), s.exPlayers)
  const opened = offers.map(([c, F]) => {
    ok(s, { type: 'open-negotiation', cloneId: c.id, feeK: F })
    const n = last(w)
    return { n, F, want: feeAnswer(structuredClone(n), false, answerDraw(w, n), null, askingPrice(w, s.derived, c, memo)) }
  })
  ok(s, { type: 'advance-window-day' })
  for (const { n, F, want } of opened) answered(n, want, F)

  const { openings } = playSummer()
  const ratio = openings.map((o) => o.firstK / o.pre.clones[o.n.cloneId].marketValueK)
  assert.ok(ratio.length >= 20, `${ratio.length} AI purchases opened`)
  assert.ok(ratio.some((r) => r < 0.5), 'an AI first offer under half of the market value')
  assert.ok(ratio.some((r) => r > 0.7), 'an AI first offer above 0.7 of the market value')
}

/**
 * NEG-038 (WM-97, WM-109): over the same summer window, AI clubs open purchases on a join chance they estimate without the
 * clone's taste, so some of those talks end in his refusal once the fee is agreed, each naming his main reason (place, level,
 * wage or stay), and most do not.
 */
export function neg038(): void {
  const { openings } = playSummer()
  const refused = openings.filter((o) => o.n.end === 'refused')
  assert.ok(refused.length >= 1, `${refused.length} of ${openings.length} AI purchase talks end in the clone's refusal`)
  assert.ok(refused.length < openings.length / 2, `${refused.length} of ${openings.length} refused`)
  for (const o of refused) assert.ok(['place', 'level', 'wage', 'stay'].includes(o.n.refusal ?? ''), `negotiation ${o.n.id}: the reason ${o.n.refusal}`)
}

/**
 * NEG-039 (WM-109, DEC-106 as amended by DEC-107): no clone is skipped. Over the same summer window an AI club opens a purchase
 * for an ambitious clone (z(ambition) above 0.5) who would not start in its current auto-lineup, a bid no filter stops
 * open.
 */
export function neg039(): void {
  const { openings } = playSummer()
  const skipped = openings.filter((o) => {
    const c = o.pre.clones[o.n.cloneId]
    return ambitionZ(c) > WM97.ambZ && !wouldStart(o.derived, c, o.memo.lineup(o.n.buyerId))
  })
  assert.ok(skipped.length >= 1, `an AI bid the join chance alone skipped opens: ${skipped.length} of ${openings.length}`)
}

const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a} against ${b}`)
/**
 * NEG-060 (WM-97): at winter-window day 1 the same club clone with 0 starts, 3 (half the bar) and 6 (the bar) of 19 has idle
 * 1, 1 − (3 / 19) / 0.3 and 0; his place now counts × (1 − idle) and a negative level part × (1 − 0.75 × idle), while a positive
 * level part is unchanged; a clone who joined this season, one on loan and season 1 before matchday 10 read idle 0; cloneScore
 * and joinChance read the same parts.
 */
export function neg060(): void {
  const s = summer('neg-060'), w = s.world, d = s.derived
  w.phase = { kind: 'winter-window', day: 1 }
  const day: MarketDay = marketDay(w, d), clubs = aiClubs(w)
  const levelAt = (c: Clone, k: ClubId, starts: number) => {
    const old = c.seasonStats.starts
    c.seasonStats.starts = starts
    try { return moveParts(w, d, day, k, c, 0).level } finally { c.seasonStats.starts = old }
  }
  let x: Clone | undefined, owner: ClubId | undefined, weak: ClubId | undefined, strong: ClubId | undefined
  for (const A of clubs) {
    for (const c of squad(w, A)) {
      if (c.joinedSeason === w.season || c.loan || placeAt(d, day, A, c) === 0) continue
      const weakK = clubs.find((k) => k !== A && levelAt(c, k, WM34.matchdays) < 0)
      const strongK = clubs.find((k) => k !== A && levelAt(c, k, WM34.matchdays) > 0)
      if (weakK !== undefined && strongK !== undefined) { x = c; owner = A; weak = weakK; strong = strongK; break }
    }
    if (x) break
  }
  assert.ok(x && owner !== undefined && weak !== undefined && strong !== undefined, 'a club clone with a weaker and a stronger club')
  const age = ageOf(x, w.season)
  const placeW = (a: number) => (a <= WM97.placeAge.young ? WM97.placeAge.youngW : a >= WM97.placeAge.old ? WM97.placeAge.oldW : 1)
  const ownerPlace = placeAt(d, day, owner, x), there = placeAt(d, day, weak, x)
  assert.ok(ownerPlace > 0, 'the clone has a place at his owner')
  const rawLevel = levelAt(x, weak, WM34.matchdays), rawPositive = levelAt(x, strong, WM34.matchdays)
  assert.ok(rawLevel < 0 && rawPositive > 0, 'a negative level at the weaker club and a positive one at the stronger')
  const matchdays = WM91.winterAfterMatchday
  const idleAt = (starts: number) => Math.min(1, Math.max(0, 1 - (starts / matchdays) / WM97.idle.share))
  for (const starts of [0, 3, 6]) {
    x.seasonStats.starts = starts
    const idle = idleAt(starts)
    near(idleOf(w, x), idle, `idleOf at ${starts} starts`)
    const p = moveParts(w, d, day, weak, x, 0)
    near(p.place, WM97.weight * placeW(age) * (there - ownerPlace * (1 - idle)), `the place part at ${starts} starts`)
    near(p.level, rawLevel * (1 - WM97.idle.level * idle), `the negative level part at ${starts} starts`)
    near(moveParts(w, d, day, strong, x, 0).level, rawPositive, `the positive level part at ${starts} starts`)
  }
  // nothing to read: joined this season, on loan, season 1 before matchday 10
  x.seasonStats.starts = 0
  assert.equal(idleOf(w, x), 1, 'idle 1 with 0 starts in the winter window')
  const joined = structuredClone(x)
  joined.joinedSeason = w.season
  assert.equal(idleOf(w, joined), 0, 'a clone who joined this season reads idle 0')
  const loaned = structuredClone(x)
  loaned.loan = { ownerId: owner, share: 50, ownerMatches: 0 }
  assert.equal(idleOf(w, loaned), 0, 'a clone on loan reads idle 0')
  const early = structuredClone(w)
  early.phase = { kind: 'matchday', next: 5 }
  assert.equal(idleOf(early, early.clones[x.id]), 0, 'season 1 before matchday 10 reads idle 0')
  // cloneScore and joinChance read the same parts
  const season = 0.25, talks = -0.1, taste = WM97.tasteSeason * season + WM97.tasteTalks * talks
  const parts = (z: number, starts: number) => {
    const old = x.seasonStats.starts
    x.seasonStats.starts = starts
    try { return moveParts(w, d, day, weak, x, z) } finally { x.seasonStats.starts = old }
  }
  const own = parts(ambitionZ(x), 0), base = parts(0, 0)
  const scored = cloneScore(w, d, day, weak, x, season, talks)
  near(scored.score, own.place + own.level + own.wage + own.past + taste, 'cloneScore reads the idle parts')
  let worst = Math.min(0, taste), reason: string = 'stay'
  for (const [r, v] of [['place', own.place], ['level', own.level], ['wage', own.wage]] as const) if (v < worst) { worst = v; reason = r }
  assert.equal(scored.reason, reason, 'cloneScore names the idle reason')
  const sd = Math.sqrt(WM97.tasteSeason * WM97.tasteSeason + WM97.tasteTalks * WM97.tasteTalks + (WM97.ambSd * (base.place + base.level)) ** 2)
  near(joinChance(w, d, day, weak, x), phi((base.place + base.level + base.wage + base.past - WM97.refuseBelow) / sd), 'joinChance reads the idle parts')
  const calm = parts(ambitionZ(x), WM34.matchdays), calmBase = parts(0, WM34.matchdays)
  x.seasonStats.starts = WM34.matchdays
  const scoredCalm = cloneScore(w, d, day, weak, x, season, talks)
  near(scored.score - scoredCalm.score, (own.place + own.level) - (calm.place + calm.level), 'cloneScore moves by the idle parts')
  const sdCalm = Math.sqrt(WM97.tasteSeason * WM97.tasteSeason + WM97.tasteTalks * WM97.tasteTalks + (WM97.ambSd * (calmBase.place + calmBase.level)) ** 2)
  near(joinChance(w, d, day, weak, x), phi((calmBase.place + calmBase.level + calmBase.wage + calmBase.past - WM97.refuseBelow) / sdCalm), 'joinChance reads the same idle parts')
}
