// Rows of WM-24, WM-173, WM-194: the formation is the user's Tactics choice, the auto-pick fills it and never changes it,
// and the captains are an ordered list. Run by formation.test.ts and by specs/adapters/{career,match-user}.ts.
import assert from 'node:assert/strict'

import {
  ATTR_INDEX, WM18, WM194, applyCommand, buildPackIndex, carryLineup, createCareer, divisionOf, formationLineup, pickBench,
  validateLineup, worldHash,
  type CloneId, type Command, type FormationId, type Lineup, type Session,
} from '../src/index.ts'
import * as C from '../src/chain.ts'
import { WM173, WM180 } from '../src/constants.ts'
import { fillLineup } from '../src/lineup.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const career = (seed: string): Session => createCareer(pack, { seed, userClubId: pack.league.clubIds[2], ...testUser(pack) }) as Session
function ok(s: Session, cmd: Command) {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
}
function refused(s: Session, cmd: unknown, code: string) {
  const before = [worldHash(s.world), s.journal.length, s.version]
  const r = applyCommand(s, cmd as Command)
  assert.ok(!r.ok, `accepted: ${JSON.stringify(cmd)}`)
  assert.equal(r.rejection.code, code, JSON.stringify(r.rejection))
  assert.deepEqual([worldHash(s.world), s.journal.length, s.version], before)
  return r.rejection
}
const user = (s: Session) => s.world.userClubId!
const stored = (s: Session) => s.world.clubs[user(s)].lineup!
function inSummer(seed: string): Session {
  const s = career(seed)
  ok(s, { type: 'auto-complete-draft' })
  return s
}

/**
 * CAR-045: set-formation carries the eleven onto the new formation's slots: every starter stays, each whose slot the new formation
 * has keeps it, the others take the nearest free slot; captains and bench unchanged; with no eleven set it auto-picks in that formation.
 */
export function car045(): void {
  const s = inSummer('g15e-formation')
  ok(s, { type: 'set-formation', formation: '4-4-2' })   // no eleven yet: the auto-pick fills 4-4-2
  const first = stored(s)
  assert.equal(first.formation, '4-4-2')
  assert.equal(first.starters.length, 11)
  assert.equal(first.captains!.length, WM194.list)
  for (const to of ['3-5-2', '4-3-3', '5-3-2', '4-2-3-1', '4-4-2'] as FormationId[]) {
    const before = stored(s)
    ok(s, { type: 'set-formation', formation: to })
    const after = stored(s)
    assert.equal(after.formation, to)
    assert.deepEqual([...after.starters].sort((a, b) => a - b), [...before.starters].sort((a, b) => a - b), `${before.formation} → ${to}: the same eleven`)
    assert.deepEqual(after.captains, before.captains)
    assert.deepEqual(after.bench, before.bench)
    const from = WM18.formations[before.formation], slots = WM18.formations[to]
    // a starter whose slot type the new formation has keeps it, as many as that type has places
    for (const slot of new Set(from)) {
      const kept = before.starters.filter((_, i) => from[i] === slot), places = slots.filter((x) => x === slot).length
      const now = after.starters.filter((_, i) => slots[i] === slot)
      assert.deepEqual(now.slice(0, Math.min(places, kept.length)), kept.slice(0, Math.min(places, kept.length)), `${slot} kept`)
    }
  }
  // the goalkeeper stays in goal through every change
  assert.equal(stored(s).starters[0], first.starters[0])
  // the pure rule: an out-of-role placement is kept, never re-picked
  const l: Lineup = { formation: '4-4-2', starters: first.starters }
  assert.deepEqual(carryLineup(carryLineup(l, '4-4-2'), '4-4-2'), l)
  refused(s, { type: 'set-formation', formation: '6-3-1' }, 'lineup-invalid')
  refused(s, { type: 'set-formation' }, 'lineup-invalid')
}

/**
 * CAR-046: auto-pick-lineup keeps the formation the user holds, fills its eleven by WM-24 and the WM-180 bench, keeps the
 * held captains by place while they start and leaves the takers' lists as they were; a listed captain twice, outside the
 * eleven or a fourth is a captain problem.
 */
