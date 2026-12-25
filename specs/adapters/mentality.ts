// Executes specs/mentality.tsv (WM-300): the sixth slider, mentality, in the contract's coach characteristics, the
// engine's coach style, AI tactics, style term, commands, views and world codec.
import assert from 'node:assert/strict'

import {
  buildRuntimePack, characteristicsError, checkRuntimePack, readOpenAlmanac, validateContentPack,
  type RuntimeCoach,
} from '../../packages/contract/src/index.ts'
import { builtFixture } from '../../packages/contract/test/open-almanac-fixture.ts'
import { buildDerived, buildPackIndex, runQuery, type DnaId, type PackIndex, type Query, type Session, type World } from '../../packages/engine/src/index.ts'
import { men002, men003 } from '../../packages/engine/test/mentality-rows.ts'
import { men004, men005 } from '../../packages/engine/test/mentality-chain-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'
import { rollovers } from './coaches.ts'
import { official } from './draft.ts'

export const rows: RowExecutors = {
  // MEN-001 (WM-234, WM-300): a coach's mentality in the content pack and runtime style; 1 and 5 pass, off-scale levels refused.
  'MEN-001'() {
    const built = builtFixture('1.1')
    built.people['lazlo-mirrend-1948'].coach.characteristics.mentality = 4
    built.people['tobrin-halvane-1955'] = { name: { known: 'Tobrin Halvane' }, born: '1955', nationality: 'ENG', coach: { stature: 150 } }
    const read = readOpenAlmanac(built)
    const pack = read.pack
    assert.deepEqual(validateContentPack(pack), [])
    assert.equal(pack.coaches!.length, 2)
    const [first, second] = pack.coaches as Record<string, any>[]
    assert.deepEqual(first.characteristics.find((r: Record<string, unknown>) => r.kind === 'mentality'), { kind: 'mentality', level: 4, source: 'editor' })
    assert.equal(second.characteristics, undefined, 'the second coach states no characteristics')

    const runtime = buildRuntimePack(pack, read.almanac)
    assert.deepEqual(checkRuntimePack(runtime), [])
    const [r1, r2] = runtime.coaches
    assert.equal(r1.style!.length, 6, 'the first runtime style has six levels')
    assert.deepEqual(r1.style, [4, 3, 3, 3, 3, 4], 'tempo 4, the middle elsewhere, mentality 4')
    assert.equal(r2.style!.length, 6, 'the second runtime style has six levels')
    assert.equal(r2.style![5], 3, 'the second coach\'s mentality is the middle, 3')
    assert.deepEqual(r2.style, [3, 3, 3, 3, 3, 3])

    for (const level of [1, 5]) {
      assert.equal(characteristicsError({ characteristics: [{ kind: 'mentality', level, source: 'editor' }] }), null, `mentality ${level} passes`)
    }
    for (const level of [0, 6, 2.5]) {
      const err = characteristicsError({ characteristics: [{ kind: 'mentality', level, source: 'editor' }] })
      assert.ok(err && /mentality/.test(err) && /off its scale/.test(err), `mentality ${level} refused off its scale: ${String(err)}`)
    }
  },
  'MEN-002': men002,
  'MEN-003': men003,
  'MEN-004': men004,
  'MEN-005': men005,
  // MEN-006 (WM-234): the Almanac's coach part carries the coach's mentality, the sixth level of his runtime style, 3 for a five-level style or none.
  'MEN-006'() {
    const copyOf = (pack: PackIndex, world: World): Session => {
      const w = structuredClone(world)
      return { pack, world: w, derived: buildDerived(w), journal: [], version: 0 }
    }
    const base = official()
    const s = copyOf(base, rollovers().world)
    const expected = (dnaId: DnaId): number => {
      const style = base.coachByPerson.get(dnaId)?.style as readonly number[] | undefined
      return style && style.length === 6 ? style[5] : 3
    }
    let six = 0
    for (const dnaId of base.coachDnaIds) {
      const page = runQuery(s, { type: 'legend', dnaId } as unknown as Query) as unknown as { kind: string; coach?: unknown }
      assert.equal(page.kind, 'legend-page', `legend page of coach ${dnaId}`)
      const coach = page.coach as { mentality?: unknown } | null | undefined
      assert.ok(coach, `coach ${dnaId} has a coach part`)
      assert.equal(coach.mentality, expected(dnaId), `coach ${dnaId} mentality`)
      if (base.coachByPerson.get(dnaId)?.style?.length === 6) six++
    }
    assert.ok(six > 0, 'the pack holds coaches with a six-level style')

    const raw = structuredClone(base.pack)
    const fiveId = base.coachDnaIds[0]!, noneId = base.coachDnaIds[1]!
    assert.notEqual(fiveId, noneId, 'the pack holds two coaches')
    raw.coaches = raw.coaches.map((c) => {
      if (c.person === fiveId) return { ...c, style: [1, 2, 3, 4, 5] as unknown as RuntimeCoach['style'] }
      if (c.person === noneId) { const { style: _style, ...rest } = c; return rest }
      return c
    })
    const variant = copyOf(buildPackIndex(raw, 'men-006'), s.world)
    for (const dnaId of [fiveId, noneId]) {
      const page = runQuery(variant, { type: 'legend', dnaId } as unknown as Query) as unknown as { coach?: { mentality?: unknown } }
      assert.equal(page.coach?.mentality, 3, `coach ${dnaId} with a five-level style or none reads 3`)
    }
  },
}
