import assert from 'node:assert/strict'
import { test } from 'node:test'

import { ATTR_INDEX, PRIORS, WM28, WM68, WM155, WM156, WM157, WM161, WM162, WM169, WM170, WM184, WM186, WM198, WM199, WM194, WM195, WM196, WM197, WM203, WM205, WM206, WM207, WM208, WM211, WM212, WM221, buildDerived, liveFactor, lnFresh, slotValue, buildPackIndex, createWorld, formationLineup, NEUTRAL_TACTICS, stream, worldHash, type CloneId, type ClubId, type Lineup } from '../src/index.ts'
import * as C from '../src/chain.ts'
import type { Rng } from '../src/rng.ts'
import { syntheticRuntimePack } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const CLUBS = pack.league.clubIds

function setup(seed: string) {
  const w = createWorld(pack, { seed, userClubId: CLUBS[0] })
  const d = buildDerived(w)
  const lineups: Record<ClubId, Lineup> = {}
  for (const k of CLUBS) lineups[k] = formationLineup(w, d, k, '4-3-3', { rotation: false })
  const means = C.chainMeans(d, CLUBS.map((k) => lineups[k]))
  const ctx = (index: number, homeId: ClubId, awayId: ClubId, o: { neutral?: boolean; ai?: boolean } = {}): C.MatchContext => ({
    seed, season: w.season, fixture: { index, matchday: 1 + Math.floor(index / 10), homeId, awayId }, competition: 0,
    neutral: o.neutral ?? false, big: false, means, derived: d, world: w,
    home: { lineup: lineups[homeId], bench: C.pickBench(w, d, homeId, lineups[homeId], 0), tactics: NEUTRAL_TACTICS, ai: o.ai ?? true },
    away: { lineup: lineups[awayId], bench: C.pickBench(w, d, awayId, lineups[awayId], 0), tactics: NEUTRAL_TACTICS, ai: true },
  })
  return { w, d, lineups, ctx }
}

test('matches keep their books straight: goals, cards, substitutions and clones on the pitch', () => {
  const { w, ctx } = setup('chain-books')
  const h0 = worldHash(w)
  let goals = 0
  for (let f = 0; f < 200; f++) {
    const m = C.openMatch(ctx(f, CLUBS[f % CLUBS.length], CLUBS[(f + 1 + Math.floor(f / CLUBS.length)) % CLUBS.length]))
    C.advanceMatch(m, 90)
    m.sides.forEach((S, s) => {
      assert.equal(m.goals.filter((g) => g.side === s).length, S.goals)
      assert.ok(S.subs <= WM161.max && S.apps.length === 11 + S.subs)
      assert.ok(S.onTarget >= S.goals && S.shots >= S.onTarget)
      for (const g of m.goals.filter((x) => x.side === s && x.cloneId !== null)) {
        const app = S.apps.find((a) => a.id === g.cloneId)!
        assert.notEqual(app.slot, 'GK', 'a goalkeeper never scores')
        assert.ok(app.from <= g.minute && (app.to === -1 || app.to >= g.minute), 'the scorer is on the pitch')
      }
    })
    for (const c of m.cards) {
      const S = m.sides[c.side], app = S.apps.find((a) => a.id === c.cloneId)!
      if (c.kind === 'second-yellow') assert.ok(m.cards.some((x) => x.cloneId === c.cloneId && x.kind === 'yellow'))
      if (c.kind !== 'yellow') assert.ok(!S.xi.includes(app), 'a clone sent off is off the pitch')
    }
    for (const { cloneId: id } of m.injured) assert.ok(m.sides.every((S) => S.xi.every((a) => a?.id !== id)), 'an injured clone does not return')
    goals += m.goals.length
  }
  assert.ok(goals / 200 > 1.5 && goals / 200 < 4.5, `goals per match ${goals / 200}`)
  assert.equal(worldHash(w), h0)
})

test('a sending-off takes more the earlier it comes, and a side with more clones on the pitch makes more chances (WM-68, WM-169)', () => {
  const { ctx } = setup('chain-man-down')
  const malus = [1, 30, 45, 60, 89, 90, 95, 120].map((t) => C.sentOffMalus(t))
  malus.forEach((x, i) => { if (i) assert.ok(x <= malus[i - 1], 'never more for a later red') })
  assert.ok(Math.abs(C.sentOffMalus(1) - (WM68.sentOff + WM68.early * 89 / 90)) < 1e-12 && Math.abs(C.sentOffMalus(45) - 1.54) < 1e-12)
  assert.deepEqual(malus.slice(-3), [WM68.sentOff, WM68.sentOff, WM68.sentOff], 'from 90\' on and in extra time the malus is 1.0')
  for (const zz of [C.zoneOf('CMF'), C.zoneOf('CAM'), C.zoneOf('LFW'), C.zoneOf('CFW')]) {
    const base = C.chanceP(zz, 1, 1, 0)
    assert.ok(Math.abs(C.chanceP(zz, 1, 1, 0, 0, 0, 1) - (1 - (1 - base) ** (1 + WM169.manDown))) < 1e-15 && C.chanceP(zz, 1, 1, 0, 0, 0, -1) === base)
    assert.ok(C.chanceP(zz, 1, 1, 0, 0, 0, 2) > C.chanceP(zz, 1, 1, 0, 0, 0, 1) && C.chanceP(zz, 1, 1, 0, 0, 0, 1) > base && C.chanceP(zz, 1, 1, 0, 0, 0, 2) < 1)
  }
  assert.equal(C.manUp(1.2, 1), 1, 'a probability past 1 stays a sure chance')
  let short = 0
  for (let f = 0; f < 200; f++) {
    const m = C.openMatch(ctx(f, CLUBS[f % CLUBS.length], CLUBS[(f + 3) % CLUBS.length]))
    C.advanceMatch(m, 90)
    for (const S of m.sides) { assert.equal(S.men, S.xi.filter((a) => a !== null).length, 'the clones on the pitch'); if (S.men < 11) short++ }
    for (const c of m.cards.filter((x) => x.kind !== 'yellow')) {
      const a = m.sides[c.side].apps.find((x) => x.id === c.cloneId)!
      assert.ok(a.off && a.to === c.minute, 'a clone sent off leaves at the minute of his card')
    }
  }
  assert.ok(short > 0, 'some side played short')
})

