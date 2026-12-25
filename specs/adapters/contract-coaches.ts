// Executes specs/contract-coaches.tsv, the coach profiles of the content pack and of the runtime pack (step 7), with
// the helpers of the contract area: a coach on an existing person, one coach per person, stars on the legends' grid, a
// height only on a person a player profile references, a trophy's managers among the pack's coaches, and the three keys
// a runtime coach carries.
import assert from 'node:assert/strict'

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { COACH_FORMATIONS, buildRuntimePack, coachValue, toStars, validateContentPack, type ContentPack } from '../../packages/contract/src/index.ts'
import { FORMATION_IDS } from '../../packages/engine/src/index.ts'
import { applyAssignments, coachFixture, contentPackFixture } from '../../packages/contract/test/fixture.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'
import { accepted, rejected } from './contract.ts'

type Coach = { id: number; develop: number; motivate: number; career: Record<string, number>; careerYear?: number }
type CoachPack = { coaches: { id: number; spells?: unknown[] }[]; trophies?: { coaches?: number[] }[] }

// `runtime pack of coach fixture <z|counting> <with|without> its almanac` → the runtime pack, its coaches and the content pack.
function coachRuntime(when: string): { runtimeVersion: number; coaches: Coach[]; pack: CoachPack } {
  const m = /^runtime pack of coach fixture (z|counting) (with|without) its almanac$/.exec(when)
  assert.ok(m, `unrecognised when: ${when}`)
  const { pack, almanac } = coachFixture(m[1] as 'z' | 'counting')
  const runtime = buildRuntimePack(pack as ContentPack, m[2] === 'with' ? almanac : undefined) as unknown as { runtimeVersion: number; coaches: Coach[] }
  return { ...runtime, pack: pack as unknown as CoachPack }
}

// Each `key=a,b,…` of the expectation against the coaches in order: develop and motivate to 4 decimals, a career count exactly.
function coachValues(coaches: Coach[], want: Map<string, string>) {
  for (const key of ['develop', 'motivate', 'legendSeasons', 'youngSeasons', 'trophiesUnder', 'trophiesBefore']) {
    if (!want.has(key)) continue
    const got = coaches.map((c) => key === 'develop' || key === 'motivate' ? Number(c[key].toFixed(4)) : c.career[key])
    assert.deepEqual(got, want.get(key)!.split(',').map(Number), key)
  }
}

const pairs = (expect: string) => new Map(expect.split('; ').map((p) => [p.slice(0, p.indexOf('=')), p.slice(p.indexOf('=') + 1)]))