export function car046(): void {
  const s = inSummer('g15e-auto')
  const k0 = user(s), takers = structuredClone(s.world.clubs[k0].takers!)
  ok(s, { type: 'auto-pick-lineup', rotation: false })
  for (const f of ['3-4-3', '5-3-2', '4-1-2-1-2'] as FormationId[]) {
    ok(s, { type: 'set-formation', formation: f })
    for (const rotation of [false, true]) {
      const before = structuredClone(stored(s)), places = s.world.clubs[k0].captainPlaces ?? before.captains ?? []
      ok(s, { type: 'auto-pick-lineup', rotation })
      const l = stored(s), k = user(s), competition = divisionOf(s.world, k)
      assert.equal(l.formation, f, 'the auto-pick never changes the formation')
      const want = formationLineup(s.world, s.derived, k, f, { rotation, competition, manager: null })
      assert.equal(l.starters.length, 11)
      if (!rotation) assert.deepEqual(new Set(l.starters).size, 11)
      assert.deepEqual(l.bench, pickBench(s.world, s.derived, k, { formation: f, starters: l.starters }, competition))
      assert.equal(l.captains!.length, WM194.list)
      assert.equal(new Set(l.captains).size, WM194.list, 'captains listed once')
      for (const id of l.captains!) assert.ok(l.starters.includes(id), 'captains start')
      for (let i = 0; i < WM194.list; i++) {
        const id = places[i]
        if (id !== undefined && l.starters.includes(id)) assert.equal(l.captains![i], id, `captain ${i} keeps his place`)
      }
      assert.deepEqual(s.world.clubs[k].takers, takers, 'the takers stay as they were')
      assert.equal(want.formation, f)
    }
  }
  const l = stored(s)
  for (const list of Object.values(s.world.clubs[user(s)].takers!)) {
    assert.equal(list.length, 3)
    assert.ok(list.every((id: CloneId) => s.world.clones[id]?.clubId === user(s)), 'clones of the club')
  }
  // the captains' list: starters, listed once, 3 at most
  const out = Object.values(s.world.clones).find((c) => c.clubId === user(s) && !l.starters.includes(c.id))!.id
  const [a, b, c, d] = l.starters.slice(1, 5)
  assert.deepEqual(validateLineup(s.world, user(s), { ...l, captains: [a, b, c] }, divisionOf(s.world, user(s))), [])
  assert.deepEqual(validateLineup(s.world, user(s), { ...l, captains: [a, a, c] }, divisionOf(s.world, user(s))), [{ code: 'captain', cloneId: a }])
  assert.deepEqual(validateLineup(s.world, user(s), { ...l, captains: [a, out] }, divisionOf(s.world, user(s))), [{ code: 'captain', cloneId: out }])
  assert.deepEqual(validateLineup(s.world, user(s), { ...l, captains: [a, b, c, d] }, divisionOf(s.world, user(s))), [{ code: 'captain', cloneId: d }])
  ok(s, { type: 'set-lineup', lineup: { ...l, captains: [c, b, a] } })
  assert.deepEqual(stored(s).captains, [c, b, a])
}

/**
 * MAT-119: the user's side plays with the first of its listed captains; when he leaves, the next listed one on the pitch takes the
 * armband, and with none of them left the best leader on the pitch (WM-194).
 */
export function mat119(): void {
  const s = inSummer('g15e-captains')
  ok(s, { type: 'auto-pick-lineup', rotation: false })
  const w = s.world, d = s.derived, k = user(s), l = stored(s)
  const rival = pack.league.clubIds.find((x) => x !== k)!
  const away = formationLineup(w, d, rival, '4-4-2', { rotation: false })
  // the list puts the weakest leaders first, so the list, not the leadership, decides
  const lead = (id: CloneId) => d.clones.get(id)!.current[ATTR_INDEX.leadership]
  const caps = [...l.starters.slice(1)].sort((x, y) => lead(x) - lead(y) || x - y).slice(0, 3)
  const home: Lineup = { ...l, captains: caps }
  const means = C.chainMeans(d, [home, away])
  const m = C.openMatch({
    seed: w.seed, season: w.season, fixture: { index: 0, matchday: 1, homeId: k, awayId: rival }, competition: 0, neutral: false, big: false,
    means, derived: d, world: w,
    home: { lineup: home, bench: [...l.bench!], tactics: w.clubs[k].tactics, ai: false },
    away: { lineup: away, bench: C.pickBench(w, d, rival, away, 0), tactics: w.clubs[k].tactics, ai: true },
  })
  const H = m.sides[0], at = (id: CloneId) => H.xi.findIndex((x) => x?.id === id)
  assert.equal(H.xi[H.cap]!.id, caps[0], 'the first listed captain at kick-off')
  C.substitute(m, 0, at(caps[0]), H.bench[0], 'sub')
  assert.equal(H.xi[H.cap]!.id, caps[1], 'the second takes over')
  C.substitute(m, 0, at(caps[2]), null, 'red')   // the third leaves first: the second keeps the armband
  assert.equal(H.xi[H.cap]!.id, caps[1])
  C.substitute(m, 0, at(caps[1]), null, 'red')   // none of the list left: the best leader on the pitch
  assert.equal(H.cap, C.bestLeader(d, H.xi.map((x) => x?.id ?? null)))
}

/**
 * CAR-047: the user's eleven, bench, captains and takers' lists are always full: the draft's end leaves the
 * auto-pick's lineup; a starter released or injured gives his slot to fillLineup's choice and the others keep theirs.
 */
export function car047(): void {
  const s = inSummer('g15e-full')
  const full = (l: Lineup) => {
    assert.equal(l.starters.length, 11)
    assert.equal(new Set(l.starters).size, 11)
    assert.equal(l.bench!.length, WM180.bench)
    assert.equal(l.captains!.length, WM194.list)
    for (const list of Object.values(s.world.clubs[user(s)].takers!)) assert.equal(list.length, WM173.list)
    assert.deepEqual(validateLineup(s.world, user(s), l, divisionOf(s.world, user(s))), [])
  }
  full(stored(s))   // a new career starts from the auto-pick
  ok(s, { type: 'set-formation', formation: '3-5-2' })
  const k = user(s), competition = divisionOf(s.world, k)
  // a starter released: his slot goes to the best fit clone there, the rest stay where they were
  const before = stored(s), gone = before.starters[4]
  ok(s, { type: 'release-clone', cloneId: gone })
  const want = fillLineup(s.world, s.derived, k, before, competition)
  const after = stored(s)
  assert.equal(after.formation, '3-5-2')
  assert.ok(!after.starters.includes(gone))
  assert.deepEqual(after.starters.filter((_, i) => i !== 4), before.starters.filter((_, i) => i !== 4))
  assert.equal(after.starters[4], want.starters[4])
  full(after)
  // a starter injured: the next command finds his slot filled
  s.world.clones[after.starters[7]].injuredFor = 3
  ok(s, { type: 'set-tactics', tactics: s.world.clubs[k].tactics })
  assert.notEqual(stored(s).starters[7], after.starters[7])
  full(stored(s))
}