test('who acts follows the class shares: offside, throw-ins, takers, set-piece headers, kick-offs and substitutes (WM-157, WM-162, WM-172…WM-176, WM-210)', () => {
  const { ctx, w } = setup('chain-classes')
  const n: Record<string, number> = {}
  const add = (counts: Record<string, number>) => { for (const [k, v] of Object.entries(counts)) n[k] = (n[k] ?? 0) + v }
  const share = (prefix: string, cls: string) => (n[`${prefix}${cls}`] ?? 0) / ['CB', 'FB', 'MF', 'FW'].reduce((t, c) => t + (n[`${prefix}${c}`] ?? 0), 0)
  for (let f = 0; f < 300; f++) {
    const m = C.openMatch(ctx(f, CLUBS[f % CLUBS.length], CLUBS[(f + 5) % CLUBS.length]))
    C.advanceMatch(m, 90)
    add(m.counts)
    for (const S of m.sides) for (const a of S.apps) {
      const cls = C.classOf(a)
      if (a.slot === 'GK') assert.equal(cls, 'GK')
      else if (a.role === 'D') assert.equal(cls, a.slot[0] === 'C' ? 'CB' : 'FB', `a defender in ${a.slot}`)
      if (!a.starter && a.slot.endsWith('DF')) assert.notEqual(w.clones[a.id].role, 'F', 'never a forward in a defender\'s slot')
    }
  }
  // The clone caught offside: never the keeper, most often a forward (WM-176: FW 66.0%, MF 22.2%).
  assert.equal(n['offside-GK'] ?? 0, 0)
  assert.equal(['CB', 'FB', 'MF', 'FW'].reduce((t, c) => t + (n[`offside-${c}`] ?? 0), 0), n.offsides)
  assert.ok(share('offside-', 'FW') > 0.55 && share('offside-', 'MF') > share('offside-', 'FB'), `offside FW ${share('offside-', 'FW')}`)
  assert.ok((n.offsideAfterThrow ?? 0) > 0, 'some losses after a throw-in fall where an offside would')
  // Throw-ins: full-backs take most in every third (WM-174); takers by class at WM-173's shares; set-piece headers CB over FB (WM-172).
  for (const l of [1, 3, 5]) assert.ok(share(`throwIn${l}-`, 'FB') > 0.4, `throw-ins in line ${l}: FB ${share(`throwIn${l}-`, 'FB')}`)
  assert.ok(share('takerPenalty-', 'FW') > 0.5 && share('takerCorner-', 'MF') > 0.5, 'penalties to forwards, corners to midfielders')
  assert.ok(share('headersSet-', 'CB') > 4 * share('headersSet-', 'FB'), `set-piece headers CB ${share('headersSet-', 'CB')} FB ${share('headersSet-', 'FB')}`)
  // A kick-off's first action is rarely a shot (WM-157).
  assert.ok(n.kickOffs >= 300 * 2 && (n.kickOffShot1 ?? 0) / n.kickOffs < 0.04, `kick-offs with a shot on the first action ${(n.kickOffShot1 ?? 0) / n.kickOffs}`)
  assert.equal(n['subDf-F'] ?? 0, 0)
})

test('the draws by class come from the minute\'s own stream, so they move no other draw of the match (WM-210)', () => {
  const { ctx } = setup('chain-who')
  const a = C.openMatch(ctx(3, CLUBS[1], CLUBS[2])), b = C.openMatch(ctx(3, CLUBS[1], CLUBS[2]))
  const S = a.sides[0]
  for (const kind of ['penalty', 'corner', 'freeKickShot', 'freeKickCross'] as const) assert.ok(C.taker(a, S, kind) > 0)
  assert.ok(C.thrower(a, 0, C.zoneOf('LMF')) > 0 && C.caughtOffside(a, 0, -1) > 0)
  assert.equal(a.rng.next(), b.rng.next(), 'the match stream is where it was')
  C.advanceMatch(a, 90); C.advanceMatch(b, 90)
  assert.deepEqual([a.sides[0].goals, a.sides[1].goals, a.counts], [b.sides[0].goals, b.sides[1].goals, b.counts], 'the same match plays the same')
})

test('a shot off the post or the bar is the top 3.3% of the misses off target, counted per side and in the match (WM-186)', () => {
  const { ctx } = setup('chain-woodwork')
  let misses = 0, wood = 0
  for (let f = 0; f < 200; f++) {
    const m = C.openMatch(ctx(f, CLUBS[f % CLUBS.length], CLUBS[(f + 1 + Math.floor(f / CLUBS.length)) % CLUBS.length]))
    C.advanceMatch(m, 90)
    const [H, A] = m.sides
    assert.equal(H.woodwork + A.woodwork, m.counts.woodwork ?? 0, 'the sides add up to the match')
    for (const S of m.sides) { assert.ok(S.woodwork <= S.shots - S.onTarget, 'only a miss off target hits the woodwork'); misses += S.shots - S.onTarget; wood += S.woodwork }
  }
  const sd = Math.sqrt(misses * WM186.share * (1 - WM186.share))
  assert.ok(Math.abs(wood - misses * WM186.share) < 3.5 * sd, `${wood} woodwork of ${misses} misses off target`)
})

test('a ball off the woodwork comes back into play two times in three, the shooting side wins its share of it, and the rest are played as restarts (WM-197)', () => {
  const { ctx } = setup('chain-rebound')
  const m = C.openMatch(ctx(0, CLUBS[0], CLUBS[1])), n = 40000, zz = C.zoneOf('CFW')
  m.rng = stream('chain-rebound')
  const [pa, pk] = C.reboundOdds(m, 0, zz), sh = WM197.shares, back = sh[0] + sh[1] + sh[2] + sh[3]
  const want: Record<string, number> = {
    strike: back * pa * sh[0] / (sh[0] + sh[1]), attack: back * pa * sh[1] / (sh[0] + sh[1]), defend: back * (1 - pa) * (1 - pk), gather: back * (1 - pa) * pk,
    throwD: sh[4], throwA: sh[5], offside: sh[6], foulA: sh[7], foulD: sh[8], whistle: sh[9], kick: sh[10], corner: sh[11],
  }
  const got: Record<string, number> = Object.fromEntries(Object.keys(want).map((k) => [k, 0]))
  const lanes = [0, 0, 0], dfLanes = [0, 0, 0], N = (k: string) => m.counts[k] ?? 0
  for (let i = 0; i < n; i++) {
    m.pend = 0; m.goals.length = 0
    const before = Object.fromEntries(['reboundShots', 'reboundsIn', 'throwIns', 'offsides', 'fouls', 'goalKicks', 'corners'].map((k) => [k, N(k)]))
    const moved = (k: string) => N(k) > before[k]
    C.rebound(m, 0, zz)
    const kind = moved('reboundShots') ? 'strike'
      : moved('reboundsIn') ? (m.ball === 0 ? 'attack' : m.zone === C.GKZ ? 'gather' : 'defend')
      : moved('throwIns') ? (m.ball === 1 ? 'throwD' : 'throwA') : moved('offsides') ? 'offside'
      : moved('fouls') ? (m.ball === 1 ? 'foulA' : 'foulD') : moved('corners') ? 'corner' : moved('goalKicks') ? 'kick' : 'whistle'
    got[kind]++
    if (kind === 'attack') lanes[C.ZLANE[m.zone]]++
    if (kind === 'defend') dfLanes[m.zone]++
    if (kind === 'whistle') assert.deepEqual([m.ball, m.zone, m.pend], [1, C.GKZ, 0], 'a whistle leaves the defending side\'s goalkeeper state')
    if (kind === 'offside') assert.ok(m.ball === 1 && C.ZLANE[m.zone] === C.ZLANE[C.FACE[zz]] && C.ZLINE[m.zone] <= 3, 'the offside\'s free kick faces the zone')
  }
  const within = (x: number, p: number, k: number, what: string) => {
    const sd = Math.sqrt(p * (1 - p) / k)
    assert.ok(Math.abs(x - p) < 4 * sd, `${what}: ${x.toFixed(4)} against ${p.toFixed(4)} (sd ${sd.toFixed(4)})`)
  }
  for (const k of Object.keys(want)) within(got[k] / n, want[k], n, k)
  within((got.strike + got.attack + got.defend + got.gather) / n, back, n, 'back in play')
  const kept = lanes[0] + lanes[1] + lanes[2], lost = dfLanes[0] + dfLanes[1] + dfLanes[2]
  WM197.attackLanes.forEach((p, l) => within(lanes[l] / kept, p, kept, `FW lane ${l}`))
  WM197.defendLanes.forEach((p, l) => within(dfLanes[l] / lost, p, lost, `DF lane ${l}`))
})

