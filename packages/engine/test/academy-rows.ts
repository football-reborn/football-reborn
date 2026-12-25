// Rows of WM-24, WM-39, WM-70, WM-180: the user may field and
// bench any fit academy clone of his club at any time; automatic lineups keep WM-24's shortage rule; a fielded academy clone is
// treated by the match, injuries, suspensions, condition, development and season stats as any other. Run by academy.test.ts and
// by specs/adapters/{career,season}.ts.
import assert from 'node:assert/strict'

import {
  WM39, WM70, WM71, WM73, WM180, applyDevelopment, available, divisionOf, growthZ, isSuspended, pendingDecisions, runQuery, schedule,
  validateLineup,
  type Clone, type CloneId, type Lineup, type LineupView, type Session,
} from '../src/index.ts'
import { buildDerived, buildPackIndex, createCareer } from '../src/index.ts'
import { declineBids, ok, refused } from './helpers.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const career = (seed: string): Session => createCareer(pack, { seed, userClubId: pack.league.clubIds[2], ...testUser(pack) }) as Session
// AI clubs bid for the user's surplus clones from season 1; the user turns each bid down before the next window day
function atMatchday(seed: string): Session {
  const s = career(seed)
  ok(s, { type: 'auto-complete-draft' })
  while (s.world.phase.kind !== 'matchday') { declineBids(s); ok(s, { type: 'advance-window-day' }) }
  return s
}
const user = (s: Session) => s.world.userClubId!
const own = (s: Session) => Object.values(s.world.clones).filter((c) => c.clubId === user(s)).sort((a, b) => a.id - b.id)
const young = (s: Session, c: Clone) => s.world.season - c.birthSeason < WM39.eligibleAge
const kidsOf = (s: Session) => own(s).filter((c) => young(s, c) && c.injuredFor === 0)
const copyOf = (s: Session, extra: Partial<Session> = {}): Session => {
  const world = structuredClone(s.world)
  return { ...s, world, derived: buildDerived(world), journal: [], version: 0, ...extra }
}
/** The held lineup with `kid` in slot `slot` and `benched` in the first bench place; a captain who leaves the eleven leaves the list. */
function withKids(held: Lineup, kid: CloneId, slot: number, benched: CloneId): Lineup {
  const starters = held.starters.map((id, i) => (i === slot ? kid : id))
  return {
    formation: held.formation, starters, captains: (held.captains ?? []).filter((id) => starters.includes(id)),
    bench: [benched, ...(held.bench ?? []).filter((id) => id !== benched).slice(1, WM180.bench)],
  }
}

/**
 * CAR-048: with every eligible clone fit, the user's eleven and bench may hold fit academy clones; the next command keeps them; an
 * injured or suspended academy clone is refused as any other; the auto-pick, Best and Rotation, holds none; under the harness (WM-114)
 * the user's club keeps WM-24's shortage rule.
 */
export function car048(): void {
  const s = atMatchday('g15i-a')
  const k = user(s), competition = divisionOf(s.world, k)
  assert.ok(available(s.world, k, competition).filter((c) => !young(s, c)).length >= 11 + WM180.bench, 'every place can go to an eligible clone')
  ok(s, { type: 'auto-pick-lineup', rotation: false })
  const held = s.world.clubs[k].lineup!
  const kids = kidsOf(s)
  assert.ok(kids.length >= 3)
  const lineup = withKids(held, kids[0].id, 10, kids[1].id)
  assert.deepEqual(validateLineup(s.world, k, lineup, competition, 'user'), [])
  assert.deepEqual(validateLineup(s.world, k, lineup, competition, 'auto').map((p) => p.code), ['academy', 'bench'], 'an automatic lineup keeps the shortage rule')
  ok(s, { type: 'set-lineup', lineup })
  const stored = s.world.clubs[k].lineup!
  assert.deepEqual(stored.starters, lineup.starters, 'the academy clone keeps his slot')
  assert.equal(stored.bench![0], kids[1].id, 'and the other his bench place')
  // another command keeps both (WM-24: only a clone who cannot play gives his place)
  ok(s, { type: 'set-tactics', tactics: s.world.clubs[k].tactics })
  assert.deepEqual(s.world.clubs[k].lineup!.starters, lineup.starters)
  assert.equal(s.world.clubs[k].lineup!.bench![0], kids[1].id)
  assert.deepEqual((runQuery(s, { type: 'lineup' }) as LineupView).problems, [])
  assert.deepEqual(pendingDecisions(s), [])
  // an injured or suspended academy clone is refused in the eleven and on the bench, as any other
  kids[2].injuredFor = 2
  assert.deepEqual(refused(s, { type: 'set-lineup', lineup: withKids(held, kids[2].id, 10, kids[1].id) }, 'lineup-invalid').problems,
    [{ code: 'injured', cloneId: kids[2].id, slotIndex: 10 }])
  assert.deepEqual(refused(s, { type: 'set-lineup', lineup: withKids(held, kids[0].id, 10, kids[2].id) }, 'lineup-invalid').problems,
    [{ code: 'bench', reason: 'injured', cloneId: kids[2].id, benchIndex: 0 }])
  kids[2].injuredFor = 0
  kids[2].cards[competition] = { yellows: 0, bans: 1 }
  assert.ok(isSuspended(kids[2], competition))
  assert.deepEqual(refused(s, { type: 'set-lineup', lineup: withKids(held, kids[2].id, 10, kids[1].id) }, 'lineup-invalid').problems,
    [{ code: 'suspended', cloneId: kids[2].id, slotIndex: 10 }])
  delete kids[2].cards[competition]
  // the harness's user club is an AI club (WM-114): a stored lineup with an academy clone while 11 eligible clones are fit is a
  // lineup-invalid decision, which the harness answers with its auto-pick
  const h = copyOf(s, { harness: { userAi: true } })
  h.world.clubs[k].lineup = { formation: lineup.formation, starters: [...lineup.starters] }
  assert.deepEqual(pendingDecisions(h).find((d) => d.kind === 'lineup-invalid'),
    { kind: 'lineup-invalid', problems: [{ code: 'academy', cloneId: kids[0].id, slotIndex: 10 }] })
  // the auto-pick, Best and Rotation, fields and benches no academy clone while 11 eligible clones are fit (WM-24, WM-180)
  for (const rotation of [false, true]) {
    ok(s, { type: 'auto-pick-lineup', rotation })
    const l = s.world.clubs[k].lineup!
    assert.ok([...l.starters, ...l.bench!].every((id) => !young(s, s.world.clones[id])), `auto-pick ${rotation ? 'Rotation' : 'Best'} holds an academy clone`)
    assert.equal(l.bench!.length, WM180.bench)
  }
}

