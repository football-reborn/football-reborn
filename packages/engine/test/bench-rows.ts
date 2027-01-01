// Rows of WM-173, WM-180, WM-185; runtime-design §5.4, §7.3, §8.2: the user's named bench, set-piece takers and emergency
// signings. Run by bench.test.ts and by specs/adapters/{match,career}.ts.
import assert from 'node:assert/strict'

import {
  WM39, WM173, WM180, applyCommand, available, buildDerived, buildPackIndex, createCareer, demand, divisionOf, emergencyChoice, emergencyRole, freeAgents,
  assertViewShape, pendingDecisions, pickBench, runQuery, stream, taker, worldHash,
  type Clone, type CloneId, type Command, type Lineup, type LineupView, type Session,
} from '../src/index.ts'
import { keptLineup, keptTakers } from '../src/chain.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const career = (seed: string): Session => createCareer(pack, { seed, userClubId: pack.league.clubIds[2], ...testUser(pack) }) as Session
function ok(s: Session, cmd: Command) {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  return r.events
}
function refused(s: Session, cmd: unknown, code: string) {
  const before = [worldHash(s.world), s.journal.length, s.version]
  const r = applyCommand(s, cmd as Command)
  assert.ok(!r.ok, `accepted: ${JSON.stringify(cmd)}`)
  assert.equal(r.rejection.code, code, JSON.stringify(r.rejection))
  assert.deepEqual([worldHash(s.world), s.journal.length, s.version], before)
  return r.rejection
}
function atMatchday(seed: string): Session {
  const s = career(seed)
  ok(s, { type: 'auto-complete-draft' })
  while (s.world.phase.kind !== 'matchday') {
    for (const d of pendingDecisions(s)) if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
    ok(s, { type: 'advance-window-day' })
  }
  return s
}
const user = (s: Session) => s.world.userClubId!
const own = (s: Session) => Object.values(s.world.clones).filter((c) => c.clubId === user(s)).sort((a, b) => a.id - b.id)
const young = (s: Session, c: Clone) => s.world.season - c.birthSeason < WM39.eligibleAge
// The auto-pick's eleven and the club's other clones aged 16 or more, ascending id.
function squad(s: Session): { lineup: Lineup; others: Clone[] } {
  ok(s, { type: 'auto-pick-lineup', rotation: false })
  const lineup = s.world.clubs[user(s)].lineup!
  const fit = new Set(available(s.world, user(s), divisionOf(s.world, user(s))).map((c) => c.id))
  return { lineup, others: own(s).filter((c) => !young(s, c) && fit.has(c.id) && !lineup.starters.includes(c.id)) }
}
// A copy of the session on a copy of its world, with its own Derived and an empty journal.
const copyOf = (s: Session, extra: Partial<Session> = {}): Session => {
  const world = structuredClone(s.world)
  return { ...s, world, derived: buildDerived(world), journal: [], version: 0, ...extra }
}
const withBench = (l: Lineup, bench: CloneId[]): Lineup => ({ formation: l.formation, starters: [...l.starters], bench })

/**
 * CAR-040: a named bench of 7 is accepted, a fit academy clone included; each other case is rejected with its problem; a bench
 * clone injured gives his place.
 */
