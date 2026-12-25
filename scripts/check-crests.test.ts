// The crest check fails on a contract value with no drawing, on a club whose crest cannot be composed, and on a charge
// that does not stand apart from its fields; every fictional club of the pack passes.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'

import { CLUB_COLOURS, CREST, composeCrest, contrast, type CrestDrawing, type CrestClub } from '../game/src/components/crest.ts'
import { checkClubs, checkDrawing, crestClubsOf } from './check-crests.ts'
import { ensureGameData } from './official-almanac.ts'

const without = (key: keyof CrestDrawing, name: string): CrestDrawing => {
  const rest = { ...CREST[key] }
  delete rest[name]
  return { ...CREST, [key]: rest }
}
const club = (over: Partial<CrestClub & { name: string }> = {}): CrestClub & { name: string } =>
  ({ name: 'Test Club', primaryColour: 'red', secondaryColour: 'yellow', crestPartition: 'per-pale', crestCharge: 'leo', ...over })

test('the drawing covers every colour, partition and charge of the contract', () => {
  assert.deepEqual(checkDrawing(CREST), [])
})

test('a colour, partition or charge of the contract with no drawing fails', () => {
  assert.deepEqual(checkDrawing(without('charges', 'leo')).map((f) => `${f.what} ${f.name}`), ['charge leo'])
  assert.deepEqual(checkDrawing(without('partitions', 'bordure')).map((f) => `${f.what} ${f.name}`), ['partition bordure'])
  assert.deepEqual(checkDrawing(without('colours', 'pink')).map((f) => `${f.what} ${f.name}`), ['colour pink'])
})

test('a club whose crest cannot be composed fails', () => {
  const { composed, failures } = checkClubs([club({ crestCharge: 'phoenix' }), club()], CREST)
  assert.equal(composed, 1)
  assert.deepEqual(failures.map((f) => f.what), ['club'])
  assert.match(failures[0].detail, /phoenix/)
})

test('a charge that does not reach 3:1 against a field it lies on fails', () => {
  // red and blue are too close for a counterchange, and white and black are made grey, so no colour of the charge stands apart
  const grey = { ...CREST, colours: { ...CREST.colours, white: '#7a7a7a', black: '#6e6e6e' } }
  const { failures } = checkClubs([club({ primaryColour: 'red', secondaryColour: 'blue' })], grey)
  assert.ok(failures.length > 0)
  assert.deepEqual([...new Set(failures.map((f) => f.what))], ['contrast'])
})

test('a charge too small to read at table-row size fails, and so does one that runs past the shield', () => {
  const small = { ...CREST, charges: { ...CREST.charges, leo: { solid: [[48, 48, 52, 48, 50, 52]] } } }
  assert.deepEqual(checkClubs([club()], small).failures.map((f) => f.what), ['area'])
  const wide = { ...CREST, charges: { ...CREST.charges, leo: { solid: [[-60, 0, 160, 0, 160, 100, -60, 100]] } } }
  assert.ok(checkClubs([club()], wide).failures.some((f) => f.what === 'outside'))
})

const fields = (c: CrestClub) => composeCrest(c).pieces.filter((p) => p.part === 'field').map((p) => p.fill)

test('a crest takes its kit\'s shirt for the first field and the kit\'s second colour for the partition', () => {
  assert.deepEqual(fields(club({ kitShirt: '#c8102e', kitSecond: '#f2f2f2' })), ['#c8102e', '#f2f2f2'])
  assert.deepEqual(fields(club({ kitShirt: null, kitSecond: null })), [CLUB_COLOURS.red, CLUB_COLOURS.yellow])
})

test('a kit with no second colour takes, of the two palette colours, the one with more contrast against the shirt', () => {
  assert.deepEqual(fields(club({ primaryColour: 'navy', secondaryColour: 'white', kitShirt: '#0b2a6f' })), ['#0b2a6f', CLUB_COLOURS.white])
  assert.deepEqual(fields(club({ primaryColour: 'white', secondaryColour: 'navy', kitShirt: '#f5f5f5' })), ['#f5f5f5', CLUB_COLOURS.navy])
})

test('the charge keeps its contrast rule on the kit\'s colours', () => {
  const own = composeCrest(club({ kitShirt: '#c8102e', kitSecond: '#f2f2f2' }))
  assert.equal(own.counterchanged, contrast('#c8102e', '#f2f2f2') >= 3)
  const near = composeCrest(club({ kitShirt: '#c8102e', kitSecond: '#a00d24' }))
  assert.equal(near.counterchanged, false)
  assert.ok([CLUB_COLOURS.white, CLUB_COLOURS.black].includes(near.pieces.find((p) => p.part === 'charge')!.fill))
})

test('when the charge cannot be read on the kit\'s two colours, the partition takes another colour and the shirt stays', () => {
  const c = club({ primaryColour: 'blue', secondaryColour: 'sky', crestPartition: 'quarterly', crestCharge: 'taurus', kitShirt: '#0000ff', kitSecond: '#8989ff' })
  const [shirt, second] = fields(c)
  assert.equal(shirt, '#0000ff')
  assert.notEqual(second, '#8989ff')
  assert.deepEqual(checkClubs([c], CREST).failures, [])
})

test('crestClubsOf gives each fictional club the home kit of its first original that has one', () => {
  const pack = {
    clubs: [{ id: 1 }, { id: 2, homeKit: { shirt: '#c8102e', pattern: 'stripes', patternColour: '#f2f2f2' } }, { id: 3, homeKit: { shirt: '#0b2a6f', pattern: 'plain' } }],
    fictionalClubs: [
      { ...club({ name: 'A' }), originals: [1, 2] }, { ...club({ name: 'B' }), originals: [3] }, { ...club({ name: 'C' }), originals: [1] },
      { ...club({ name: 'D' }), originals: [2], kit: { shirt: '#123456', second: '#abcdef' } },
    ],
  }
  assert.deepEqual(crestClubsOf(pack).map((c) => [c.name, c.kitShirt, c.kitSecond]), [['A', '#c8102e', '#f2f2f2'], ['B', '#0b2a6f', null], ['C', null, null], ['D', '#123456', '#abcdef']])
})

test('every fictional club of the pack has a crest that passes, in its kit\'s colours where its real club has a kit', () => {
  const pack = JSON.parse(fs.readFileSync(ensureGameData().runtime, 'utf8'))
  const clubs = crestClubsOf(pack)
  const { composed, failures } = checkClubs(clubs, CREST)
  assert.deepEqual(failures, [])
  assert.equal(composed, pack.fictionalClubs.length)
  const withKit = clubs.filter((c) => c.kitShirt)
  assert.ok(withKit.length > 0)
  for (const c of withKit) assert.equal(fields(c)[0], c.kitShirt, c.name)
})