test('a direct free kick not scored is blocked by the wall, saved or missed at WM-170\'s shares, and the ball after the wall goes at its shares (WM-170)', () => {
  const { ctx } = setup('chain-wall')
  const m = C.openMatch(ctx(0, CLUBS[0], CLUBS[1])), n = 40000, p = 0.062, S = m.sides[0], O = m.sides[1]
  m.rng = stream('chain-wall')
  const got = { goal: 0, wall: 0, saved: 0, missed: 0 }, after: Record<string, number> = { wallAttack: 0, wallCorner: 0, wallThrowIn: 0, wallDefend: 0 }
  for (let i = 0; i < n; i++) {
    const zz = C.zoneOf((['CFW', 'LFW', 'CAM', 'RAM'] as const)[i % 4])
    const before = { goals: S.goals, onTarget: S.onTarget, wall: m.counts.freeKickBlocked ?? 0, ...Object.fromEntries(Object.keys(after).map((k) => [k, m.counts[k] ?? 0])) }
    m.ball = 0; m.zone = zz; m.pend = 0; m.goals.length = 0
    C.finish(m, 0, 9, -1, zz, p, WM170.saved, 'free-kick')
    if (S.goals > before.goals) got.goal++
    else if ((m.counts.freeKickBlocked ?? 0) > before.wall) {
      got.wall++
      const kind = Object.keys(after).find((k) => (m.counts[k] ?? 0) > (before as Record<string, number>)[k])!
      after[kind]++
      if (kind === 'wallAttack') assert.deepEqual([m.ball, m.zone], [0, zz], 'the attackers play on from the zone of the kick')
      if (kind === 'wallDefend') assert.deepEqual([m.ball, m.zone], [1, C.FACE[zz]], 'the defenders have the ball facing the kick')
    } else if (S.onTarget > before.onTarget) got.saved++
    else got.missed++
  }
  assert.equal(O.shots, 0)
  const within = (x: number, q: number, k: number, what: string) => {
    const sd = Math.sqrt(q * (1 - q) / k)
    assert.ok(Math.abs(x - q) < 4 * sd, `${what}: ${x.toFixed(4)} against ${q.toFixed(4)} (sd ${sd.toFixed(4)})`)
  }
  within(got.goal / n, p, n, 'scored')
  within(got.wall / n, (1 - p) * WM170.wall, n, 'blocked by the wall')
  within(got.saved / n, (1 - p) * WM170.saved, n, 'saved')
  within(got.missed / n, (1 - p) * (1 - WM170.wall - WM170.saved), n, 'missed')
  const tot = WM170.after.reduce((t, x) => t + x, 0)
  Object.keys(after).forEach((k, i) => within(after[k] / got.wall, WM170.after[i] / tot, got.wall, k))
})

test('quicker, sharper clones in the zone win more of the rebound, a quicker keeper gathers more of it, and the ball back in play stays two in three (WM-197)', () => {
  const { d, ctx } = setup('chain-rebound-tilt')
  const m = C.openMatch(ctx(0, CLUBS[0], CLUBS[1])), zz = C.zoneOf('CFW'), sh = WM197.shares
  const S = m.sides[0], O = m.sides[1], fz = 12 + C.ZLANE[zz]
  // The clones in the zone at a fixed value each, so a change is an exact ratio; the attributes are restored at the end.
  const fw = S.cover[fz].map((i) => S.xi[i]!.id), df = O.cover[C.FACE[fz]].map((i) => O.xi[i]!.id), gk = [O.xi[0]!.id]
  const keep = [...fw, ...df, ...gk].map((id) => [id, [...d.clones.get(id)!.current]] as const)
  const set = (ids: CloneId[], attrs: (keyof typeof ATTR_INDEX)[], v: number) => {
    for (const id of ids) for (const a of attrs) d.clones.get(id)!.current[ATTR_INDEX[a]] = v
  }
  const both: (keyof typeof ATTR_INDEX)[] = ['reactions', 'anticipation']
  set(fw, both, 100); set(df, both, 100); set(gk, ['reactions'], 100)
  const [pa, pk] = C.reboundOdds(m, 0, zz), lg = (p: number) => Math.log(p / (1 - p))
  set(fw, both, 120)
  const [pa2, pk2] = C.reboundOdds(m, 0, zz)
  assert.ok(Math.abs(lg(pa2) - lg(pa) - WM197.tilt.side * Math.log(1.2)) < 1e-9, 'the shooting side\'s term moves by the factor × ln 1.2')
  assert.equal(pk2, pk, 'the keeper\'s share does not read the forwards')
  set(fw, both, 100); set(df, both, 120)
  assert.ok(Math.abs(lg(C.reboundOdds(m, 0, zz)[0]) - lg(pa) + WM197.tilt.side * Math.log(1.2)) < 1e-9, 'quicker defenders take more of it')
  set(df, both, 100); set(gk, ['reactions'], 120)
  const [pa3, pk3] = C.reboundOdds(m, 0, zz)
  assert.ok(Math.abs(pa3 - pa) < 1e-12 && Math.abs(lg(pk3) - lg(pk) - WM197.tilt.keeper * Math.log(1.2)) < 1e-9, 'a quicker keeper gathers more, and the shooting side\'s share does not read him')
  for (const [id, v] of keep) d.clones.get(id)!.current.set(v)
  // The draw's range back in play does not depend on the tilt: the four outcomes split the same 0.653.
  assert.ok(Math.abs(C.REBOUND[3] - (sh[0] + sh[1] + sh[2] + sh[3])) < 1e-12)
})

test('a better keeper\'s distribution kicks long more often and reaches a team-mate more often; every goal kick is taken unless a half ends first (WM-187)', () => {
  for (const [lo, hi] of [[-0.5, 0], [0, 0.5]]) {
    assert.ok(C.longKickP(hi) > C.longKickP(lo), `long share from x ${lo} to ${hi}`)
    for (let nl = 1; nl <= 5; nl++) {
      if (nl >= 3) assert.ok(C.kickWonP(nl, hi) > C.kickWonP(nl, lo), `line ${nl} received from x ${lo} to ${hi}`)
      else assert.equal(C.kickWonP(nl, hi), C.kickWonP(nl, lo), `line ${nl}: a short kick does not read the keeper`)
    }
  }
  const { ctx } = setup('chain-goal-kicks')
  let awarded = 0, taken = 0
  for (let f = 0; f < 200; f++) {
    const m = C.openMatch(ctx(f, CLUBS[f % CLUBS.length], CLUBS[(f + 1 + Math.floor(f / CLUBS.length)) % CLUBS.length]))
    C.advanceMatch(m, 90)
    const n = (k: string) => m.counts[k] ?? 0
    assert.ok(n('goalKicksLongWon') <= n('goalKicksLong') && n('goalKicksShortWon') <= n('goalKicksShort'))
    const t = n('goalKicksLong') + n('goalKicksShort')
    assert.ok(t <= n('goalKicks') && t >= n('goalKicks') - 2, `${t} goal kicks taken of ${n('goalKicks')}`)
    awarded += n('goalKicks'); taken += t
  }
  assert.ok(taken > 0.98 * awarded, `${taken} of ${awarded}`)
})

test('extra time at a neutral venue plays 30 more minutes with no added time', () => {
  const { ctx } = setup('chain-extra')
  const m = C.openMatch(ctx(3, CLUBS[0], CLUBS[1], { neutral: true }))
  assert.equal(m.edge, 0)
  C.advanceMatch(m, 90)
  const elapsed = m.elapsed
  C.advanceMatch(m, WM157.extraTo)
  assert.equal(m.elapsed, elapsed + 30)
  assert.equal(m.minute, 120)
})

test('a side left with nobody in goal plays on with the outfield value in goal', () => {
  const { ctx } = setup('chain-keeper')
  const m = C.openMatch(ctx(5, CLUBS[2], CLUBS[3]))
  C.substitute(m, 1, 0, null, 'red')
  assert.equal(C.keeperTerm(m.sides[1]), WM155.noKeeper)
  C.advanceMatch(m, 90)
  assert.equal(m.sides[1].xi[0], null)
})

