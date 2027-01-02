// assertViewShape's failures (runtime-design §10.2) on hand-made views, and the allow-list's own consistency.
// The views of a played career are checked by specs/views.tsv (VIS-001…VIS-017).
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { ATTRS, CATEGORY_OF, FORBIDDEN_KEYS, VIEW_KEYS, assertViewShape } from '../src/index.ts'

const name = { firstName: 'Zinedine', dnaCode: 'BGG', generation: 1, dnaName: 'Synthetic 7', dnaPrimeYear: 1998 }
const categories = ['technical', 'physical', 'mental', 'tactical', 'goalkeeping'].map((category) => ({ category, stars: 3.5 }))
const row = {
  kind: 'clone-row', cloneId: 4, name, shirt: 10, role: 'M', age: 24, mainPosition: 'CMF', categories, injuredFor: 0, academy: false, clubId: 101,
  marketValueK: 1200, wageK: 12, contractEnd: 3, listed: false, askingK: null, condition: 96, suspendedFor: 0,
}
const card = {
  kind: 'clone-card', row, subAttributes: [{ key: 'passing', stars: 4 }], popularity: 2.5, proficiency: [{ slot: 'CMF', level: 4, learned: null }],
  season: { starts: 2, goals: 1, averageRating: 6.5, won: 1, drawn: 1, lost: 0, clubs: [] }, career: { starts: 32, goals: 5, averageRating: 6.8 },
  seasons: [{ season: 1, clubId: 101, starts: 30, goals: 4, averageRating: 6.8, clubs: [] }], dnaId: 7, look: 123456, nationality: 'ITA', renewal: null, release: null, signing: null, listing: null,
  pending: null, talks: null, preContract: null, preContractBlock: null, renewalBlock: null, transfers: [{ season: 1, window: 'summer', day: 3, fromClubId: 100, toClubId: 101, feeK: 1200 }],
}

test('a well-formed row, card and event pass', () => {
  assertViewShape(row)
  assertViewShape(card)
  assertViewShape({ type: 'stars-changed', cloneId: 4, clubId: null, category: 'technical', from: 3, to: 3.5 })
  assertViewShape({ kind: 'query-rejected', code: 'unknown-query' })
})

test('an unknown kind, a missing key or an extra key fails', () => {
  assert.throws(() => assertViewShape({ kind: 'clone-sheet' }), /unknown kind/)
  assert.throws(() => assertViewShape({ type: 'goal-scored', cloneId: 4 }), /unknown kind/)
  assert.throws(() => assertViewShape([row]), /not an object/)
  const { listed: _, ...missing } = row
  assert.throws(() => assertViewShape(missing), /listed: missing/)
  assert.throws(() => assertViewShape({ ...row, nickname: 'Rocky' }), /nickname: not a key/)
  assert.throws(() => assertViewShape({ ...card, row: { ...row, name: { ...name, lastName: 'Di Rocco' } } }), /lastName: not a key/)
})

test('a forbidden key fails at any depth, an Intangible included', () => {
  for (const key of FORBIDDEN_KEYS) {
    assert.throws(() => assertViewShape({ ...row, [key]: 1 }), new RegExp(`${key}: forbidden key`))
    assert.throws(() => assertViewShape({ ...row, categories: [{ ...categories[0], [key]: 1 }, ...categories.slice(1)] }), new RegExp(key))
  }
  for (const a of ATTRS.filter((x) => CATEGORY_OF[x] === 'intangibles')) assert.ok(FORBIDDEN_KEYS.includes(a), a)
})

test('a stars field off the half-step grid fails', () => {
  for (const stars of [0, 0.25, 3.3, 7.5, -1, '3']) {
    assert.throws(() => assertViewShape({ ...row, categories: [{ ...categories[0], stars }, ...categories.slice(1)] }), /half-step/, String(stars))
  }
  assert.throws(() => assertViewShape({ type: 'stars-changed', cloneId: 4, clubId: null, category: 'technical', from: 3, to: 140 }), /half-step/)
})

test('no stature and no projected range on any card or row, ratings only in a match and a season (DEC-88, P3)', () => {
  assert.throws(() => assertViewShape({ ...card, statureScore: 6.5 }), /statureScore: forbidden key/)
  assert.throws(() => assertViewShape({ ...card, ownSquad: true }), /ownSquad: not a key/)
  assert.throws(() => assertViewShape({ ...row, categories: [{ ...categories[0], projected: { low: 2, high: 4 } }, ...categories.slice(1)] }), /projected: not a key/)
  assert.throws(() => assertViewShape({ ...row, rating: 7 }), /rating: not a key/)
  assert.throws(() => assertViewShape({ ...row, averageRating: 7 }), /averageRating: not a key/)
})

test('money fields are integers, and each view kind lists its keys', () => {
  assert.throws(() => assertViewShape({ ...row, marketValueK: 1200.5 }), /marketValueK/)
  for (const kind of ['club-list', 'coach-list', 'manager-name', 'world-draw', 'career', 'squad', 'clone-row', 'clone-card', 'lineup', 'slot-candidates', 'standings', 'fixtures', 'scorers', 'matchday-result', 'cup-day-result',
    'market', 'negotiations', 'transfers', 'finances', 'contracts', 'season-summary', 'retirements', 'youth-draft', 'history', 'draft', 'draft-picks', 'cup', 'query-rejected'] as const) {
    assert.ok(VIEW_KEYS[kind].includes('kind'), kind)
    for (const key of VIEW_KEYS[kind]) assert.ok(!FORBIDDEN_KEYS.includes(key), `${kind}.${key}`)
  }
})
test('a renewal block with refused reason and a day opening with days passes, and a day opening without days fails', () => {
  assertViewShape({ ...card, renewalBlock: { reason: 'refused', opens: { kind: 'day', day: 5, days: 3 }, leaves: true } })
  assertViewShape({ ...card, preContractBlock: { reason: 'ended', opens: { kind: 'day', day: 5, days: 2 } } })
  assert.throws(() => assertViewShape({ ...card, renewalBlock: { reason: 'terms', opens: { kind: 'day', day: 5 }, leaves: true } }), /days/)
})
