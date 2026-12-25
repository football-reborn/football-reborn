// WM-237: a clone's nationality is his DNA's, the pack person's `nationality`, for a drafted clone and a youth prospect
// alike; the clone card carries it, and null for a DNA the pack lacks (DEC-12).
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { addClone, buildPackIndex, createCareer, runQuery, type CloneCardView, type DnaId } from '../src/index.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const CODES = ['ITA', 'BRA', 'ARG', 'GER', 'NED']
const base = syntheticRuntimePack()
const pack = buildPackIndex({ ...base, people: base.people.map((p, i) => ({ ...p, nationality: CODES[i % CODES.length] })) }, 'synthetic-nations')

test('WM-237: every clone card carries the nationality of his DNA, a youth prospect included', () => {
  const s = createCareer(pack, { seed: 'g15f-nation', userClubId: pack.league.clubIds[0], ...testUser(pack) })
  assert.ok(!('error' in s))
  const prospect = addClone(s.world, pack, pack.dnaById.get(pack.dnaIds[0])!, 14)
  const clones = Object.values(s.world.clones)
  assert.ok(clones.length > 100)
  const seen = new Set<string>()
  for (const c of clones) {
    const card = runQuery(s, { type: 'clone', cloneId: c.id }) as CloneCardView
    assert.equal(card.nationality, pack.personById.get(c.dnaId)!.nationality, `clone ${c.id}`)
    seen.add(card.nationality!)
  }
  assert.deepEqual([...seen].sort(), [...CODES].sort())
  assert.equal((runQuery(s, { type: 'clone', cloneId: prospect.id }) as CloneCardView).nationality, pack.personById.get(prospect.dnaId)!.nationality)
})

test('WM-237: a clone whose DNA the pack lacks carries no nationality (DEC-12)', () => {
  const own = buildPackIndex({ ...base, people: base.people.map((p) => ({ ...p })) }, 'synthetic-missing')
  const s = createCareer(own, { seed: 'g15f-missing', userClubId: own.league.clubIds[0], ...testUser(own) })
  assert.ok(!('error' in s))
  const c = Object.values(s.world.clones)[0]
  const byId = own.personById as Map<DnaId, unknown>
  byId.delete(c.dnaId)
  assert.equal((runQuery(s, { type: 'clone', cloneId: c.id }) as CloneCardView).nationality, null)
})