/**
 * CAR-049: an academy clone the user fields plays the next matchday: he is in the side's lineup with a rating, counts a start, loses
 * condition, and develops by WM-70 for the experience of that start; a fit academy clone who does not play keeps his development. An
 * academy starter injured afterwards gives his slot as any starter does (WM-24).
 */
export function car049(): void {
  const s = atMatchday('g15i-b')
  const k = user(s), competition = divisionOf(s.world, k)
  ok(s, { type: 'auto-pick-lineup', rotation: false })
  const held = s.world.clubs[k].lineup!
  const kids = kidsOf(s)
  const [kid, benched, idle] = kids
  ok(s, { type: 'set-lineup', lineup: withKids(held, kid.id, 10, benched.id) })
  const before = new Map(kids.map((c) => [c.id, { growth: c.development.growthYears, condition: c.condition }]))
  ok(s, { type: 'play-matchday' })
  const f = schedule(s.world.seasonState.divisions[competition].positions).find((x) => x.matchday === 1 && (x.homeId === k || x.awayId === k))!
  const r = s.world.seasonState.divisions[competition].results[f.index]!
  const side = f.homeId === k ? 'home' : 'away'
  assert.equal(r.lineups[side].starters[10], kid.id, 'the academy clone starts in his slot')
  assert.ok(Number.isFinite(r.ratings[side][10]) && r.ratings[side][10] > 0, 'with a rating')
  assert.equal(kid.seasonStats.starts, 1)
  assert.equal(kid.careerStats.starts, 1)
  assert.ok(kid.condition < before.get(kid.id)!.condition, 'the match costs him condition')
  assert.notEqual(kid.development.growthYears, before.get(kid.id)!.growth, 'his start counts toward his development (WM-70)')
  const played = new Set([...r.lineups[side].starters, ...r.substitutions.filter((x) => x.side === side).map((x) => x.inId)])
  for (const c of [benched, idle]) {
    if (played.has(c.id)) assert.notEqual(c.development.growthYears, before.get(c.id)!.growth)
    else assert.equal(c.development.growthYears, before.get(c.id)!.growth, 'an academy clone who did not play keeps his development')
  }
  // injured, the academy starter gives his slot at the next command, as any starter (WM-24)
  kid.injuredFor = 2
  assert.deepEqual(pendingDecisions(s), [])
  ok(s, { type: 'set-tactics', tactics: s.world.clubs[k].tactics })
  assert.ok(!s.world.clubs[k].lineup!.starters.includes(kid.id))
  assert.equal(s.world.clubs[k].lineup!.starters.length, 11)
}

/**
 * SEA-026: development (WM-70…WM-73) gives an academy clone with experience on the matchday the matchday score of an eligible clone of
 * his age, and leaves an academy clone with none as he was.
 */
export function sea026(): void {
  const s = atMatchday('g15i-c')
  const [a, b] = kidsOf(s)
  const xp = 0.8, age = s.world.season - a.birthSeason
  const share = age >= WM70.adultFrom ? WM70.adultShare : WM70.shares.find((x) => age <= x.to)!.share
  const u = (xp - share) / WM70.matchdays
  const conversion = Math.min(WM73.max, Math.max(WM73.min, 1 + Math.sign(u) * WM73.perZ * growthZ(a.potential)))
  const rate = WM71.rates.find((x) => age <= x.to)?.rate ?? 0
  const want = Math.min(WM71.max, Math.max(-WM71.min, a.development.growthYears + rate * conversion * u))
  const bWas = structuredClone(b.development)
  applyDevelopment(s, new Map<CloneId, number>([[a.id, xp]]))
  assert.ok(Math.abs(a.development.growthYears - want) < 1e-12, `growthYears ${a.development.growthYears} against ${want}`)
  assert.deepEqual(b.development, bWas)
}
