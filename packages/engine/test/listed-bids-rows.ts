// Rows of WM-109's need (4), WM-118: the clones the user lists draw bids from the AI clubs they would start or cover for
// and that can pay them, through season 1's windows and a later season's; an AI club still bids only where it gains, and another
// club's surplus keeps the surplus rule. Run by listed-bids.test.ts and by specs/adapters/market.ts; `wantedBy` and `listSeveral` are
// also read by scripts/g17d-measure.ts --list-several.
import assert from 'node:assert/strict'

import {
  WM39, WM109, ageOf, aiOpen, aiPlan, applyCommand, askEstimate, buildPackIndex, buyAge, createCareer, joinChance, limitBase, listingRefusal, managersOf,
  marketDay, newScan, nextStep, pendingArrivals, pendingDecisions, slotValue,
  type Clone, type CloneId, type ClubId, type Command, type Derived, type EngineEvent, type MarketDay, type Scan, type Session, type Slot, type World,
} from '../src/index.ts'
import { WM18, WM34, WM41 } from '../src/constants.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const RICH = 5_000_000
/** MKT-030's careers, and the share of the clones some AI club wanted on a window's day 1 that draw a bid in it (WM-118). */
// the row's own seeds g17v-4, g17v-5, g17v-6 at the first club; the board keeps the user (boardKeepsUser), so the sacking that moved them to g17v-9, g17v-15, g17v-46 no longer ends the walk
// g17v-7, g17v-8 and g17v-9 added, the next seeds; on the three alone season 2's summer gave a bid to 2 of the 4 clones wanted, on the 13 seeds of g17v-7 to g17v-23 whose walk needs no other answer to 29 of 39
const SEEDS = ['g17v-4', 'g17v-5', 'g17v-6', 'g17v-7', 'g17v-8', 'g17v-9']
const USER_CLUBS: Record<string, ClubId> = Object.fromEntries(SEEDS.map((seed) => [seed, pack.league.clubIds[0]]))
// 60%, 70% before
const SHARE = 0.6

function ok(s: Session, cmd: Command): EngineEvent[] {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type}: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  return r.events
}
function career(seed: string, userClubId: ClubId = pack.league.clubIds[0]): Session {
  const s = createCareer(pack, { seed, userClubId, ...testUser(pack) })
  assert.ok(!('error' in s))
  ok(s, { type: 'auto-complete-draft' })
  assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
  return s
}
const eligible = (w: World, c: Clone) => ageOf(c, w.season) >= WM39.eligibleAge
const squad = (w: World, k: ClubId) => Object.values(w.clones).filter((c) => c.clubId === k && eligible(w, c)).sort((a, b) => a.id - b.id)
const aiClubs = (w: World) => (Object.keys(w.clubs).map(Number) as ClubId[]).filter((k) => k !== w.userClubId).sort((a, b) => a - b)
/** The market day the engine's openings read: the clubs' coaches included. */
const dayOf = (s: Session) => marketDay(s.world, s.derived, false, managersOf(s.world, s.pack))

/** Club `k`'s lineup slots with each one's bench cover (its best eligible non-starter there, the starter with no bench) and starter. */
export function slotsOf(d: Derived, day: MarketDay, k: ClubId): { slot: Slot; cover: number; held: number }[] {
  const lineup = day.lineup(k)!, bench = day.squad(k).filter((c) => !lineup.starters.includes(c.id))
  return WM18.formations[lineup.formation].map((slot, i) => {
    const held = slotValue(d, lineup.starters[i], slot)
    return { slot, cover: bench.length ? Math.max(...bench.map((b) => slotValue(d, b.id, slot))) : held, held }
  })
}

/**
 * the AI clubs that would start or cover with club clone `x` and could pay him, as WM-109's need (4) reads a clone on the
 * user's list: a budget of 0 or more and room under the 32-clone squad (its pending arrivals counted); his slot value above the
 * bench cover of one of the club's lineup slots, whether or not he would start there; his estimate within the club's fee limit
 * and WM-110's bid limit at no gain, and 38 × his demand within its wage room; his join chance as the club sees it at the bench
 * bar or above; his sale keeping his club above its role's minimum and 22; joined no club this season. Ascending id.
 */