test('a user list of takers comes first, skipping clones off the pitch', () => {
  const { ctx } = setup('chain-takers')
  const m = C.openMatch(ctx(7, CLUBS[4], CLUBS[5]))
  const S = m.sides[0]
  const byAttr = C.taker(m, S, 'penalty'), other = byAttr === 10 ? 9 : 10
  m.wrng = null   // the minute's stream of who opens again at its first draw (WM-210)
  const corner = C.taker(m, S, 'corner')
  S.takers = { penalty: [999999 as never, S.xi[other]!.id], freeKick: [], corner: [] }
  assert.equal(C.taker(m, S, 'penalty'), other)
  m.wrng = null
  assert.equal(C.taker(m, S, 'corner'), corner, 'an empty list falls back to the draw by class')
})

test('a side that is not AI makes no tactical substitution but replaces injured clones', () => {
  const { ctx } = setup('chain-user')
  for (let f = 0; f < 40; f++) {
    const m = C.openMatch(ctx(f, CLUBS[0], CLUBS[1], { ai: false }))
    C.advanceMatch(m, 90)
    const S = m.sides[0]
    for (const sub of m.subs.filter((x) => x.side === 0)) assert.ok(m.injured.some((x) => x.cloneId === sub.outId), 'the user side changes only for injuries')
    assert.ok(S.subs <= WM161.max)
  }
})

const lead = (d: ReturnType<typeof buildDerived>, id: number) => d.clones.get(id as never)!.current[ATTR_INDEX.leadership]

test('each side plays with a captain: the one named among the starters, else the best leader on the pitch, and a new one when he leaves (WM-194)', () => {
  const { d, lineups, ctx } = setup('chain-captain')
  const home = CLUBS[0], away = CLUBS[1]
  const named = lineups[home].starters[3]
  const c = ctx(1, home, away)
  c.home = { ...c.home, lineup: { ...lineups[home], captains: [named] } }
  const m = C.openMatch(c)
  const H = m.sides[0], A = m.sides[1]
  assert.equal(H.xi[H.cap]!.id, named, 'the named captain')
  const best = C.bestLeader(d, A.xi.map((a) => a!.id))
  for (const a of A.xi) assert.ok(lead(d, a!.id) < lead(d, A.xi[best]!.id) || (lead(d, a!.id) === lead(d, A.xi[best]!.id) && a!.id >= A.xi[best]!.id))
  assert.equal(A.cap, best, 'a side with none takes its best leader')
  assert.ok(Math.abs(H.lead - WM194.perLn * Math.log(lead(d, named) / m.ctx.means.captain)) < 1e-12)
  for (let i = 0; i < H.xi.length; i++) assert.equal(H.lf[i], liveFactor(H.xi[i]!, m.minute, H.lead))
  // The captain sent off: the best leader still on the pitch takes over.
  const capAt = H.cap
  C.substitute(m, 0, capAt, null, 'red')
  assert.equal(H.cap, C.bestLeader(d, H.xi.map((a) => a?.id ?? null)))
  assert.notEqual(H.cap, capAt)
  // The away captain replaced: the clone just come on is eligible.
  const inId = A.bench[0], out = A.cap
  C.substitute(m, 1, out, inId, 'sub')
  assert.equal(A.cap, C.bestLeader(d, A.xi.map((a) => a?.id ?? null)))
  // A clone who is not the captain leaving changes nothing.
  const keep = A.cap, other = keep === 1 ? 2 : 1
  C.substitute(m, 1, other, null, 'red')
  assert.equal(A.cap, keep)
})

test('the ties of the best leader go to the lower clone id, and nobody on the pitch means no lead (WM-194)', () => {
  const { d, lineups } = setup('chain-captain-ties')
  const ids = [...lineups[CLUBS[0]].starters]
  const [lo, hi] = ids[2] < ids[7] ? [ids[2], ids[7]] : [ids[7], ids[2]]
  for (const id of [lo, hi]) d.clones.get(id)!.current[ATTR_INDEX.leadership] = 255
  assert.equal(ids[C.bestLeader(d, ids)], lo)
  assert.equal(C.bestLeader(d, [hi, lo]), 1)
  assert.equal(C.bestLeader(d, [null, null]), -1)
})

test('flexibility moves the non-contact draw and a clone below average adaptability dips in its first matches at a club (WM-178, WM-195)', () => {
  const { w } = setup('chain-flex')
  const c = Object.values(w.clones)[0]
  const at = (attr: 'flexibility' | 'adaptability', v: number) => { const p = Uint8Array.from(c.potential); p[ATTR_INDEX[attr]] = v; return { ...c, potential: p } }
  assert.ok(C.flexMult(at('flexibility', 220)) < 1 && C.flexMult(at('flexibility', 80)) > 1)
  assert.equal(C.flexMult(at('flexibility', 255)), Math.max(0.7, C.flexMult(at('flexibility', 255))))
  const low = at('adaptability', 90), high = at('adaptability', 220)
  assert.equal(C.adaptDip({ ...low, clubMatches: null }), 0, 'no signing, no dip')
  assert.equal(C.adaptDip({ ...high, clubMatches: 0 }), 0, 'at or above the mean, no dip')
  assert.equal(C.adaptDip({ ...low, clubMatches: WM195.matches }), 0)
  const d0 = C.adaptDip({ ...low, clubMatches: 0 }), d4 = C.adaptDip({ ...low, clubMatches: 4 })
  assert.ok(d0 > 0 && d0 <= WM195.dip * WM195.max)
  assert.ok(Math.abs(d4 - d0 * 0.6) < 1e-12)
})

test('a side behind reads its determination, and an AM chance its flair (WM-155, WM-156)', () => {
  const p = (behind: number, det: number, flair = 0, zz = 13) => C.chanceP(zz, 1, 1, behind, det, flair)
  assert.equal(p(0, 0.5), p(0, -0.5), 'level reads no D')
  assert.equal(p(-1, 0.5), p(-1, 0))
  assert.ok(Math.abs(p(1, 0.1) / p(0, 0) - (1 + WM156.trail * 1.5)) < 1e-12)
  assert.ok(Math.abs(p(2, -1) / p(0, 0) - (1 + WM156.trail * 2 * 0.4)) < 1e-12)
  assert.ok(Math.abs(p(0, 0, 0.2, 10) / p(0, 0, 0, 10) - Math.exp(0.1)) < 1e-12, 'an AM zone reads flair')
  assert.equal(p(0, 0, 0.2, 13), p(0, 0, 0, 13), 'a FW zone reads none')
})

test('the side behind wins more contests, by WM-198 a goal, at most two goals either way (WM-198)', () => {
  for (const b of [-4, -3, -2, -1, 0, 1, 2, 3, 4]) {
    const want = WM198.score * Math.min(WM198.max, Math.max(-WM198.max, b))
    assert.ok(Math.abs(C.scoreTerm(b) - want) < 1e-15, `behind ${b}`)
    assert.equal(C.scoreTerm(b), -C.scoreTerm(-b) || 0, `symmetric ${b}`)
  }
  const { ctx } = setup('chain-score-term')
  const m = C.openMatch(ctx(4, CLUBS[2], CLUBS[3]))
  m.ball = 0; m.zone = 7
  const level = C.contest(m, 6, 6)
  m.sides[1].goals = 1
  assert.ok(C.contest(m, 6, 6) > level, 'one goal behind keeps the ball more often')
  m.sides[1].goals = 0; m.sides[0].goals = 1
  assert.ok(C.contest(m, 6, 6) < level, 'one goal ahead keeps it less often')
  m.sides[0].goals = 0; m.sides[1].goals = 3; const three = C.contest(m, 6, 6)
  m.sides[1].goals = 2
  assert.equal(C.contest(m, 6, 6), three, 'three goals behind count as two')
})

