// `legendsOf` joins each player of a v10 content pack to its person, in the v9 shape the scripts read.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { RATING_FIELDS, type ContentPack } from '../src/index.ts'
import { legendsOf } from '../src/legends.ts'
import { contentPackFixture } from './fixture.ts'

// The two legends of the fixture as the v9 pack carried them, identity and appearance on the player.
function v9Players() {
  const ratings = Object.fromEntries(RATING_FIELDS.map((f) => [f, 175]))
  const player = (id: number, club: number) => ({
    id, statureScore: 5, avg: 5, locked: true, ...ratings,
    knownAs: `Legend ${id}`, dnaCode: `LG${String.fromCharCode(64 + id)}`, firstName: 'First', lastName: `Legend${id}`, nickname: 'Nick', nationality: 'ITA',
    birthYear: 1970, footedness: 'right', role: 'M', club, primeYear: 1995, mainPosition: 'CMF', otherPositions: [],
    playingStyle: 'Plays between the lines.', career: 'Rises through the academy and captains the first team.',
    palmares: [], noHonours: true, appearance: contentPackFixture().people[id - 1].appearance, // with the first one's look 
    confidence: 'high', sources: [{ type: 'wikidata', reference: `Q${id}` }],
  })
  return [player(1, 1), player(2, 21)]
}

test('legendsOf of the v10 fixture equals the v9 fixture apart from person', () => {
  const legends = legendsOf(contentPackFixture() as ContentPack)
  assert.deepEqual(legends.map((l) => l.person), [1, 2])
  assert.deepEqual(legends.map(({ person: _person, ...rest }) => rest), v9Players())
})

test('legendsOf keeps the player id when the person id differs, and leaves a person with no player out', () => {
  const pack = contentPackFixture()
  pack.people[0].id = 501
  pack.players[0].person = 501
  pack.people.push({ ...pack.people[1], id: 900, dnaCode: 'LGZ', sources: [{ type: 'wikidata', reference: 'Q900' }] })
  const legends = legendsOf(pack as ContentPack)
  assert.deepEqual(legends.map((l) => [l.id, l.person, l.knownAs]), [[1, 501, 'Legend 1'], [2, 2, 'Legend 2']])
})