export function wantedBy(w: World, d: Derived, day: MarketDay, x: Clone): ClubId[] {
  const sq = day.squad(x.clubId!)
  if (x.joinedSeason === w.season || sq.length <= WM41.min || sq.filter((c) => c.role === x.role).length <= WM41.roleMin[x.role]) return []
  return aiClubs(w).filter((k) => {
    if (k === x.clubId || w.clubs[k].finance.budgetK < 0 || !day.lineup(k)) return false
    if (day.squad(k).length + pendingArrivals(w, k).length >= WM41.max) return false
    // the buyer's age term joins the gain as aiOpen's need (4) reads it
    const gain = Math.max(...slotsOf(d, day, k).map((s) => slotValue(d, x.id, s.slot) - s.cover)) + buyAge(w, day, k, x)
    if (gain <= WM109.listedGainOver) return false
    const plan = aiPlan(w, k, day), fee = askEstimate(w, d, x, day, k)
    if (WM34.matchdays * day.demand(x.id).wageK > plan.wageRoomK || fee > plan.feeLimitK || fee > limitBase(w, d, day, k, x, 0)) return false
    return joinChance(w, d, day, k, x) >= WM109.joinBar.bench
  })
}

/**
 * Every eligible clone of the user's that List for sale applies to, below
 * his squad's median market value and outside his lineup, and two starters, the cheapest and the median one among them.
 */
export function severalPicks(w: World, day: MarketDay): Clone[] {
  const user = w.userClubId!, xi = new Set(day.lineup(user)?.starters ?? [])
  const own = squad(w, user).filter((c) => listingRefusal(w, user, c) === null).sort((a, b) => a.marketValueK - b.marketValueK || a.id - b.id)
  if (!own.length) return []
  const median = own[(own.length - 1) >> 1].marketValueK, starters = own.filter((c) => xi.has(c.id))
  return [...own.filter((c) => !xi.has(c.id) && c.marketValueK < median), ...new Set(starters.length ? [starters[0], starters[(starters.length - 1) >> 1]] : [])]
}

/**
 * Club `k`'s need-(4) try for clone `x` alone: aiOpen with every other need failing and every other clone set aside, true when
 * the club would bid for `x` under need (4).
 */
function tries(s: Session, day: MarketDay, scan: Scan, k: ClubId, x: Clone): boolean {
  let tried = false
  aiOpen(s.world, s.derived, k, day, scan, (c, need) => {
    if (need.kind !== 'bench') return false
    assert.equal(c.id, x.id)
    tried = true
    return true
  }, undefined, { skip: (c) => c.id !== x.id })
  return tried
}

/**
 * MKT-030 (WM-109 need (4), WM-118): the user lists on season 1's summer day 1 his non-starters below the median value and two
 * starters and keeps them listed, walking away from every bid; in season 1's summer and winter windows and season 2's summer
 * window, of the listed clones that some AI club would start or cover with and could pay on the window's day 1, at least 60%
 * draw a bid in that window (over the three careers); in each career a listed starter and a listed non-starter draw a bid in
 * season 1's summer window.
 */