test('the side ahead makes fewer chances, ×0.7 for any lead, two goals or more cut as one (WM-199)', () => {
  for (const zz of [10, 12, 13]) {
    const base = C.chanceP(zz, 1, 1, 0)
    for (const ahead of [1, 2, 3, 5]) {
      assert.ok(Math.abs(C.chanceP(zz, 1, 1, -ahead) - base * 0.7) < 1e-12, `zone ${zz} ahead ${ahead}`)
    }
  }
  assert.ok(C.chanceP(13, 1, 1, -1) < C.chanceP(13, 1, 1, 0), 'one goal up makes fewer chances')
  assert.deepEqual([WM199.lead, WM199.max], [0.3, 1])
})

test('the AI counts a defender\'s rating WM-162 higher when it picks whom to replace (WM-162)', () => {
  const { ctx } = setup('chain-sub-role')
  const m = C.openMatch(ctx(5, CLUBS[4], CLUBS[5]))
  const S = m.sides[0]
  for (const a of S.xi) { a!.rating = 7.0; a!.cond0 = 100; a!.perMin = 0 }
  const df = S.xi.findIndex((a) => a!.role === 'D' && a!.slot !== 'GK'), mf = S.xi.findIndex((a) => a!.role === 'M')
  assert.ok(df > 0 && mf > 0)
  assert.equal(C.subRating(S.xi[df]!), S.xi[df]!.rating + WM162.defender)
  assert.equal(C.subRating(S.xi[mf]!), S.xi[mf]!.rating)
  // the defender's rating is the lower; counted WM-162 higher, the midfielder's is the one the AI replaces
  S.xi[df]!.rating = 6.0 - WM162.defender / 2; S.xi[mf]!.rating = 6.0
  const mfId = S.xi[mf]!.id
  m.minute = WM162.from
  C.aiSubs(m)
  assert.deepEqual(S.called.map((c) => c.outId), [mfId], 'the change is called')   // and made at the next stoppage of play
  assert.equal(m.subs.length, 0)
  C.makeCalled(m)
  assert.deepEqual(m.subs.filter((x) => x.side === 0).map((x) => x.outId), [mfId])
})

test('a shooter\'s weight is the slot weight × the finishing quality to WM-28\'s power (WM-28)', () => {
  const { ctx, d } = setup('chain-scorer-power')
  const m = C.openMatch(ctx(6, CLUBS[6], CLUBS[7]))
  for (const a of m.sides[0].xi) {
    const cur = d.clones.get(a!.id)!.current
    let q = 0
    for (const [k, w] of Object.entries(WM28.skill)) q += w * cur[ATTR_INDEX[k as keyof typeof ATTR_INDEX]]
    q = q / WM28.divisor / WM28.scale
    assert.ok(Math.abs(C.scorerWeight(d, a!.id, a!.slot) - WM28.slotWeights[a!.slot] * q ** WM28.power) < 1e-12, a!.slot)
  }
})

// WM-184's probability is fitted so that open play gives the data's 1.71 headed shots a match; 0.185 gave 1.45 once the
// chain's shots had fallen to the data's. A draw between the old and the new probability is now a header.
test('a chance in a wide AM or FW zone is a header for a draw below WM-184\'s 0.218, a shot with the foot above it (WM-184)', () => {
  const { ctx } = setup('chain-wm184')
  assert.equal(WM184.header, 0.218)
  for (const slot of ['LFW', 'RFW'] as const) {
    for (const [h, header] of [[0.185, true], [0.2, true], [WM184.header - 1e-9, true], [WM184.header + 1e-9, false], [0.3, false]] as const) {
      const m = C.openMatch(ctx(4, CLUBS[4], CLUBS[5]))
      m.ball = 0; m.zone = C.zoneOf(slot)
      const S = m.sides[0], O = m.sides[1]
      const covers = [...(S.cover[m.zone].length > 1 ? [0] : []), ...(O.cover[C.FACE[m.zone]].length > 1 ? [0] : [])]
      // the cover draws, the contest won, no injury to either clone, no restart, a chance, the header's draw, the shooter
      const q = [...covers, 0, 0.99, 0.99, 0.9999, 0, h, 0.5]
      m.rng = { next: () => (q.length ? q.shift()! : 0.999), normal: () => 0, int: (lo: number) => lo, triangular: (lo: number) => lo } as unknown as Rng
      C.action(m)
      assert.equal(S.shots, 1, `${slot} ${h}: one shot`)
      assert.equal(m.counts.headersOpen ?? 0, header ? 1 : 0, `${slot} ${h}: ${header ? 'a header' : 'a shot with the foot'}`)
    }
  }
})

test('a better keeper sends more balls in play to the MF, AM and FW lines, the side keeps the ball, and the GK row\'s own entry keeps the goalkeeper state (WM-196, DEC-67)', () => {
  const { ctx } = setup('chain-keeper-ball')
  const shares = (x: number) => {
    const m = C.openMatch(ctx(9, CLUBS[6], CLUBS[7]))
    const S = m.sides[0], dist = m.ctx.means.distribution
    m.ctx.derived.clones.get(S.xi[0]!.id)!.current[ATTR_INDEX.distribution] = Math.round(dist * Math.exp(x))
    let far = 0, again = 0
    for (let k = 0; k < 4000; k++) {
      m.ball = 0; m.zone = 15
      C.keeperBall(m, S)
      assert.equal(m.ball, 0)
      if (m.zone === 15) again++; else if (m.zone >= 6) far++
    }
    return { far: far / 4000, again: again / 4000 }
  }
  const row = PRIORS.lineMove[0], t = Math.exp(WM196.tilt * 0.3), hiRow = row.map((p, l) => (l >= 3 ? p * t : p))
  const sum = (r: readonly number[]) => r.reduce((a, b) => a + b, 0), expected = (r: readonly number[]) => (r[3] + r[4] + r[5]) / sum(r)
  const lo = shares(0), hi = shares(0.3)
  assert.ok(Math.abs(lo.far - expected(row)) < 0.03, `x 0: ${lo.far}`)
  assert.ok(hi.far > lo.far + 0.05, 'x 0.3 sends more forward')
  assert.ok(Math.abs(hi.far - expected(hiRow)) < 0.035)
  assert.ok(Math.abs(lo.again - row[0] / sum(row)) < 0.03, `the goalkeeper state stays at the GK entry's share: ${lo.again}`)
})

test('a tired clone is drawn less often as the shooter and scores less, zero on the mean of the side\'s shooters (WM-203)', () => {
  const { ctx } = setup('chain-freshness')
  const m = C.openMatch(ctx(10, CLUBS[8], CLUBS[9]))
  const S = m.sides[0], k = S.xi.findIndex((a) => a!.role === 'F')
  S.xi[k]!.cond0 = 60; S.xi[k]!.drop = 0.06
  m.minute = 90; C.tick(m)
  S.xi.forEach((a, i) => assert.ok(Math.abs(S.fr[i] - lnFresh(a!, 90)) < 1e-12, `freshness ${i}`))
  const z = C.zoneOf(S.slots[k]), lane = C.ZLANE[z]
  for (let i = 1; i < S.xi.length; i++) {
    const want = S.sw[i] * Math.exp(WM203.choice * S.fr[i]) * (C.ZLANE[C.zoneOf(S.slots[i])] === lane ? WM28.lane : 1)
    assert.ok(Math.abs(C.shooterWeight(S, i, lane) - want) < 1e-12, `weight ${i}`)
  }
  assert.ok(C.freshEdge(S, k, z) < 0, 'the tired forward finishes below his side\'s shooters')
  let mean = 0
  for (let i = 1; i < S.xi.length; i++) mean += C.shooterWeight(S, i, lane) * C.freshEdge(S, i, z)
  assert.ok(Math.abs(mean) < 1e-9, 'the edge is zero on the mean of the side\'s shooters')
})

