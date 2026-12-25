// Executes specs/contract.tsv against packages/contract. Inputs come from each row's `when`,
// expectations from its `expect`; no expected value is copied here.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import {
  CATEGORY_GROUPS, COLOURS, CREST_CHARGES, CREST_PARTITIONS, RATING_FIELDS, buildRuntimePack, starMidpoint, toStars,
  validateContentPack, type ContentPack,
} from '../../packages/contract/src/index.ts'
import { writeRuntimePack } from '../../packages/contract/src/write.ts'
import { applyAssignments, contentPackFixture, type Json } from '../../packages/contract/test/fixture.ts'
import type { RowExecutors, SpecRow } from '../../scripts/conformance.ts'

// `fixture`, `fixture with <assignments>`, `runtime pack of fixture[ with <assignments>]`
function packFromWhen(when: string): Json {
  const m = /(?:^|of )fixture(?: with (.+))?$/.exec(when)
  if (m) return m[1] ? applyAssignments(contentPackFixture(), m[1]) : contentPackFixture()
  throw new Error(`unrecognised when: ${when}`)
}

// `key=value` pairs of an expect cell, separated by `; `.
const expectPairs = (expect: string) =>
  new Map(expect.split('; ').filter((p) => p.includes('=')).map((p) => [p.slice(0, p.indexOf('=')), p.slice(p.indexOf('=') + 1)]))

const leagueClubs = (pack: Json) => pack.fictionalClubs.filter((c: Json) => c.competition === pack.competitions[0]?.id).length

function assertLeague(pack: Json, expect: string) {
  const want = expectPairs(expect)
  assert.equal(pack.competitions.length, Number(want.get('competitions')), 'competitions')
  assert.equal(leagueClubs(pack), Number(want.get('league clubs')), 'league clubs')
}

const listOf = (cell: string | undefined) => (cell ?? '').split(',').filter(Boolean)

export function accepted(row: SpecRow) {
  const pack = packFromWhen(row.when)
  assert.ok(row.expect.startsWith('accepted'), `unrecognised expect: ${row.expect}`)
  assert.deepEqual(validateContentPack(pack), [])
  if (row.expect !== 'accepted') assertLeague(pack, row.expect)
}

export function rejected(row: SpecRow) {
  const code = /^rejected: (\S+)$/.exec(row.expect)?.[1]
  assert.ok(code, `unrecognised expect: ${row.expect}`)
  assert.deepEqual(validateContentPack(packFromWhen(row.when)).map((e) => e.code), [code])
}

const runtimeOf = (when: string) => buildRuntimePack(packFromWhen(when) as ContentPack) as unknown as Json

function runtimeValues(row: SpecRow) {
  const runtime = runtimeOf(row.when)
  for (const [keyPath, json] of expectPairs(row.expect)) {
    const actual = keyPath.split('.').reduce((node: Json, k) => node[k], runtime)
    assert.deepEqual(actual, JSON.parse(json), keyPath)
  }
}