export function mkt030(): void {
  const wanted = new Map<string, number>(), drew = new Map<string, number>()
  for (const seed of SEEDS) {
    const s = career(seed, USER_CLUBS[seed]), w = s.world, user = w.userClubId!
    const day1 = dayOf(s), xi = new Set(day1.lineup(user)!.starters), listed = severalPicks(w, day1)
    for (const c of listed) ok(s, { type: 'set-listed', cloneId: c.id, listed: true })
    const ids = new Set(listed.map((c) => c.id))
    const want = new Map<string, Set<CloneId>>(), got = new Map<string, Set<CloneId>>()
    for (let n = 0; ; n++) {
      assert.ok(n < 100_000, `${seed}: season 2's first matchday reached`)
      const p = w.phase
      if (w.season === 2 && p.kind === 'matchday') break
      const key = p.kind === 'summer-window' || p.kind === 'winter-window' ? `${w.season}:${p.kind}` : null
      if (key && !want.has(key)) {
        // the window's day 1, before its openings
        assert.equal('day' in p ? p.day : null, 1, key)
        const day = dayOf(s)
        want.set(key, new Set([...ids].filter((id) => w.clones[id]?.clubId === user && wantedBy(w, s.derived, day, w.clones[id]).length > 0)))
        got.set(key, new Set())
      }
      if (key) for (const m of w.market?.negotiations ?? []) if (m.kind === 'purchase' && m.sellerId === user && !m.openedOnMatchday && ids.has(m.cloneId)) got.get(key)!.add(m.cloneId)
      const d = pendingDecisions(s)[0]
      if (d) {
        if (d.kind === 'negotiation-reply') {
          const m = w.market!.negotiations.find((x) => x.id === d.negotiationId)!
          ok(s, m.sellerId === user ? { type: 'walk-away', negotiationId: m.id } : { type: 'accept', negotiationId: m.id })
        } else if (d.kind === 'lineup-invalid') ok(s, { type: 'auto-pick-lineup', rotation: false })
        else if (d.kind === 'squad-short') ok(s, { type: 'auto-sign-emergency' })
        else if (d.kind === 'youth-pick') ok(s, { type: 'auto-draft-youth' })
        else assert.fail(`${seed}: unexpected decision ${d.kind}`)
        continue
      }
      const step = nextStep(s, 'next-decision')
      if ('stop' in step) {
        assert.deepEqual(step, { stop: 'target-reached' }, `${seed}: ${step.stop}`)
        assert.deepEqual(s.world.phase, { kind: 'season-end', stage: { name: 'summary' } })
        ok(s, { type: 'continue' })
        continue
      }
      ok(s, step)
    }
    assert.deepEqual([...want.keys()], ['1:summer-window', '1:winter-window', '2:summer-window'], seed)
    for (const [key, set] of want) {
      wanted.set(key, (wanted.get(key) ?? 0) + set.size)
      drew.set(key, (drew.get(key) ?? 0) + [...set].filter((id) => got.get(key)!.has(id)).length)
    }
    const summer = got.get('1:summer-window')!
    assert.ok([...summer].some((id) => xi.has(id)), `${seed}: a listed starter drew a bid in season 1's summer window`)
    assert.ok([...summer].some((id) => !xi.has(id)), `${seed}: a listed non-starter drew a bid in season 1's summer window`)
  }
  for (const [key, n] of wanted) {
    assert.ok(n > 0, `${key}: some AI club wanted a listed clone on day 1`)
    assert.ok(drew.get(key)! >= SHARE * n, `${key}: ${drew.get(key)} of the ${n} listed clones some AI club wanted drew a bid`)
  }
}

/**
 * MKT-031 (WM-109 need (4)): with every AI club rich, the user's eligible clones all listed: for every AI club and every
 * listed user clone, the club's need (4), the other needs failing and the other clones set aside, tries him whenever the club
 * would start or cover with him and could pay him (`wantedBy`); among those tries a clone who would start for the club and one
 * whose gain over the club's cover is under 8 (`gainMin`, which no longer stops a clone on the user's list).
 */
export function mkt031(): void {
  const s = career('mkt-031'), w = s.world, user = w.userClubId!, ks = aiClubs(w)
  for (const k of ks) Object.assign(w.clubs[k].finance, { budgetK: RICH, expectedRevenueK: RICH })
  for (const c of squad(w, user)) if (listingRefusal(w, user, c) === null) ok(s, { type: 'set-listed', cloneId: c.id, listed: true })
  const day = dayOf(s), scan = newScan(w)
  let starts = 0, under = 0, pairs = 0
  for (const x of squad(w, user).filter((c) => c.listed)) {
    for (const k of wantedBy(w, s.derived, day, x)) {
      pairs++
      assert.ok(tries(s, day, scan, k, x), `club ${k} tries the user's listed clone ${x.id}`)
      const slots = slotsOf(s.derived, day, k)
      if (slots.some((t) => slotValue(s.derived, x.id, t.slot) > t.held)) starts++
      else if (Math.max(...slots.map((t) => slotValue(s.derived, x.id, t.slot) - t.cover)) < WM109.gainMin) under++
    }
  }
  assert.ok(pairs > 0 && starts > 0 && under > 0, `pairs ${pairs}, of them clones who would start ${starts}, gains under 8 ${under}`)
}