test('level or behind the AI brings on its most dangerous reserve, ahead its best one (WM-162)', () => {
  const { ctx } = setup('chain-sub-danger')
  const at65 = (mine: number, theirs: number) => {
    const m = C.openMatch(ctx(11, CLUBS[0], CLUBS[1]))
    const S = m.sides[0]
    for (const a of S.xi) { a!.rating = 7.0; a!.cond0 = 100; a!.perMin = 0 }
    const i = S.xi.findIndex((a) => a!.role === 'M')
    S.xi[i]!.rating = 5.0
    S.goals = mine; m.sides[1].goals = theirs; m.minute = WM162.from
    return { m, S, i }
  }
  for (const [mine, theirs] of [[0, 0], [0, 1], [1, 0]]) {
    const { m, S, i } = at65(mine, theirs), out = S.xi[i]!, d = m.ctx.derived
    const minValue = WM162.minValuePct * slotValue(d, out.id, out.slot)
    const want = mine <= theirs ? C.dangerBench(m, S, out.slot, minValue) : C.bestBench(m, S, out.slot)
    C.aiSubs(m); C.makeCalled(m)   // called, then made at a stoppage of play
    assert.deepEqual(m.subs.filter((x) => x.side === 0).map((x) => [x.outId, x.inId]), [[out.id, want]], `${mine}-${theirs}`)
    if (mine <= theirs) {
      const ok = [...C.benchFor(m, S, out.slot), want!].filter((id) => slotValue(d, id, out.slot) * 100 >= minValue)
      assert.equal(C.scorerWeight(d, want!, out.slot), Math.max(...ok.map((id) => C.scorerWeight(d, id, out.slot))), 'the highest WM-28 weight')
    }
  }
})

test('a forward who comes on for a midfielder plays the forward\'s slot of that lane, with the covers of the new slots (WM-162)', () => {
  assert.equal(C.subSlot('F', 'LMF'), 'LFW')
  assert.equal(C.subSlot('F', 'CDM'), 'CFW')
  assert.equal(C.subSlot('F', 'RMF'), 'RFW')
  assert.equal(C.subSlot('F', 'CAM'), 'CAM')
  assert.equal(C.subSlot('M', 'CMF'), 'CMF')
  assert.equal(C.subSlot('D', 'LMF'), 'LMF')
  const { ctx, w } = setup('chain-sub-slot')
  const m = C.openMatch(ctx(12, CLUBS[2], CLUBS[3]))
  const S = m.sides[0], i = S.slots.findIndex((sl) => sl === 'CMF'), fw = S.bench.find((id) => w.clones[id].role === 'F')!
  C.substitute(m, 0, i, fw, 'sub', C.subSlot('F', S.slots[i]))
  assert.deepEqual([S.slots[i], S.xi[i]!.slot, S.xi[i]!.id], ['CFW', 'CFW', fw])
  assert.deepEqual(S.cover, C.coverOf(S.xi.map((a) => a !== null), S.slots).cover)
})

test('a composite\'s factor averages 1 over the clones\' z, and the clones read their z within their class (WM-204)', () => {
  // exp(b·z − b²/2) over z ~ N(0, 1), by the trapezoid rule on ±8 sd
  for (const b of [-0.719, -0.192, 0.074, 0.14, 0.334]) {
    let t = 0
    for (let k = -8000; k <= 8000; k++) { const z = k / 1000; t += C.factor(b, z) * Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI) / 1000 }
    assert.ok(Math.abs(t - 1) < 1e-6, `mean factor at b ${b}: ${t}`)
  }
  assert.equal(C.factor(0, 3), 1)
  const { ctx } = setup('chain-composites'), m = C.openMatch(ctx(0, CLUBS[0], CLUBS[1]))
  for (const S of m.sides) for (const k of Object.keys(S.z) as C.CompositeKey[]) assert.equal(S.z[k][0], 0, `${k}: 0 in goal`)
  const all = m.ctx.means.composites.pass
  assert.ok(all.sd.every((x) => x > 0) && all.mean.every((x) => x > 0))
})

test('a clone reads his z against his own side, and D1 reads the pass z less the mean of the clones in control of his class (WM-204, WM-205)', () => {
  const { ctx } = setup('chain-side-centre'), m = C.openMatch(ctx(0, CLUBS[0], CLUBS[1])), cls = [0, 0, 1, 1, 2, 2]
  const classOf = (S: C.SideState, i: number) => cls[C.ZLINE[C.zoneOf(S.slots[i] as never)]]
  for (const S of m.sides) for (const k of Object.keys(S.z) as C.CompositeKey[]) for (let c = 0; c < 3; c++) {
    const zs = S.slots.flatMap((slot, i) => (slot !== 'GK' && classOf(S, i) === c ? [S.z[k][i]] : []))
    assert.ok(zs.length > 0 && Math.abs(zs.reduce((t, x) => t + x, 0) / zs.length) < 1e-12, `${k}, class ${c}: the side's starters average 0`)
  }
  const S = m.sides[0]
  S.slots.forEach((slot, i) => assert.equal(C.passZ(S, i), slot === 'GK' ? 0 : S.z.pass[i] - WM205.centre[classOf(S, i)], `slot ${slot}`))
  assert.deepEqual([...WM205.centre], [0.411, 0.097, 0.140])
  assert.equal(WM206.facing, 0.14)
})

test('with neutral sliders the step table takes only the passer\'s factors and the pressure factor centred on the line\'s share (WM-205…WM-208)', () => {
  for (let l = 1; l <= 5; l++) {
    const w = C.passWeights(l, 0, false, 3, 3), s = WM206.share[l - 1], row = PRIORS.lineMove[l]
    const dir = (nl: number) => C.factor(nl > l ? WM205.up : nl === l ? WM205.same : WM205.down, 0)
    w.forEach((x, nl) => assert.ok(Math.abs(x - row[nl] * dir(nl) * (Math.abs(nl - l) >= 2 ? Math.exp(WM206.away * -s) : 1)) < 1e-12, `line ${l} → ${nl}`))
    // pressed and unpressed passers at the line's share average the step table's weight of a long move within 3%
    const mix = (nl: number) => (s * C.passWeights(l, 0, true, 3, 3)[nl] + (1 - s) * C.passWeights(l, 0, false, 3, 3)[nl]) / dir(nl)
    for (let nl = 0; nl <= 5; nl++) if (row[nl] > 0) assert.ok(Math.abs(mix(nl) / row[nl] - 1) < 0.03, `line ${l} → ${nl}: ${mix(nl) / row[nl]}`)
  }
  for (const t of [WM207.up2, WM207.up1, WM207.same, WM207.down, WM207.lost, WM207.passRate, WM208.up2, WM208.high]) assert.equal(t[2], 1)
  for (const row of WM206.step) assert.equal(row[2], 1)
  assert.equal(C.styleKeep(0.6, 3), 0.6)
  assert.ok(Math.abs(C.styleKeep(0.6, 5) - (1 - 0.4 * WM207.lost[4])) < 1e-12)
})

test('a better passer plays back less often, a direct side more often two lines up, and a press cuts the pressed passer\'s long moves (WM-205…WM-208)', () => {
  const share = (w: number[], f: (nl: number) => boolean) => w.reduce((t, x, nl) => t + (f(nl) ? x : 0), 0) / w.reduce((t, x) => t + x, 0)
  const back = (p: number) => share(C.passWeights(3, p, false, 3, 3), (nl) => nl < 3)
  assert.ok(back(1) < back(0) && back(0) < back(-1))
  const up2 = (style: number, press: number, pressed = false) => share(C.passWeights(2, 0, pressed, style, press), (nl) => nl >= 4)
  assert.ok(up2(1, 3) < up2(3, 3) && up2(3, 3) < up2(5, 3))
  assert.ok(up2(3, 1) < up2(3, 3) && up2(3, 3) < up2(3, 5), 'a press makes the opponents go long more often')
  assert.ok(up2(3, 3, true) < up2(3, 3), 'a pressed passer goes long less often')
  assert.ok(C.farFactor(1, 1, false) > C.farFactor(1, 0, false) && C.farFactor(1, 0, true) < C.farFactor(1, 0, false))
})

