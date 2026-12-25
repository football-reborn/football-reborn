import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  FORMATION_IDS, WM18, WM147, assignShirts, buildDerived, buildPackIndex, classicNumbers, createWorld, freeAgents, managersOf, openingLineups, setClub,
  type Clone, type ClubId, type World,
} from '../src/index.ts'
import { syntheticRuntimePack } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const squad = (w: World, k: ClubId): Clone[] => Object.values(w.clones).filter((c) => c.clubId === k).sort((a, b) => a.id - b.id)
const roleNumber = (w: World, club: ClubId, clone: Clone): number => {
  const worn = new Set(squad(w, club).filter((c) => c.id !== clone.id).map((c) => c.shirt))
  const row = (WM147.classic as Partial<Record<Clone['mainPosition'], readonly number[]>>)[clone.mainPosition] ?? []
  const n = row.find((x) => !worn.has(x))
  if (n !== undefined) return n
  let m = 12
  while (worn.has(m)) m++
  return m
}

test('assignShirts keeps every number held and gives the clones without one a number of his role in ascending id', () => {
  const w = createWorld(pack, { seed: 'sh-assign', userClubId: pack.league.clubIds[0] })
  const club = pack.league.clubIds[4]
  const [a, b, c, d] = squad(w, club)
  a.shirt = 40
  b.shirt = null
  c.shirt = null
  d.shirt = null
  const others = new Map(squad(w, club).slice(4).map((x) => [x.id, x.shirt]))
  const expected = [b, c, d].map((x) => {
    const n = roleNumber(w, club, x)
    x.shirt = n
    return n
  })
  b.shirt = null
  c.shirt = null
  d.shirt = null
  assignShirts(w)
  assert.deepEqual([a.shirt, b.shirt, c.shirt, d.shirt], [40, ...expected])
  for (const x of squad(w, club).slice(4)) assert.equal(x.shirt, others.get(x.id), `clone ${x.id}`)
})

test('assignShirts gives a number to a clone at a club and none to a clone without one', () => {
  const w = createWorld(pack, { seed: 'sh-none', userClubId: pack.league.clubIds[0] })
  for (const c of Object.values(w.clones)) c.shirt = null
  assignShirts(w)
  for (const c of Object.values(w.clones)) assert.equal(c.shirt === null, c.clubId === null, `clone ${c.id}`)
})

test('setClub outside a window drops the number and leaves a number of his role to assignShirts', () => {
  const w = createWorld(pack, { seed: 'sh-out', userClubId: pack.league.clubIds[0] })
  w.phase = { kind: 'matchday', next: 1 }
  const [from, to] = [pack.league.clubIds[1], pack.league.clubIds[2]]
  const moved = squad(w, from)[0]
  setClub(w, moved, to)
  assert.deepEqual([moved.clubId, moved.shirt], [to, null])
  const expected = roleNumber(w, to, moved)
  assignShirts(w)
  assert.equal(moved.shirt, expected)
})

test('setClub in the winter window gives an arriving free agent a number of his role', () => {
  const w = createWorld(pack, { seed: 'sh-winter', userClubId: pack.league.clubIds[0] })
  w.phase = { kind: 'winter-window', day: 3 }
  const club = pack.league.clubIds[6]
  squad(w, club).find((c) => c.shirt === 3)!.shirt = 77
  const agent = freeAgents(w)[0]
  const expected = roleNumber(w, club, agent)
  setClub(w, agent, club)
  assert.equal(agent.shirt, expected, `clone ${agent.id} takes a number of his role`)
})