export function car040(): void {
  const s = atMatchday('g10l')
  const { lineup, others } = squad(s)
  const seven = others.slice(-WM180.bench).map((c) => c.id)
  ok(s, { type: 'set-lineup', lineup: withBench(lineup, seven) })
  assert.deepEqual(s.world.clubs[user(s)].lineup!.bench, seven)
  const problem = (bench: CloneId[]) => refused(s, { type: 'set-lineup', lineup: withBench(lineup, bench) }, 'lineup-invalid').problems ?? []
  const rival = Object.values(s.world.clones).find((c) => c.clubId !== null && c.clubId !== user(s))!
  const academy = own(s).find((c) => young(s, c) && c.injuredFor === 0)!
  assert.deepEqual(problem(seven.slice(1)), [{ code: 'bench-size', count: 6 }])
  assert.deepEqual(problem([rival.id, ...seven.slice(1)]), [{ code: 'bench', reason: 'not-in-club', cloneId: rival.id, benchIndex: 0 }])
  assert.deepEqual(problem([...seven.slice(0, 6), seven[0]]), [{ code: 'bench', reason: 'duplicate', cloneId: seven[0], benchIndex: 6 }])
  assert.deepEqual(problem([lineup.starters[3], ...seven.slice(1)]), [{ code: 'bench', reason: 'starter', cloneId: lineup.starters[3], benchIndex: 0 }])
  assert.deepEqual(problem([...seven, academy.id]), [{ code: 'bench-size', count: WM180.bench + 1 }])
  // WM-39: a fit academy clone may sit on the user's bench
  ok(s, { type: 'set-lineup', lineup: withBench(lineup, [academy.id, ...seven.slice(1)]) })
  assert.equal(s.world.clubs[user(s)].lineup!.bench![0], academy.id)
  ok(s, { type: 'set-lineup', lineup: withBench(lineup, seven) })
  const [hurt, banned] = [s.world.clones[seven[0]], s.world.clones[seven[1]]]
  banned.cards[divisionOf(s.world, user(s))] = { yellows: 0, bans: 1 }
  assert.deepEqual(problem(seven).filter((p) => p.code === 'bench'), [{ code: 'bench', reason: 'suspended', cloneId: banned.id, benchIndex: 1 }])
  delete banned.cards[divisionOf(s.world, user(s))]
  // a named clone injured in
  // training raises no decision; his place goes to the next of pickBench's order, the others keep theirs, and the matchday plays
  hurt.injuredFor = 2
  assert.deepEqual(pendingDecisions(s), [])
  const k = user(s), competition = divisionOf(s.world, k)
  const kept = keptLineup(s.world, s.derived, k, s.world.clubs[k].lineup!, competition)
  assert.deepEqual(kept.bench!.slice(0, 6), seven.slice(1))
  assert.ok(!kept.bench!.includes(hurt.id) && kept.bench!.length === WM180.bench)
  ok(s, { type: 'play-matchday' })
  assert.ok(!s.world.clubs[k].lineup!.bench!.includes(hurt.id) || hurt.injuredFor === 0)
}

/** CAR-041: auto-pick-lineup stores the WM-180 bench beside the eleven. */
export function car041(): void {
  const s = atMatchday('g10l')
  for (const rotation of [false, true]) {
    ok(s, { type: 'auto-pick-lineup', rotation })
    const l = s.world.clubs[user(s)].lineup!
    assert.equal(l.bench!.length, WM180.bench)
    assert.deepEqual(l.bench, pickBench(s.world, s.derived, user(s), { formation: l.formation, starters: l.starters }, divisionOf(s.world, user(s))))
  }
}

/** CAR-042: takers' lists of club clones are accepted, a goalkeeper included; unknown, other club's, duplicate and a fourth are rejected. */
export function car042(): void {
  const s = career('g10l')
  ok(s, { type: 'auto-complete-draft' })
  const mine = own(s).filter((c) => !young(s, c)), gk = mine.find((c) => c.role === 'P')!, mids = mine.filter((c) => c.role === 'M')
  const takers = { penalty: [gk.id, mids[0].id, mids[1].id], freeKick: [mids[2].id], corner: [] as CloneId[] }
  ok(s, { type: 'set-takers', takers })
  // WM-173: the lists given lead, and each is completed to 3 in the auto-pick's order
  const held = s.world.clubs[user(s)].takers!
  assert.deepEqual(held, keptTakers(s.world, s.derived, user(s), s.world.clubs[user(s)].lineup!, takers))
  assert.deepEqual(held.penalty, takers.penalty)
  assert.deepEqual(held.freeKick[0], mids[2].id)
  for (const list of Object.values(held)) assert.equal(list.length, WM173.list)
  // the lineup view carries the three lists in order, each clone with his name
  const view = runQuery(s, { type: 'lineup' }) as LineupView
  assert.deepEqual(view.takers.map((l) => [l.kind, l.clones.map((c) => c.cloneId)]), [['penalty', held.penalty], ['freeKick', held.freeKick], ['corner', held.corner]])
  assertViewShape(view)
  const rival = Object.values(s.world.clones).find((c) => c.clubId !== null && c.clubId !== user(s))!
  const bad = (t: object, cloneId?: number) => {
    const r = refused(s, { type: 'set-takers', takers: { ...takers, ...t } }, 'takers-invalid')
    assert.equal(r.cloneId, cloneId)
  }
  bad({ corner: [999999] }, 999999)
  bad({ corner: [rival.id] }, rival.id)
  bad({ freeKick: [mids[2].id, mids[3].id, mids[2].id] }, mids[2].id)
  bad({ corner: [mids[0].id, mids[1].id, mids[2].id, mids[3].id].slice(0, WM173.list + 1) })
  bad({ corner: 'all' })
  // a clone that leaves the club leaves the lists
  ok(s, { type: 'release-clone', cloneId: mids[1].id })
  const after = s.world.clubs[user(s)].takers!.penalty
  assert.deepEqual(after.slice(0, 2), [gk.id, mids[0].id])
  assert.equal(after.length, WM173.list)
  assert.ok(!after.includes(mids[1].id), 'a clone who left the club leaves the lists; the next best takes his place')
  assert.deepEqual((runQuery(s, { type: 'lineup' }) as LineupView).takers[0].clones.map((c) => c.cloneId), after)
}

