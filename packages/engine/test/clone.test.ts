import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  ATTRS, WM2, WM8, buildPackIndex, createClone, declineMultOf, fitnessZ, nameClone, professionalismZ, seedWorld,
  type CloneId, type CloneName, type DnaId, type RuntimePlayer,
} from '../src/index.ts'
import { coachNameView, nameView } from '../src/views.ts'
import { syntheticRuntimePack } from './synthetic-pack.ts'

const pack = syntheticRuntimePack()
const index = buildPackIndex(pack, 'synthetic')
const dna = pack.players.find((p) => p.otherPositions.length > 0)!
const name: CloneName = { firstName: 'Zinedine', dnaCode: 'BGG', generation: 2 }

test('a clone copies role, positions and foot from its DNA, with proficiency as a numeric level', () => {
  const c = createClone(dna, { id: 3 as CloneId, birthSeason: -20, clubId: null, seed: 's', name })
  assert.equal(c.dnaId, dna.person)
  assert.equal(c.role, dna.role)
  assert.equal(c.mainPosition, dna.mainPosition)
  assert.equal(c.foot, dna.footedness)
  assert.deepEqual(c.otherPositions, dna.otherPositions.map((o) => ({ slot: o.slot, level: o.proficiency })))
  assert.equal(c.potential.length, ATTRS.length)
  assert.equal(c.birthSeason, -20)
  assert.equal(c.clubId, null)
  assert.equal(c.contract, null)
})

test('a new clone keeps the name it is given and holds no shirt, season row or trophy', () => {
  const c = createClone(dna, { id: 4 as CloneId, birthSeason: -20, clubId: null, seed: 's', name })
  assert.deepEqual(c.name, name)
  assert.equal(c.shirt, null)
  assert.deepEqual([c.seasons, c.trophies], [[], []])
})

test('a new clone has form 0, no last rating and no card count or suspension (WM-158, WM-160, WM-179)', () => {
  const c = createClone(dna, { id: 5 as CloneId, birthSeason: -20, clubId: null, seed: 's', name })
  assert.deepEqual([c.form, c.lastRatings, c.cards], [0, [], {}])
})

for (const [given, first] of [['José Luis', 'José'], ['Jean-Ismael', 'Jean-Ismael'], ['Karl-Günter Otto', 'Karl-Günter'], ['Zelé', 'Zelé'], ['El Karim Moussou', 'El Karim'], ['El Tarik', 'El Tarik'], ['El', 'El'], ['Elías José', 'Elías']] as const) {
  test(`a clone drawing the legend first name "${given}" takes "${first}"`, () => {
    const one = buildPackIndex({ ...pack, people: pack.people.map((p) => ({ ...p, firstName: given })) }, 'one-first-name')
    const world = seedWorld(one, { seed: 'first-word', userClubId: one.league.clubIds[0] })
    assert.equal(nameClone(world, one, dna, 1 as CloneId).firstName, first)
  })
}

test("the legend's prime age and career end set the two shifts of its clone (WM-188, WM-189)", () => {
  const make = (d: RuntimePlayer, birthYear?: number) => createClone(d, { id: 6 as CloneId, birthSeason: -20, clubId: null, seed: 's', name, birthYear })
  assert.equal(make({ ...dna, primeYear: 1999 }, 1970).primeShift, 1.5)
  assert.equal(make({ ...dna, primeYear: 1992 }, 1970).primeShift, -2)
  assert.ok(Math.abs(make({ ...dna, role: 'M', careerEnd: 2010 }, 1970).longevityShift - 2.15) < 1e-12)
  assert.equal(make({ ...dna, role: 'P', careerEnd: 2005 }, 1970).longevityShift, -1.5)
  assert.equal(make({ ...dna, role: 'F', careerEnd: 1995 }, 1970).longevityShift, -3)
  assert.equal(make({ ...dna, role: 'F', careerEnd: 2026, playing: true }, 1995).longevityShift, 0)
  assert.ok(Math.abs(make({ ...dna, role: 'F', careerEnd: 2026, playing: true }, 1987).longevityShift - 1.65) < 1e-12)
  const plain = make({ ...dna, primeYear: 2003, careerEnd: 2015 })
  assert.deepEqual([plain.primeShift, plain.longevityShift], [0, 0])
})