test('a class\'s term moves its moves back toward the DF line and keeps their total; line 1 and a term of 0 change nothing (WM-211)', () => {
  for (let l = 1; l <= 5; l++) for (const p of [-1, 0, 1]) for (const pressed of [false, true]) for (const [style, press] of [[1, 5], [3, 3], [5, 1]]) {
    const w0 = C.passWeights(l, p, pressed, style, press)
    assert.deepEqual(C.passWeights(l, p, pressed, style, press, 0), w0)
    for (const b of [1.55, -1]) {
      const w = C.passWeights(l, p, pressed, style, press, b), tag = `line ${l}, z ${p}, pressed ${pressed}, steps ${style}/${press}, term ${b}`
      if (l === 1) { assert.deepEqual(w, w0, tag); continue }
      const back = (xs: number[]) => xs.slice(0, l).reduce((t, x) => t + x, 0)
      assert.ok(Math.abs(back(w) - back(w0)) < 1e-12 * back(w0), `${tag}: the total of the moves back`)
      for (let nl = l; nl <= 5; nl++) assert.equal(w[nl], w0[nl], `${tag}: line ${nl}`)
      for (let nl = 0; nl < l; nl++) if (nl !== 1 && w0[nl] > 0) assert.ok(Math.abs((w[1] / w0[1]) / (w[nl] / w0[nl]) - Math.exp(b)) < 1e-9, `${tag}: DF against ${nl}`)
    }
  }
})

test('a clone\'s term is his class\'s, and after a move the next clone of his side in control is counted by both classes (WM-211)', () => {
  const { ctx } = setup('chain-next')
  const n: Record<string, number> = {}
  for (let f = 0; f < 120; f++) {
    const m = C.openMatch(ctx(f, CLUBS[f % CLUBS.length], CLUBS[(f + 3) % CLUBS.length]))
    if (f === 0) for (const S of m.sides) S.xi.forEach((a, i) => { if (a) assert.equal(C.backTerm(S, i), WM211.back[C.classOf(a)] ?? 0, a.slot) })
    C.advanceMatch(m, 90)
    for (const [k, v] of Object.entries(m.counts)) if (k.startsWith('passTo-')) n[k] = (n[k] ?? 0) + v
  }
  const CL = ['GK', 'CB', 'FB', 'MF', 'FW'], N = (k: string) => n[k] ?? 0
  for (const k of Object.keys(n)) assert.match(k, /^passTo-(GK|CB|FB|MF|FW)-(GK|CB|FB|MF|FW|self)$/)
  for (const c of CL) assert.ok(CL.reduce((t, x) => t + N(`passTo-${c}-${x}`), 0) > 0, `moves by ${c}`)
  // The keeper's moves leave the goalkeeper state and his slot covers no zone, so after them the next clone is an outfield one. A goalkeeper
  // fielded in an outfield slot also counts as GK (WM-210) and can be his own next clone; these lineups field none.
  assert.equal(N('passTo-GK-GK') + N('passTo-GK-self'), 0)
  // A forward's term sends his moves back to the DF line: a defender has the ball next more often after his move than WM-205 alone gives.
  const def = (c: string) => (N(`passTo-${c}-CB`) + N(`passTo-${c}-FB`)) / CL.reduce((t, x) => t + N(`passTo-${c}-${x}`), 0)
  assert.ok(WM211.back.FW! > 0 && def('FW') > 0.25, `after a forward's move, a defender ${def('FW')}`)
})

test('the cause of a lost ball draws from its own stream: the same match plays to the same result whatever the causes (WM-209)', () => {
  const { ctx } = setup('chain-causes')
  const play = (other: boolean) => {
    const m = C.openMatch(ctx(3, CLUBS[2], CLUBS[3]))
    for (;;) {
      if (m.plus < m.pending) m.plus++
      else if (m.minute < 90) { m.minute++; m.plus = 0; m.pending = 0 }
      else break
      C.startMinute(m)
      if (other) m.crng = stream('another', 'cause', m.minute, m.plus)
      C.playMinute(m)
    }
    return m
  }
  const a = play(false), b = play(true)
  assert.deepEqual(a.goals, b.goals)
  assert.deepEqual(a.cards, b.cards)
  assert.deepEqual(a.subs, b.subs)
  const causes = (m: C.MatchState) => Object.entries(m.counts).filter(([k]) => /^(lost|out)\d-/.test(k)).sort()
  const total = (m: C.MatchState) => causes(m).reduce((t, [, n]) => t + n, 0)
  assert.equal(total(a), total(b), 'as many balls lost')
  assert.notDeepEqual(causes(a), causes(b), 'other causes')
  for (const [k] of causes(a)) assert.ok((C.CAUSES as Record<string, string[]>)[k.startsWith('lost') ? 'inPlay' : 'out'].includes(k.slice(k.indexOf('-') + 1)), k)
})

test('the passes and take-ons draw from their own stream: the same match plays to the same result whatever they draw (WM-212)', () => {
  const { ctx } = setup('chain-stats')
  const play = (other: boolean) => {
    const m = C.openMatch(ctx(5, CLUBS[1], CLUBS[4]))
    for (;;) {
      if (m.plus < m.pending) m.plus++
      else if (m.minute < 90) { m.minute++; m.plus = 0; m.pending = 0 }
      else break
      C.startMinute(m)
      if (other) m.srng = stream('another', 'stats', m.minute, m.plus)
      C.playMinute(m)
    }
    return m
  }
  const a = play(false), b = play(true)
  assert.deepEqual(a.goals, b.goals)
  assert.deepEqual(a.cards, b.cards)
  assert.deepEqual(a.subs, b.subs)
  assert.deepEqual(a.injured, b.injured)
  assert.deepEqual(a.counts, b.counts, 'every count of the match')
  const play_ = (m: C.MatchState) => m.sides.map((S) => [S.goals, S.shots, S.onTarget, S.woodwork, S.held, S.blocked, S.saves, S.corners, S.fouls, S.yellows, S.reds, S.offsides])
  assert.deepEqual(play_(a), play_(b), 'the statistics of the play')
  const passes = (m: C.MatchState) => m.sides.map((S) => [S.passes, S.passesOk, S.longPasses, S.takeOns, S.takeOnsWon])
  assert.notDeepEqual(passes(a), passes(b), 'other passes and take-ons')
})