export const rows: RowExecutors = {
  'PCK-001': accepted,
  'PCK-003': rejected,
  'PCK-004': rejected,
  'PCK-005': rejected,
  'PCK-006': rejected,
  'PCK-007': rejected,
  'PCK-008': rejected,
  'PCK-009': rejected,
  'PCK-010': rejected,

  'PCK-011'(row) {
    const want = expectPairs(row.expect)
    const keys = listOf(want.get('player keys')).flatMap((k): readonly string[] => (k === '<ratings>' ? RATING_FIELDS : [k]))
    const runtime = runtimeOf(row.when)
    assert.ok(runtime.players.length > 0 && runtime.people.length > 0, 'the fixture ships players and people')
    for (const p of runtime.players) {
      assert.deepEqual(Object.keys(p), keys)
      for (const k of listOf(want.get('absent'))) assert.equal(k in p, false, `${k} must not ship`)
    }
    const playerPeople = new Set(runtime.players.map((p: Json) => p.person))
    assert.ok(runtime.people.some((p: Json) => !playerPeople.has(p.id)), 'the fixture ships a person who is only a coach')
    // a person ships his look's choices when the pack holds some, as one key after the others
    assert.ok(runtime.people.some((p: Json) => 'look' in p), 'the fixture ships a person with a look')
    for (const p of runtime.people) {
      const kind = !playerPeople.has(p.id) ? 'coach-only person keys' : 'look' in p ? 'person with a look keys' : 'person keys'
      assert.deepEqual(Object.keys(p), listOf(want.get(kind)))
      for (const k of listOf(want.get('absent'))) assert.equal(k in p, false, `${k} must not ship`)
    }
    assert.ok(runtime.coaches?.length > 0, 'the fixture ships coaches')
    const named = new Set(contentPackFixture().trophies.flatMap((t: Json) => t.coaches ?? [])) 
    for (const c of runtime.coaches) {
      assert.deepEqual(Object.keys(c), listOf(want.get(named.has(c.id) ? 'coach of a trophy keys' : 'coach keys')), `coach ${c.id}`)
      for (const k of listOf(want.get('absent'))) assert.equal(k in c, false, `${k} must not ship`)
    }
  },

  'PCK-012'(row) {
    const want = Object.fromEntries([...expectPairs(row.expect)].map(([cat, attrs]) => [cat, listOf(attrs)]))
    assert.deepEqual(CATEGORY_GROUPS, want)
  },

  'PCK-013'(row) {
    const want = expectPairs(row.expect)
    const runtime = runtimeOf(row.when)
    for (const c of runtime.clubs) assert.deepEqual(Object.keys(c), listOf(want.get('club keys')))
    const fictionalKeys = listOf(want.get('fictional club keys'))
    for (const c of runtime.fictionalClubs) {
      assert.deepEqual(Object.keys(c), 'competition' in c ? fictionalKeys : fictionalKeys.filter((k) => k !== 'competition'))
    }
    assert.ok(runtime.fictionalClubs.some((c: Json) => !('competition' in c)), 'the fixture carries a fictional club outside the league')
    for (const c of runtime.competitions) assert.deepEqual(Object.keys(c), listOf(want.get('competition keys')))
  },

  'PCK-014': runtimeValues,

  'PCK-015'(row) {
    const content = packFromWhen(row.when)
    const runtime = runtimeOf(row.when)
    const want = expectPairs(row.expect)
    assert.equal(runtime.runtimeVersion, Number(want.get('runtimeVersion')))
    assert.equal(runtime.sourceSchemaVersion, Number(want.get('sourceSchemaVersion')))
    assert.equal(want.get('sourceGeneratedAt'), 'generatedAt')
    assert.equal(runtime.sourceGeneratedAt, content.generatedAt)
    assert.equal(want.get('counts'), 'array lengths')
    assert.deepEqual(runtime.counts, {
      competitions: runtime.competitions.length, clubs: runtime.clubs.length,
      fictionalClubs: runtime.fictionalClubs.length, people: runtime.people.length, players: runtime.players.length,
      coaches: runtime.coaches?.length, referees: runtime.referees?.length,
    })
  },

  'PCK-016'(row) {
    assert.equal(row.when, 'writeRuntimePack on the fixture written to a file', `unrecognised when: ${row.when}`)
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'runtime-pack-'))
    try {
      const content = contentPackFixture()
      const inPath = path.join(dir, 'content-pack.json')
      fs.writeFileSync(inPath, JSON.stringify(content))
      const out = path.join(dir, 'runtime-pack.json')
      const result = writeRuntimePack(inPath, out)
      assert.ok(result.ok, result.ok ? '' : result.errors.slice(0, 3).map((e) => e.message).join('; '))
      assert.ok(row.expect.startsWith('written; '), `unrecognised expect: ${row.expect}`)
      const runtime = JSON.parse(fs.readFileSync(out, 'utf8'))
      assertLeague(runtime, row.expect)
      assert.equal(expectPairs(row.expect).get('players'), 'content pack players')
      assert.equal(runtime.players.length, content.players.length)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  },

  'PCK-017'(row) {
    const m = /^toStars of ([\d,]+); then of (\d+) and (\d+)$/.exec(row.when)
    assert.ok(m, `unrecognised when: ${row.when}`)
    const want = expectPairs(row.expect)
    assert.deepEqual(m[1].split(',').map(Number).map(toStars), listOf(want.get('half-stars')).map(Number))
    assert.equal(toStars(Number(m[2])), Number(want.get(m[2])))
    assert.equal(toStars(Number(m[3])), Number(want.get(m[3])))
  },

  'PCK-018'(row) {
    const m = /^starMidpoint of ([\d.,]+)$/.exec(row.when)
    assert.ok(m, `unrecognised when: ${row.when}`)
    assert.deepEqual(m[1].split(',').map(Number).map(starMidpoint), listOf(expectPairs(row.expect).get('values')).map(Number))
  },

  'PCK-019'(row) {
    const m = /^every half-step s from ([\d.]+) to ([\d.]+)$/.exec(row.when)
    assert.ok(m && row.expect === 'toStars(starMidpoint(s)) = s', `unrecognised row: ${row.when} / ${row.expect}`)
    for (let s = Number(m[1]); s <= Number(m[2]); s += 0.5) assert.equal(toStars(starMidpoint(s)), s)
  },

  'PCK-020': rejected,
  'PCK-021': rejected,
  'PCK-022': rejected,
  'PCK-023': rejected,
  'PCK-024': rejected,
  'PCK-025': rejected,
  'PCK-026': rejected,
  'PCK-027': rejected,
  'PCK-028': rejected,
  'PCK-029': runtimeValues,
  'PCK-031': rejected,
  'PCK-032': rejected,
  'PCK-033': rejected,
  'PCK-034': rejected,
  'PCK-035': rejected,
  'PCK-036': rejected,
  'PCK-037': rejected,
  'PCK-038': rejected,
  'PCK-039': rejected,
  'PCK-040': rejected,

  'PCK-030'(row) {
    assert.equal(row.when, 'contract look lists', `unrecognised when: ${row.when}`)
    const want = expectPairs(row.expect)
    assert.deepEqual(COLOURS, listOf(want.get('colours')))
    assert.deepEqual(CREST_PARTITIONS, listOf(want.get('partitions')))
    assert.deepEqual(CREST_CHARGES, listOf(want.get('charges')))
  },
}