// The user's club at matchday 1 with every clone but `keep` injured: `keep` available, academy included (WM-185).
function shortClub(seed: string, keep: number): Session {
  const s = atMatchday(seed)
  own(s).forEach((c, i) => { if (i >= keep) c.injuredFor = 3 })
  assert.equal(available(s.world, user(s), 0).length, keep)
  return s
}

/** CAR-043: a user's club short of 11 signs: a free agent of the missing role at no fee; another is rejected; the auto answer signs WM-185's. */
export function car043(): void {
  const s = shortClub('g10l', 10)
  const role = emergencyRole(available(s.world, user(s), 0))
  assert.deepEqual(pendingDecisions(s), [{ kind: 'squad-short', role, short: 1 }])
  refused(s, { type: 'play-matchday' }, 'squad-short')
  refused(s, { type: 'open-match' }, 'squad-short')
  const rival = Object.values(s.world.clones).find((c) => c.clubId !== null && c.clubId !== user(s))!
  refused(s, { type: 'sign-emergency', cloneId: rival.id }, 'not-a-free-agent')
  refused(s, { type: 'sign-emergency', cloneId: 999999 }, 'not-a-free-agent')
  const free = freeAgents(s.world)
  refused(s, { type: 'sign-emergency', cloneId: free.find((c) => c.role !== role)!.id }, 'not-missing-role')
  // the auto answer signs WM-185's choice
  const t = copyOf(s)
  const choice = emergencyChoice(t.world, t.derived, user(t), role)!
  ok(t, { type: 'auto-sign-emergency' })
  assert.equal(t.world.clones[choice.id].clubId, user(t))
  refused(t, { type: 'auto-sign-emergency' }, 'wrong-phase')
  const pick = free.filter((c) => c.role === role).at(-1)!, wage = demand(s.world, s.derived, pick.id).wageK
  const budget = s.world.clubs[user(s)].finance.budgetK
  ok(s, { type: 'sign-emergency', cloneId: pick.id })
  assert.equal(pick.clubId, user(s))
  assert.equal(pick.contract!.wageK, wage)
  assert.equal(s.world.clubs[user(s)].finance.budgetK, budget, 'no fee')
  assert.deepEqual(pendingDecisions(s), [])
  ok(s, { type: 'play-matchday' })
}

/**
 * CAR-044: with its market blocked (budget below 0) the user's club short of 11 raises no decision and promotes a new academy clone of
 * WM-185's role, aged 15, at the matchday; under the harness (WM-114) it signs WM-185's free agent instead.
 */