test('setClub in a window gives an arriving CMF, GK and CFW numbers of their roles, not the lowest free', () => {
  const w = createWorld(pack, { seed: 'sh-role', userClubId: pack.league.clubIds[0] })
  w.phase = { kind: 'winter-window', day: 3 }
  const club = pack.league.clubIds[6]
  const agents = freeAgents(w).sort((a, b) => a.id - b.id)
  const cmf = agents.find((c) => c.mainPosition === 'CMF')!
  const gk = agents.find((c) => c.mainPosition === 'GK')!
  const cfw = agents.find((c) => c.mainPosition === 'CFW')!
  for (const n of [1, 2, 8]) setClub(w, squad(w, club).find((c) => c.shirt === n)!, null)
  assert.ok(!squad(w, club).some((c) => c.shirt === 1), '1 is free at the club')
  const cmfNumber = roleNumber(w, club, cmf)
  setClub(w, cmf, club)
  assert.equal(cmf.shirt, cmfNumber, `clone ${cmf.id} takes a number of his role, not 1`)
  assert.equal(cmf.shirt, 8, `clone ${cmf.id} takes 8`)
  const gkNumber = roleNumber(w, club, gk)
  setClub(w, gk, club)
  assert.equal(gk.shirt, gkNumber, `clone ${gk.id} takes a number of his role`)
  assert.equal(gk.shirt, 1, `clone ${gk.id} takes 1`)
  assert.ok(!squad(w, club).some((c) => c.shirt === 2), '2 is free at the club')
  const cfwNumber = roleNumber(w, club, cfw)
  setClub(w, cfw, club)
  assert.equal(cfw.shirt, cfwNumber, `clone ${cfw.id} takes a number of his role, not 2`)
  assert.ok(cfwNumber >= 12, `clone ${cfw.id} takes the lowest free number from 12`)
})

test('assignShirts without elevens gives a clone with no number a number of his role', () => {
  const w = createWorld(pack, { seed: 'sh-assign-role', userClubId: pack.league.clubIds[0] })
  const club = pack.league.clubIds[4]
  const s = squad(w, club)
  const cmf = s.find((c) => c.mainPosition === 'CMF' && c.shirt !== 1 && c.shirt !== 8)!
  s.find((c) => c.shirt === 1)!.shirt = 40
  s.find((c) => c.shirt === 8)!.shirt = 41
  cmf.shirt = null
  assignShirts(w)
  assert.equal(cmf.shirt, 8, `clone ${cmf.id} takes 8, not 1`)
})

test('classicNumbers gives every formation the numbers 1 to 11 once each, the goalkeeper 1', () => {
  for (const f of FORMATION_IDS) {
    const numbers = classicNumbers(f)
    assert.deepEqual([...numbers].sort((x, y) => x - y), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], f)
    assert.equal(numbers[WM18.formations[f].indexOf('GK')], 1, f)
  }
})

test('assignShirts with the elevens gives each starter its slot number and the rest of the club 12 upwards in ascending id', () => {
  const w = createWorld(pack, { seed: 'sh-classic', userClubId: pack.league.clubIds[0] })
  for (const c of Object.values(w.clones)) c.shirt = null
  const { lineups } = openingLineups(w, buildDerived(w))
  assignShirts(w, lineups)
  for (const club of pack.league.clubIds) {
    const eleven = lineups[club]
    const numbers = classicNumbers(eleven.formation)
    eleven.starters.forEach((id, i) => assert.equal(w.clones[id].shirt, numbers[i], `club ${club} slot ${i}`))
    const rest = squad(w, club).filter((c) => !eleven.starters.includes(c.id))
    assert.deepEqual(rest.map((c) => c.shirt), rest.map((_, i) => 12 + i), `club ${club}`)
  }
})

test('createWorld numbers each club as the elevens openingLineups picks at the end of the draft, with its manager (WM-228)', () => {
  const w = createWorld(pack, { seed: 'sh-world', userClubId: pack.league.clubIds[0] })
  const { lineups } = openingLineups(w, buildDerived(w), undefined, undefined, managersOf(w, pack))
  for (const club of pack.league.clubIds) {
    const numbers = classicNumbers(lineups[club].formation)
    assert.deepEqual(lineups[club].starters.map((id) => w.clones[id].shirt), numbers, `club ${club}`)
  }
})