export const rows: RowExecutors = {
  'PCK-076': rejected,
  'PCK-077': rejected,
  'PCK-078': rejected,
  'PCK-079': accepted,
  'PCK-080': rejected,
  'PCK-081': rejected,
  'PCK-082'(row) {
    const m = /^runtime pack of fixture(?: with (.+))?$/.exec(row.when)
    assert.ok(m, `unrecognised when: ${row.when}`)
    const content = m[1] ? applyAssignments(contentPackFixture(), m[1]) : contentPackFixture()
    const runtime = buildRuntimePack(content as ContentPack) as unknown as { coaches?: Record<string, unknown>[] }
    const want = pairs(row.expect)
    assert.ok(Array.isArray(runtime.coaches), 'the runtime pack carries coaches')
    const [baseKeys, honoursNote] = want.get('coach keys')!.split(', then honours for a coach a trophy names')
    assert.ok(honoursNote !== undefined, 'the row names the honours key')
    const named = new Set((content.trophies ?? []).flatMap((t: { coaches?: number[] }) => t.coaches ?? []))
    for (const c of runtime.coaches) {
      assert.deepEqual(Object.keys(c), [...baseKeys.split(','), ...(named.has(c.id as number) ? ['honours'] : [])], `coach ${String(c.id)}`)
      for (const k of want.get('absent')!.split(',')) assert.equal(k in c, false, `${k} must not ship`)
    }
    assert.deepEqual(runtime.coaches, JSON.parse(want.get('coaches')!))
  },  'PCK-083'(row) {
    coachValues(coachRuntime(row.when).coaches, pairs(row.expect))
  },
  'PCK-084'(row) {
    const { coaches } = coachRuntime(row.when)
    for (const [key, value] of pairs(row.expect)) {
      const id = Number(/^career of (\d+)$/.exec(key)![1])
      assert.deepEqual(coaches.find((c) => c.id === id)!.career, JSON.parse(value), key)
    }
  },
  // each case of coach 1's three formation fields, against the fixture, accepted or rejected with coach-formation alone.
  'PCK-089'(row) {
    assert.equal(row.when, "fixture with coach 1's formation, formationSource and formationQuote set in turn to each case", `unrecognised when: ${row.when}`)
    const page = 'https://en.wikipedia.org/wiki/Coach', quote = 'He favoured a 4-4-2.'
    const cases: [string, Record<string, unknown>, 'accepted' | 'rejected'][] = [
      ['4-4-2 with a page and its sentence', { formation: '4-4-2', formationSource: page, formationQuote: quote }, 'accepted'],
      ['5-3-2 with editor and no sentence', { formation: '5-3-2', formationSource: 'editor' }, 'accepted'],
      ['no formation at all', {}, 'accepted'],
      ['6-3-1 with a page and its sentence', { formation: '6-3-1', formationSource: page, formationQuote: quote }, 'rejected'],
      ['4-4-2 with no source', { formation: '4-4-2', formationQuote: quote }, 'rejected'],
      ['4-4-2 with a source that is neither a page nor editor', { formation: '4-4-2', formationSource: 'Wikipedia', formationQuote: quote }, 'rejected'],
      ['4-4-2 with a page and no sentence', { formation: '4-4-2', formationSource: page }, 'rejected'],
      ['a page with no formation', { formationSource: page, formationQuote: quote }, 'rejected'],
      ['a sentence with no formation', { formationQuote: quote }, 'rejected'],
    ]
    for (const [label, fields, verdict] of cases) {
      assert.ok(row.expect.includes(label), `the row names the case "${label}"`)
      const pack = contentPackFixture()
      Object.assign(pack.coaches[0], fields)
      assert.deepEqual(validateContentPack(pack as ContentPack).map((e) => e.code), verdict === 'accepted' ? [] : ['coach-formation'], label)
    }
  },
  // the runtime coach carries `formation` exactly when the content pack's coach stores one; the list is the engine's.
  'PCK-090'(row) {
    const m = /^runtime pack of fixture with (.+)$/.exec(row.when)
    assert.ok(m, `unrecognised when: ${row.when}`)
    const runtime = buildRuntimePack(applyAssignments(contentPackFixture(), m[1]) as ContentPack) as unknown as { runtimeVersion: number; coaches: Record<string, unknown>[] }
    const want = pairs(row.expect)
    const coach = (id: number) => runtime.coaches.find((c) => c.id === id)!
    assert.deepEqual(Object.keys(coach(1)), want.get('coach 1 keys')!.split(','))
    assert.equal(coach(1).formation, want.get('coach 1 formation'))
    assert.deepEqual(Object.keys(coach(2)), want.get('coach 2 keys')!.split(','))
    assert.equal(runtime.runtimeVersion, Number(want.get('runtimeVersion')))
    const list = want.get('COACH_FORMATIONS')!.split(', ')[0].split(',')
    assert.deepEqual([...COACH_FORMATIONS], list)
    assert.deepEqual([...FORMATION_IDS], list, "the engine's FORMATION_IDS, in order")
  },
  // DEC-82: a coach's other formations, each row held to the formation's rule, none his preferred nor repeated.
  'PCK-093'(row) {
    assert.ok(row.when.startsWith("fixture with coach 1's formation 4-4-2"), `unrecognised when: ${row.when}`)
    const page = 'https://en.wikipedia.org/wiki/Coach', quote = (f: string) => `He also played a ${f}.`
    const at = (f: string) => ({ formation: f, source: page, quote: quote(f) })
    const cases: [string, unknown, 'accepted' | 'rejected'][] = [
      ['no other formations', undefined, 'accepted'],
      ['4-3-3 and 3-5-2 each with a page and its sentence', [at('4-3-3'), at('3-5-2')], 'accepted'],
      ['5-3-2 with editor and no sentence', [{ formation: '5-3-2', source: 'editor' }], 'accepted'],
      ['6-3-1 with a page and its sentence', [at('6-3-1')], 'rejected'],
      ['4-3-3 with no source', [{ formation: '4-3-3', quote: quote('4-3-3') }], 'rejected'],
      ['4-3-3 with a page and no sentence', [{ formation: '4-3-3', source: page }], 'rejected'],
      ['4-4-2, his preferred one', [at('4-4-2')], 'rejected'],
      ['4-3-3 twice', [at('4-3-3'), at('4-3-3')], 'rejected'],
      ['a row that is not a row', ['4-3-3'], 'rejected'],
    ]
    for (const [label, others, verdict] of cases) {
      assert.ok(row.expect.includes(label), `the row names the case "${label}"`)
      const pack = contentPackFixture()
      Object.assign(pack.coaches[0], { formation: '4-4-2', formationSource: page, formationQuote: quote('4-4-2') }, others === undefined ? {} : { otherFormations: others })
      assert.deepEqual(validateContentPack(pack as ContentPack).map((e) => e.code), verdict === 'accepted' ? [] : ['coach-formation'], label)
    }
  },
  // the runtime coach carries the formations of its other rows, in order, as `otherFormations`, and no key when it has none.
  'PCK-094'(row) {
    assert.ok(row.when.startsWith("runtime pack of fixture with coach 1's formation 4-3-3"), `unrecognised when: ${row.when}`)
    const page = 'https://en.wikipedia.org/wiki/Coach'
    const pack = contentPackFixture()
    Object.assign(pack.coaches[0], { formation: '4-3-3', formationSource: page, formationQuote: 'He favoured a 4-3-3.',
      otherFormations: ['4-4-2', '3-5-2'].map((f) => ({ formation: f, source: page, quote: `He also played a ${f}.` })) })
    assert.deepEqual(validateContentPack(pack as ContentPack), [])
    const runtime = buildRuntimePack(pack as ContentPack) as unknown as { coaches: Record<string, unknown>[] }
    const want = pairs(row.expect)
    const coach = (id: number) => runtime.coaches.find((c) => c.id === id)!
    assert.deepEqual(Object.keys(coach(1)), want.get('coach 1 keys')!.split(','))
    assert.deepEqual(coach(1).otherFormations, want.get('coach 1 otherFormations')!.split(','))
    assert.deepEqual(Object.keys(coach(2)), want.get('coach 2 keys')!.split(','))
  },
  // on the official bank, no 7-star coach's card mean is under any 6.5-star coach's.
  'PCK-102'(row) {
    assert.equal(row.when, 'the coaches of the official bank (build/runtime-pack.json)')
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
    const runtime = JSON.parse(fs.readFileSync(path.join(root, 'build/runtime-pack.json'), 'utf8')) as { coaches: (Coach & { stars: number; discipline: number; reading: number })[] }
    const mean = (c: (typeof runtime.coaches)[number]) =>
      (toStars(coachValue(c.develop, c.stars)) + toStars(coachValue(c.motivate, c.stars)) + toStars(c.discipline) + toStars(c.reading)) / 4
    const under = runtime.coaches.filter((c) => c.stars === 6.5).map(mean)
    assert.ok(under.length > 0, 'the official bank holds 6.5-star coaches')
    const floor = Math.max(...under)
    const low = runtime.coaches.filter((c) => c.stars === 7 && mean(c) < floor - 1e-9).map((c) => `coach ${c.id} ${mean(c)}`)
    assert.deepEqual(low, [], `every 7-star coach's mean at least the highest 6.5-star coach's ${floor.toFixed(3)}`)
  },
  // the runtime coach's real spells and honours; a spell is projected on its six fields alone and honours come from the
  // trophies that name him, by season then trophy id, one entry a competition in the order first won.
  'PCK-123'(row) {
    assert.ok(row.when.startsWith("runtime pack of fixture with coach 1's spells"), `unrecognised when: ${row.when}`)
    const pack = contentPackFixture()
    pack.coaches[0].spells = [
      { club: 1, from: 2005, to: 2009 },
      { nation: 'ITA', from: 2010, to: 2012, caretaker: true },
      { teamName: 'Old Boys', from: 1975 },
      { teamName: 'No Year' },
    ]
    pack.coaches[1].spells = []
    pack.trophies = [
      { id: 1, competition: 'League One', season: '1996/97', club: 1, players: [], coaches: [1] },
      { id: 2, competition: 'League One', season: '1994/95', club: 1, players: [], coaches: [1] },
      { id: 3, competition: 'Cup One', season: '1995', club: 1, players: [], coaches: [1] },
      { id: 4, competition: 'Cup One', season: '1995', club: 2, players: [], coaches: [1, 2] },
      { id: 5, competition: 'Shield One', season: '1993', club: 1, players: [] },
    ]
    pack.counts.trophies = pack.trophies.length
    assert.deepEqual(validateContentPack(pack as ContentPack), [])
    // a key beside a spell is not part of the validated pack; it proves the runtime projection drops it
    Object.assign(pack.coaches[0].spells[0], { note: 'A note.', source: 'https://example.org/spell' })
    const runtime = buildRuntimePack(pack as ContentPack) as unknown as { runtimeVersion: number; coaches: Record<string, unknown>[] }
    assert.equal(runtime.runtimeVersion, 7)
    const [one, two] = runtime.coaches
    const spells = [
      { club: 1, from: 2005, to: 2009 },
      { nation: 'ITA', from: 2010, to: 2012, caretaker: true },
      { teamName: 'Old Boys', from: 1975 },
      { teamName: 'No Year' },
    ]
    assert.deepEqual(one.spells, spells)
    assert.equal('spells' in two, false)
    assert.deepEqual(one.honours, [
      { competition: 'League One', seasons: ['1994/95', '1996/97'] },
      { competition: 'Cup One', seasons: ['1995', '1995'] },
    ])
    assert.deepEqual(two.honours, [{ competition: 'Cup One', seasons: ['1995'] }])
    assert.deepEqual(Object.keys(one), ['id', 'person', 'stars', 'develop', 'motivate', 'career', 'careerYear', 'style', 'discipline', 'reading', 'spells', 'honours'])
    assert.deepEqual(Object.keys(two), ['id', 'person', 'stars', 'develop', 'motivate', 'career', 'style', 'discipline', 'reading', 'honours'])
    // with no coach named by a trophy, no coach has an honours key
    const none = contentPackFixture()
    none.coaches[0].spells = [
      { club: 1, from: 2005, to: 2009 },
      { nation: 'ITA', from: 2010, to: 2012, caretaker: true },
      { teamName: 'Old Boys', from: 1975 },
      { teamName: 'No Year' },
    ]
    none.coaches[1].spells = []
    none.trophies = [
      { id: 1, competition: 'League One', season: '1996/97', club: 1, players: [] },
      { id: 2, competition: 'League One', season: '1994/95', club: 1, players: [] },
      { id: 3, competition: 'Cup One', season: '1995', club: 1, players: [] },
      { id: 4, competition: 'Cup One', season: '1995', club: 2, players: [] },
      { id: 5, competition: 'Shield One', season: '1993', club: 1, players: [] },
    ]
    none.counts.trophies = none.trophies.length
    assert.deepEqual(validateContentPack(none as ContentPack), [])
    const bare = buildRuntimePack(none as ContentPack) as unknown as { runtimeVersion: number; coaches: Record<string, unknown>[] }
    assert.equal(bare.runtimeVersion, 7)
    for (const c of bare.coaches) assert.equal('honours' in c, false, `coach ${String(c.id)} has no honours key`)
    assert.deepEqual(bare.coaches[0].spells, spells)
    assert.equal('spells' in bare.coaches[1], false)
  },
  'PCK-085'(row) {
    const { runtimeVersion, coaches, pack } = coachRuntime(row.when)
    const want = pairs(row.expect)
    assert.equal(runtimeVersion, Number(want.get('runtimeVersion')))
    const [head, rest] = want.get('coach keys')!.split(', then careerYear for a coach with a dated spell')
    const [fixedPart, spellsPart] = rest.replace(/^, then /, '').split(', then spells for a coach with one')
    const keys = head.split(','), AFTER = fixedPart.split(',')   // style, discipline, reading after it
    assert.ok(spellsPart.replace(/^, then /, '') === 'honours for a coach a trophy names', 'the row names the spells and honours keys')
    const named = new Set((pack.trophies ?? []).flatMap((t) => t.coaches ?? []))
    const years = want.get('careerYear')!.split(',')
    coaches.forEach((c, i) => {
      const stored = pack.coaches[i]
      assert.deepEqual(Object.keys(c), [
        ...keys, ...(years[i] === 'none' ? [] : ['careerYear']), ...AFTER,
        ...((stored.spells ?? []).length ? ['spells'] : []), ...(named.has(stored.id) ? ['honours'] : []),
      ], `coach ${c.id}`)
      assert.equal(c.careerYear ?? 'none', years[i] === 'none' ? 'none' : Number(years[i]), `coach ${c.id}'s careerYear`)
    })
    coachValues(coaches, want)
  },
}