export function car044(): void {
  const s = shortClub('g10l', 9)
  s.world.clubs[user(s)].finance.budgetK = -1
  const role = emergencyRole(available(s.world, user(s), 0)), before = new Set(own(s).map((c) => c.id))
  const free = new Set(freeAgents(s.world).map((c) => c.id))
  assert.deepEqual(pendingDecisions(s), [])
  const h = copyOf(s, { harness: { userAi: true } })
  ok(s, { type: 'play-matchday' })
  const came = Object.values(s.world.clones).filter((c) => c.clubId === user(s) && !before.has(c.id) && c.birthSeason === s.world.season - WM39.to)
  assert.equal(came.length, 2)
  assert.equal(came[0].role, role)
  for (const c of came) {
    assert.ok(!free.has(c.id), 'a new clone, no free agent')
    assert.equal(c.contract!.academy, true)
    assert.ok(c.shirt !== null)
  }
  ok(h, { type: 'play-matchday' })
  const signed = Object.values(h.world.clones).filter((c) => c.clubId === user(h) && free.has(c.id))
  assert.equal(signed.length, 2, 'the harness signs WM-185 free agents')
}

/** MAT-050: a set piece goes to the first listed clone on the pitch, a goalkeeper included; with none on, to WM-173's fallback. */
export function mat050(): void {
  const s = atMatchday('g10l')
  ok(s, { type: 'auto-pick-lineup', rotation: false })
  const l = s.world.clubs[user(s)].lineup!
  ok(s, { type: 'set-takers', takers: { penalty: [l.bench![0], l.starters[0], l.starters[9]], freeKick: [l.starters[7]], corner: l.bench!.slice(1, 4) } })
  ok(s, { type: 'open-match' })
  const m = s.match!.f.m, S = m.sides[s.match!.f.side]
  assert.equal(S.xi[taker(m, S, 'penalty')]!.id, l.starters[0], 'the goalkeeper, the first listed on the pitch')
  assert.equal(S.xi[taker(m, S, 'freeKickShot')]!.id, l.starters[7])
  assert.equal(S.xi[taker(m, S, 'freeKickCross')]!.id, l.starters[7])
  // none of the corner list on the pitch: the fallback, as for a side with no lists, never the goalkeeper
  for (let k = 0; k < 20; k++) {
    m.wrng = stream('mat-050', k)   // WM-210's stream of who takes a set piece by class
    const listed = taker(m, S, 'corner')
    const was = S.takers
    S.takers = undefined
    m.wrng = stream('mat-050', k)
    assert.equal(listed, taker(m, S, 'corner'))
    S.takers = was
    assert.notEqual(S.xi[listed]!.slot, 'GK')
  }
}

/** MAT-051: the user's side takes its named bench to the match and substitutes only from it (WM-161, WM-180). */
export function mat051(): void {
  const s = atMatchday('g10l')
  const { lineup, others } = squad(s)
  const auto = s.world.clubs[user(s)].lineup!.bench!
  const named = others.filter((c) => c.injuredFor === 0).slice(-WM180.bench).map((c) => c.id)
  assert.notDeepEqual(named, auto, 'a bench the AI rule would not name')
  ok(s, { type: 'set-lineup', lineup: withBench(lineup, named) })
  ok(s, { type: 'open-match' })
  const f = s.match!.f, m = f.m, S = m.sides[f.side]
  assert.deepEqual((f.side === 0 ? m.ctx.home : m.ctx.away).bench, named)
  assert.deepEqual(S.bench, named)
  for (const sd of m.sides) for (const a of sd.xi) if (a) { a.nc = 0; a.cm = 0; a.foulMult = 0 }   // no stop of its own before minute 10
  ok(s, { type: 'advance-match', toMinute: 10 })
  ok(s, { type: 'stop-match' })
  const off = S.xi[5]!.id
  const outsider = auto.find((id) => !named.includes(id))!
  refused(s, { type: 'substitute', outId: off, inId: outsider }, 'substitution-invalid')
  ok(s, { type: 'substitute', outId: off, inId: named[2] })
  ok(s, { type: 'finish-match' })
  const r = s.world.seasonState.divisions[0].results.find((x) => x && x.substitutions.some((u) => u.inId === named[2]))!
  const side = r.lineups.home.starters.includes(lineup.starters[0]) ? 'home' : 'away'
  for (const u of r.substitutions) if (u.side === side) assert.ok(named.includes(u.inId), 'every change from the named bench')
}