/**
 * MKT-032 (WM-109 need (4)): with every AI club rich and the user's eligible clones all listed, a club's need (4)
 * tries a listed user clone exactly where `wantedBy` names it, so never where his slot value beats none of its slots' bench
 * cover, and some listed user clone is below every club's cover and tried by none; another club's surplus clone (WM-95's list or
 * no slot's cover) stays a candidate only above no starter of the club and 8 or more over a slot's cover: of the AI clubs'
 * surplus, one who would start for a club and one 0–8 over its cover are not tried there, and one 8 or more over it, above no
 * starter and within its money, is.
 */
export function mkt032(): void {
  const s = career('mkt-032'), w = s.world, d = s.derived, user = w.userClubId!, ks = aiClubs(w)
  for (const k of ks) Object.assign(w.clubs[k].finance, { budgetK: RICH, expectedRevenueK: RICH })
  for (const c of squad(w, user)) if (listingRefusal(w, user, c) === null) ok(s, { type: 'set-listed', cloneId: c.id, listed: true })
  const day = dayOf(s), scan = newScan(w)
  let nowhere = 0
  for (const x of squad(w, user).filter((c) => c.listed)) {
    const want = new Set(wantedBy(w, d, day, x))
    for (const k of ks) assert.equal(tries(s, day, scan, k, x), want.has(k), `club ${k}, the user's listed clone ${x.id}`)
    if (ks.every((k) => slotsOf(d, day, k).every((t) => slotValue(d, x.id, t.slot) <= t.cover))) nowhere++
  }
  assert.ok(nowhere > 0, 'a listed user clone below every club\'s cover')
  // another club's surplus: the first clone of each kind, over the AI clubs in ascending id and their surplus in ascending id
  const surplus = ks.flatMap((j) => {
    const lineup = day.lineup(j)!, covers = day.covers(j)
    return squad(w, j).filter((c) => !lineup.starters.includes(c.id) && (day.listed(c) || !covers?.has(c.id)))
  })
  const found = { starts: false, under: false, over: false }
  for (const k of ks) {
    const slots = slotsOf(d, day, k), plan = aiPlan(w, k, day)
    for (const z of surplus) {
      if (z.clubId === k) continue
      const starts = slots.some((t) => slotValue(d, z.id, t.slot) > t.held)
      const gain = Math.max(...slots.map((t) => slotValue(d, z.id, t.slot) - t.cover))
      const kind = starts ? 'starts' : gain > 0 && gain < WM109.gainMin ? 'under' : gain >= WM109.gainMin ? 'over' : null
      if (kind === null || found[kind]) continue
      const fee = askEstimate(w, d, z, day, k), sq = day.squad(z.clubId!)
      const fits = WM34.matchdays * day.demand(z.id).wageK <= plan.wageRoomK && fee <= plan.feeLimitK && fee <= limitBase(w, d, day, k, z, 0)
        && joinChance(w, d, day, k, z) >= WM109.joinBar.bench && z.joinedSeason !== w.season && sq.length > WM41.min
        && sq.filter((c) => c.role === z.role).length > WM41.roleMin[z.role]
      if (!fits) continue
      found[kind] = true
      assert.equal(tries(s, day, scan, k, z), kind === 'over', `club ${k}, club ${z.clubId}'s surplus clone ${z.id} (${kind})`)
    }
  }
  assert.deepEqual(found, { starts: true, under: true, over: true }, 'the AI surplus of each kind')
}