test("a clone reads the intangibles on the clones' scale: at the DNA means × the mean fidelity, z is 0", () => {
  const fMean = (WM2.min + WM2.mode + WM2.max) / 3
  const potential = new Uint8Array(ATTRS.length)
  potential[ATTRS.indexOf('naturalFitness')] = Math.round(fMean * WM8.nfMean)
  potential[ATTRS.indexOf('professionalism')] = Math.round(fMean * WM8.profMean)
  assert.ok(Math.abs(fitnessZ(potential)) < 0.02 && Math.abs(professionalismZ(potential)) < 0.02)
  assert.ok(Math.abs(declineMultOf(potential) - 1) < 0.01)
  potential[ATTRS.indexOf('naturalFitness')] = 250
  potential[ATTRS.indexOf('professionalism')] = 250
  assert.equal(declineMultOf(potential), WM8.min)
  potential[ATTRS.indexOf('naturalFitness')] = 60
  potential[ATTRS.indexOf('professionalism')] = 60
  assert.equal(declineMultOf(potential), WM8.max)
})

test('createClone throws on a DNA without one of its sub-attributes', () => {
  const broken = { ...dna } as Record<string, unknown>
  delete broken.finishing
  assert.throws(() => createClone(broken as RuntimePlayer, { id: 1 as CloneId, birthSeason: 1, clubId: null, seed: 's', name }), /finishing/)
})

test('the pack index lists every DNA and the DNA of each role in ascending person id, and the league clubs in ascending id', () => {
  for (const ids of Object.values(index.dnaIdsByRole)) {
    assert.ok(ids.length > 0)
    assert.deepEqual([...ids], [...ids].sort((a, b) => a - b))
  }
  assert.equal(index.league.clubIds.length, 20)
  assert.deepEqual([...index.league.clubIds], [...index.league.clubIds].sort((a, b) => a - b))
  assert.deepEqual([...index.dnaIds], pack.players.map((p) => p.person).sort((a, b) => a - b))
  assert.equal(index.dnaById.get(dna.person as DnaId), dna)
  assert.equal(index.personById.get(dna.person as DnaId)?.id, dna.person)
  assert.equal(index.fingerprint, 'synthetic')
})

test('a legend whose surname opens with a particle gives his clones a DNA name that keeps it, and the clone his code', () => {
  // A made-up legend, "Marco Di Rocco", known as "Di Rocco": the name switch shows "Di Rocco", never "Rocco".
  const diRocco = buildPackIndex({ ...pack, people: pack.people.map((p) => (p.id === dna.person ? { ...p, knownAs: 'Di Rocco', firstName: 'Marco', lastName: 'Di Rocco', dnaCode: 'DRC' } : p)) }, 'di-rocco')
  const world = seedWorld(diRocco, { seed: 'particle', userClubId: diRocco.league.clubIds[0] })
  const cloneName = nameClone(world, diRocco, dna, 1 as CloneId)
  assert.equal(cloneName.dnaCode, 'DRC')
  const view = nameView(diRocco, cloneName, dna.person as DnaId)
  assert.equal(view.dnaName, 'Di Rocco')
  assert.equal(nameView(diRocco, cloneName, null).dnaName, 'Di Rocco', 'found by its code too')
})

test('a coach\'s name view carries no prime year, a clone\'s does', () => {
  const diRocco = buildPackIndex({ ...pack, people: pack.people.map((p) => (p.id === dna.person ? { ...p, knownAs: 'Di Rocco', firstName: 'Marco', lastName: 'Di Rocco', dnaCode: 'DRC' } : p)) }, 'di-rocco')
  const world = seedWorld(diRocco, { seed: 'particle', userClubId: diRocco.league.clubIds[0] })
  const cloneName = nameClone(world, diRocco, dna, 1 as CloneId)
  const clone = nameView(diRocco, cloneName, dna.person as DnaId)
  const coach = coachNameView(diRocco, cloneName, dna.person as DnaId)
  assert.notEqual(clone.dnaPrimeYear, null)
  assert.equal(clone.dnaPrimeYear, dna.primeYear)
  assert.equal(coach.dnaPrimeYear, null)
  assert.equal(coach.dnaName, clone.dnaName)
})