test('the statistics agree with the match, action by action', () => {
  const { ctx } = setup('chain-stats-books')
  for (let f = 0; f < 60; f++) {
    const m = C.openMatch(ctx(f, CLUBS[f % CLUBS.length], CLUBS[(f + 2) % CLUBS.length]))
    C.advanceMatch(m, 90)
    const N = (k: string) => m.counts[k] ?? 0, [H, A] = m.sides, st = m.sides.map(C.sideStats)
    assert.equal(m.log.length, m.acts * C.STAT_ROW, 'a row an action')
    assert.deepEqual(C.statsAfter(m, m.acts), { minute: m.minute, plus: m.plus, home: st[0], away: st[1] }, 'the last row is the end of the match')
    assert.deepEqual(Object.values(C.statsAfter(m, 0).home), C.STATS.map(() => 0))
    assert.throws(() => C.statsAfter(m, m.acts + 1), RangeError)
    assert.equal(H.held + A.held, m.acts, 'every action is a side\'s possession')
    assert.equal(st[0].corners + st[1].corners, N('corners'))
    assert.equal(st[0].fouls + st[1].fouls, N('fouls'))
    assert.equal(st[0].offsides + st[1].offsides, N('offsides'))
    assert.equal(st[0].blocked + st[1].blocked, N('freeKickBlocked'))
    assert.equal(st[0].yellows + st[1].yellows, N('yellows') + N('secondYellows'))
    assert.equal(st[0].reds + st[1].reds, N('reds') + N('secondYellows'))
    m.sides.forEach((S, s) => {
      const x = st[s], o = m.sides[1 - s]
      assert.equal(x.goals, m.goals.filter((g) => g.side === s).length)
      assert.equal(x.possession, S.held)
      assert.equal(x.saves, o.onTarget - o.goals, 'a shot on target not scored is saved')
      assert.equal(x.shots, x.onTarget + x.offTarget + x.blocked)
      assert.ok(x.offTarget >= x.woodwork && x.woodwork >= 0)
      assert.equal(x.reds, m.cards.filter((c) => c.side === s && c.kind !== 'yellow').length)
      assert.ok(x.passesCompleted <= x.passes && x.longPassesCompleted <= x.longPasses && x.longPasses <= x.passes && x.takeOnsWon <= x.takeOns)
    })
    let prev = C.statsAfter(m, 0)
    for (let k = 1; k <= m.acts; k++) {
      const r = C.statsAfter(m, k)
      assert.ok(r.minute > prev.minute || (r.minute === prev.minute && r.plus >= prev.plus), `action ${k}: the clock`)
      for (const key of C.STATS) assert.ok(r.home[key] >= prev.home[key] && r.away[key] >= prev.away[key], `action ${k}: ${key} never falls`)
      prev = r
    }
  }
})

test('a pass and a take-on follow WM-212\'s logit, and an action lost ends with its last pass or take-on failed (WM-212)', () => {
  const { ctx } = setup('chain-stats-rule')
  const sig = (x: number) => 1 / (1 + Math.exp(-x)), logit = (p: number) => Math.log(p / (1 - p))
  assert.ok(Math.abs(C.passOkP(false, 0, 0) - sig(logit(WM212.shortOk) + WM212.fit.short)) < 1e-15)
  assert.ok(Math.abs(C.passOkP(true, 0.2, 0.1) - sig(logit(WM212.longOk) + WM212.fit.long + 0.1)) < 1e-15)
  assert.ok(Math.abs(C.takeOnP(0.3, -0.2) - sig(logit(WM212.takeOnOk) + WM212.fit.takeOn + 0.5)) < 1e-15)
  assert.ok(C.passOkP(false, 0.1, 0) > C.passOkP(false, 0, 0) && C.passOkP(false, 0, 0.1) < C.passOkP(false, 0, 0), 'a better passer, a sharper opponent')
  // A scripted stream: n passes and t take-ons, then uniforms of 0, so every draw that may succeed does and every pass is long.
  const scripted = (m: C.MatchState, n: number, t: number, us: number[] = []) => {
    const k = [n, t], q = [...us]
    m.srng = { poisson: () => k.shift()!, next: () => (q.length ? q.shift()! : 0) } as unknown as typeof m.srng
  }
  for (const [n, t, lost, last, want] of [
    [3, 0, false, null, [3, 3, 0, 0]], [3, 0, true, null, [3, 2, 0, 0]], [0, 2, true, null, [0, 0, 2, 1]], [0, 0, true, null, [0, 0, 0, 0]],
    [2, 2, true, 0.49, [2, 2, 2, 1]], [2, 2, true, 0.51, [2, 1, 2, 2]],   // the last is a take-on below t / (n + t)
  ] as [number, number, boolean, number | null, number[]][]) {
    const m = C.openMatch(ctx(1, CLUBS[0], CLUBS[1])), S = m.sides[0]
    scripted(m, n, t, last === null ? [] : [last])
    C.playStats(m, 0, C.zoneOf('CMF'), 6, 6, lost)
    assert.deepEqual([S.passes, S.passesOk, S.takeOns, S.takeOnsWon], want, `${n} passes, ${t} take-ons, lost ${lost}, last ${last}`)
    assert.equal(S.longPasses, n, 'every pass long at a draw of 0')
    assert.deepEqual([m.sides[1].passes, m.sides[1].takeOns], [0, 0], 'the other side passes nothing')
  }
  // The dribbler: in proportion to dribbling over the clones on the pitch, never the keeper.
  const m = C.openMatch(ctx(1, CLUBS[0], CLUBS[1])), S = m.sides[0], d = m.ctx.derived
  const w = S.xi.map((a, i) => (a && i > 0 ? d.clones.get(a.id)!.current[ATTR_INDEX.dribbling] : 0)), tot = w.reduce((x, y) => x + y, 0)
  assert.equal(S.dw[0], 0)
  let edge = 0
  w.forEach((x, i) => {
    if (!x) return
    for (const u of [edge + 1e-9, edge + x - 1e-9]) assert.equal(C.dribbler({ next: () => u / tot } as unknown as Rng, S), i, `u ${u}`)
    edge += x
  })
})

test('a side\'s team term sets WM-221\'s factor of its passes and its term in each take-on; lineupTerm is the kick-off term (WM-221)', () => {
  const { ctx } = setup('chain-stats-strength')
  const sig = (x: number) => 1 / (1 + Math.exp(-x)), logit = (p: number) => Math.log(p / (1 - p))
  for (const term of [-0.3, -0.01, 0]) assert.equal(C.passRateFactor(term), WM221.scale, `flat at and below the mean: ${term}`)
  for (const term of [0.01, 0.1, 0.25]) assert.ok(Math.abs(C.passRateFactor(term) - WM221.scale * (1 + WM221.slope * term)) < 1e-15, `${term}`)
  assert.ok(C.passRateFactor(0.2) > C.passRateFactor(0.1) && C.passRateFactor(0.1) > C.passRateFactor(0))
  for (const term of [-0.2, 0, 0.3]) assert.ok(Math.abs(C.takeOnP(0.1, -0.1, term) - sig(logit(WM212.takeOnOk) + WM212.fit.takeOn + WM221.takeOn * term + 0.2)) < 1e-15)
  assert.equal(C.takeOnP(0.1, -0.1), C.takeOnP(0.1, -0.1, 0), 'no term, no change')
  // The rate playStats draws: the side's own term, either part, whatever the opponent's.
  for (const [to, tr, opp] of [[0.1, 0.05, 0], [0.05, 0.1, 0.3], [-0.1, 0.02, -0.2]]) {
    const m = C.openMatch(ctx(1, CLUBS[0], CLUBS[1])), rates: number[] = []
    m.sides[0].to = to; m.sides[0].tr = tr; m.sides[1].to = opp; m.sides[1].tr = opp
    m.srng = { poisson: (lam: number) => { rates.push(lam); return 0 }, next: () => 0 } as unknown as typeof m.srng
    C.playStats(m, 0, C.zoneOf('CMF'), 6, 6, false)
    assert.ok(Math.abs(rates[0] - (WM212.passes / 3) * WM207.passRate[m.ctx.home.tactics.passingStyle - 1] * C.passRateFactor(to + tr)) < 1e-12, `${to} + ${tr}`)
    assert.ok(Math.abs(rates[1] - WM212.takeOns / 3) < 1e-15)
  }
  // At kick-off each side's term is lineupTerm of its lineup against the chain's means.
  for (let f = 0; f < 6; f++) {
    const m = C.openMatch(ctx(f, CLUBS[f], CLUBS[f + 6]))
    for (const [s, side] of [[0, m.ctx.home], [1, m.ctx.away]] as const) {
      assert.ok(Math.abs(C.lineupTerm(m.ctx.derived, m.ctx.means, side.lineup) - (m.sides[s].to + m.sides[s].tr)) < 1e-12, `fixture ${f}, side ${s}`)
    }
  }
})
