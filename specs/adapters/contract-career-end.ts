// Executes specs/contract-career-end.tsv: the end of a legend's playing career read from its Almanac entry, and the two
// keys the runtime pack carries for it (WM-189).
import assert from 'node:assert/strict'

import { buildRuntimePack, careerEnd, type AlmanacLegend, type ContentPack } from '../../packages/contract/src/index.ts'
import { contentPackFixture, type Json } from '../../packages/contract/test/fixture.ts'
import type { RowExecutors, SpecRow } from '../../scripts/conformance.ts'

// `careerEnd of legend=<json>; today=<year>`
function legendOf(row: SpecRow): { legend: AlmanacLegend; today: number } {
  const m = /^careerEnd of legend=(\{.*\}); today=(\d{4})$/.exec(row.when)
  assert.ok(m, `unrecognised when: ${row.when}`)
  return { legend: { id: 1, national: [], awards: [], ...JSON.parse(m[1]) } as AlmanacLegend, today: Number(m[2]) }
}

function ending(row: SpecRow) {
  const { legend, today } = legendOf(row)
  if (row.expect === 'null') return assert.equal(careerEnd(legend, today), null)
  const m = /^year=(\d{4}); playing=(true|false)$/.exec(row.expect)
  assert.ok(m, `unrecognised expect: ${row.expect}`)
  assert.deepEqual(careerEnd(legend, today), { year: Number(m[1]), playing: m[2] === 'true' })
}

const legend = (id: number, season: string): AlmanacLegend =>
  ({ id, seasons: [{ season, club: 1, source: 'table' }], stays: [], national: [], awards: [] })

export const rows: RowExecutors = {
  'PCK-054': ending,
  'PCK-055': ending,
  'PCK-056': ending,
  'PCK-057': ending,
  'PCK-058': ending,
  'PCK-059': ending,

  'PCK-060'(row) {
    assert.ok(row.when.startsWith('runtime pack of fixture with an Almanac of 2026'), `unrecognised when: ${row.when}`)
    const content = contentPackFixture() as ContentPack
    const almanac = { today: 2026, legends: new Map([[1, legend(1, '2009/10')], [2, legend(2, '2025/26')]]) }
    const players = buildRuntimePack(content, almanac).players as unknown as Json[]
    assert.equal(players[0].careerEnd, 2010)
    assert.equal('playing' in players[0], false)
    assert.equal(players[1].careerEnd, 2026)
    assert.equal(players[1].playing, true)
    for (const p of buildRuntimePack(content).players as unknown as Json[]) {
      assert.equal('careerEnd' in p || 'playing' in p, false, `player ${p.id} without an Almanac`)
    }
  },
  'PCK-091'(row) {
    assert.ok(row.when.startsWith('runtime pack of fixture with player 1'), `unrecognised when: ${row.when}`)
    const libero = (field: 'playingStyle' | 'career', text: string, mainPosition = 'CMF', otherPositions: Json[] = []) => {
      const content = contentPackFixture() as Json
      const players = content.players as Json[]
      players[0] = { ...players[0], [field]: text, mainPosition, otherPositions }
      const runtime = buildRuntimePack(content as unknown as ContentPack).players as unknown as Json[]
      assert.deepEqual(runtime[1].otherPositions, [], 'player 2 unchanged')
      return runtime[0].otherPositions as { slot: string; proficiency: number }[]
    }
    const LIB = [{ slot: 'LIB', proficiency: 4 }]
    for (const t of ['Elegant libero who reads the game.', 'A sweeper with a long pass.', 'Sweeper-libero who carries the ball out.']) {
      assert.deepEqual(libero('playingStyle', t), LIB, t)
    }
    assert.deepEqual(libero('career', "Ends his career as Isarburg's sweeper."), LIB, 'career')
    for (const t of ['Sweeper-keeper with quick feet.', 'A modern sweeper keeper.', 'Plays between the lines.']) assert.deepEqual(libero('playingStyle', t), [], t)
    assert.deepEqual(libero('playingStyle', 'Elegant libero who reads the game.', 'GK'), [], 'a goalkeeper')
    assert.deepEqual(libero('playingStyle', 'Elegant libero who reads the game.', 'CDF', [{ slot: 'LIB', proficiency: 3 }]), [{ slot: 'LIB', proficiency: 3 }], 'listed')
  },
}
