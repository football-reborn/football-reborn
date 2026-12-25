// what a club's manager brings (WM-227…WM-230): his formation, the terms the AI reads at an AI club, and the neutral
// values at the user's club and at a club with no manager (DEC-78).
import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  FORMATION_IDS, WM228, WM229, eraFormations, knownFormations, WM230, WM75, applyCommand, buildPackIndex, coachFormation, coachFormations, coachStyle, coachTerm, createCareer, managersOf, managerTerms, youthBonus,
  type CoachId, type Session,
} from '../src/index.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')

function drafted(seed: string): Session {
  const s = createCareer(pack, { seed, userClubId: pack.league.clubIds[0], ...testUser(pack) }) as Session
  const r = applyCommand(s, { type: 'auto-complete-draft' })
  assert.ok(r.ok)
  return s
}

test('the terms read a manager: the youth bonus scales with developing, the coach term with the formation and motivating', () => {
  assert.deepEqual([...knownFormations({ formations: ['3-4-3', '4-4-2'], develop: 0, motivate: 0 })], ['3-4-3', '4-4-2'])
  assert.deepEqual([...knownFormations(null)], FORMATION_IDS.slice(0, 6))
  assert.deepEqual([...WM228.unmanaged], FORMATION_IDS.slice(0, 6))
  const m = { formations: ['4-3-3'] as const, develop: 1.5, motivate: -0.5 }
  assert.equal(youthBonus(m), WM75.bonus * (1 + WM230.perZ * 1.5))
  assert.equal(youthBonus({ ...m, develop: 3 }), WM75.bonus * WM230.maxFactor)
  assert.equal(youthBonus({ ...m, develop: -3 }), 0)
  assert.equal(coachTerm(m, '4-3-3'), WM229.knowledge + WM229.motivate * -0.5)
  assert.equal(coachTerm(m, '4-4-2'), WM229.motivate * -0.5)
  const several = { ...m, formations: ['4-3-3', '4-4-2'] as const }   // DEC-82: 2/3 of the bonus on the preferred, 1/2 on each other
  assert.equal(coachTerm(several, '4-3-3'), WM229.preferred + WM229.motivate * -0.5)
  assert.equal(coachTerm(several, '4-4-2'), WM229.other + WM229.motivate * -0.5)
  assert.equal(coachTerm(several, '3-5-2'), WM229.motivate * -0.5)
  assert.equal(coachTerm(null, '4-4-2'), 0)
  assert.equal(youthBonus(null), WM75.bonus)
})

test('every AI club of the fixture has a manager with his formation and his pack attributes; the user club reads his manager with his legend\'s values (WM-233) and an empty bench none', () => {
  const s = drafted('coach-terms')
  const managers = managersOf(s.world, s.pack)
  for (const c of Object.values(s.world.coaches!)) {
    const m = managers(c.clubId!)!
    const profile = pack.coachByPerson.get(c.dnaId)!
    assert.deepEqual(m, { formations: coachFormations(s.world, s.pack, c.id), develop: profile.develop, motivate: profile.motivate, ...coachStyle(profile) })
    assert.ok(m.style, 'an AI manager plays his style (WM-234)')
    if (profile.formation) assert.equal(m.formations[0], profile.formation, 'a stored formation is the first he knows (WM-227)')
    assert.deepEqual(managerTerms(s.world, s.pack, c.clubId!), m)
  }
  const um = s.world.userManager!
  // WM-233: the user's manager carries his legend's values
  const legend = s.pack.coachByPerson.get(um.dnaId)!
  assert.deepEqual(managers(s.world.userClubId!), { formations: um.formations, develop: legend.develop, motivate: legend.motivate, ...coachStyle(legend) })
  assert.deepEqual([um.develop, um.motivate], [legend.develop, legend.motivate], 'stored from his legend at New Career')
  const c = Object.values(s.world.coaches!)[0], k = c.clubId!
  c.clubId = null
  assert.equal(managerTerms(s.world, s.pack, k), null)
})

test('WM-227 eras: the formations a coach of each year can know', () => {
  assert.deepEqual(eraFormations(1930), ['2-3-5', '3-2-2-3', '2-3-2-3'])
  const LIBERO = ['1-3-3-3', '1-3-3-1-2', '1-2-5-2']   // careers centred 1950–1999
  assert.deepEqual(eraFormations(1949), ['2-3-5', '3-2-2-3', '2-3-2-3'])
  assert.deepEqual(eraFormations(1952), ['2-3-5', '3-2-2-3', '2-3-2-3', ...LIBERO])
  assert.deepEqual(eraFormations(1957), ['2-3-5', '3-2-2-3', '2-3-2-3', '4-2-4', ...LIBERO])
  assert.ok(eraFormations(1965).includes('4-2-4') && eraFormations(1965).includes('4-4-2') && !eraFormations(1965).includes('3-5-2'))
  assert.equal(eraFormations(1965).length, 14)
  assert.ok(!eraFormations(1980).includes('4-2-4') && !eraFormations(1980).includes('2-3-5'))
  assert.equal(eraFormations(1980).length, 13)
  assert.equal(eraFormations(1995).length, 21)
  assert.deepEqual(eraFormations(1999).slice(-3), LIBERO)
  assert.ok(!LIBERO.some((f) => eraFormations(2000).includes(f as never)))
  assert.equal(eraFormations(2000).length, 18)
  assert.deepEqual(eraFormations(undefined), eraFormations(2025))
  // every formation belongs to an era, and the eras' lists hold WM-18's formations only
  const all = new Set([1930, 1957, 1965, 1980, 1995].flatMap(eraFormations))
  assert.equal(all.size, FORMATION_IDS.length)
})

test("a coach clone keeps his formation for life, and his era's formations are drawn about equally", () => {
  const s = drafted('coach-formation')
  const counts = new Map(FORMATION_IDS.map((f) => [f, 0]))
  for (let id = 1; id <= 1200; id++) {
    if (s.world.coaches![id as CoachId]) continue
    const f = coachFormation(s.world, s.pack, id as CoachId)
    counts.set(f, counts.get(f)! + 1)
  }
  // about 1/18 each (DEC-86): bounds about four standard deviations of the binomial count around the mean
  // the synthetic pack's coaches have no dated spell: they read WM227.undated, whose era holds 18 of the 25
  const era = eraFormations(undefined)
  const n = [...counts.values()].reduce((t, x) => t + x, 0), mean = n / era.length, sd = Math.sqrt(mean * (1 - 1 / era.length))
  for (const [f, c] of counts) assert.ok(era.includes(f) ? Math.abs(c - mean) < 4 * sd : c === 0, `${[...counts]}`)
  assert.equal(coachFormation(s.world, s.pack, 7 as CoachId), coachFormation(structuredClone(s.world), s.pack, 7 as CoachId))
})
