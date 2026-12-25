// WM-234: a manager's style, discipline and game reading: the contract's values for every coach, the AI's sliders under
// his style, the style term, the card and matchup factors and the first substitution minute; neutral at the user's club.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { coachCharacteristics, coachRating, coachValue, toStars, WM234 as C234 } from '@football-reborn/contract'

import { aiTactics, characteristicZ, coachStyle, sideCoach, styleTerm, WM234, type ManagerTerms, type Tactics } from '../src/index.ts'

const neutral: Tactics = { tempo: 3, width: 3, pressing: 3, lineHeight: 3, passingStyle: 3, mentality: 3 } as Tactics
const fit0 = { tempo: 0, width: 0, pressing: 0, lineHeight: 0 }

test('the contract: a stored row gives its level, a slider with none the middle, discipline and reading drawn from the id, the same on every call', () => {
  const url = 'https://en.wikipedia.org/wiki/X'
  const c = { id: 7, stars: 5, characteristics: [{ kind: 'pressing', level: 5, source: url, quote: 'q' }, { kind: 'discipline', level: 2, source: url, quote: 'q' }] }
  const v = coachCharacteristics(c)
  assert.equal(v.style[2], 5)
  assert.equal(v.discipline, coachValue(2, 5))
  assert.deepEqual(coachCharacteristics(c), v)
  for (let id = 1; id <= 300; id++) {
    const d = coachCharacteristics({ id, stars: 5 })
    for (const s of d.style) assert.ok(Number.isInteger(s) && s >= 1 && s <= 5)
    for (const x of [d.discipline, d.reading]) assert.ok(Number.isInteger(x) && x >= 1 && x <= 255)
    assert.ok(d.discipline >= coachValue(-C234.zMax, 5) && d.discipline <= coachValue(C234.zMax, 5), `drawn within his reach: ${d.discipline}`)
  }
  // DEC-102: a slider with no stored row reads the neutral middle, never an extreme drawn from the id
  for (let id = 1; id <= 2000; id++) assert.deepEqual(coachCharacteristics({ id, stars: 7 }).style, [3, 3, 3, 3, 3, 3], `coach ${id}`)
  assert.deepEqual(v.style, [3, 3, 5, 3, 3, 3], 'his stored pressing, the middle elsewhere')
  assert.equal(C234.sliderDefault, 3)
})

test('WM-57 under a style: each slider shifted by his level − 3 before the rounding, passing style at his level', () => {
  assert.deepEqual(aiTactics(fit0), neutral)
  const style = { tempo: 5, width: 1, pressing: 4, lineHeight: 2, passingStyle: 1, mentality: 3 } as Tactics
  assert.deepEqual(aiTactics(fit0, style), style)
  assert.equal(aiTactics({ ...fit0, tempo: 1 }, style).tempo, 5, 'clamped at +2')
  assert.equal(aiTactics({ ...fit0, width: 0.4 }, style).width, 2, '1.5 × 0.4 − 2 = −1.4 rounds to −1')
})

test('the style term: style × the share of the five sliders played at his levels; 0 with no style', () => {
  const m: ManagerTerms = { formations: ['4-4-2'], develop: 0, motivate: 0, style: neutral }
  assert.equal(styleTerm(m, neutral), WM234.style)
  assert.equal(styleTerm(m, { ...neutral, tempo: 4, width: 2 } as Tactics), (WM234.style * 3) / 5)
  assert.equal(styleTerm({ ...m, style: null }, neutral), 0)
  assert.equal(styleTerm(null, neutral), 0)
})

test('discipline and reading: z around the centre, the card factor, the matchup factor and the first change', () => {
  assert.equal(characteristicZ(WM234.centre.discipline, 'discipline'), 0)
  assert.ok(Math.abs(characteristicZ(WM234.centre.reading + WM234.star, 'reading') - 1) < 1e-12)
  assert.equal(characteristicZ(WM234.centre.reading + 3 * WM234.star, 'reading'), WM234.zMax)
  assert.equal(characteristicZ(1, 'discipline'), -WM234.zMax)
  const none = sideCoach(null, '4-4-2', neutral)
  assert.deepEqual(none, { coach: 0, cardMult: 1, readMult: 1, subFrom: 65 })
  const t = coachStyle({ style: [3, 3, 3, 3, 3], discipline: WM234.centre.discipline + WM234.star, reading: WM234.centre.reading - 2 * WM234.star })
  const m: ManagerTerms = { formations: ['4-4-2'], develop: 0, motivate: 0, ...t }
  const s = sideCoach(m, '4-4-2', neutral)
  assert.ok(Math.abs(s.cardMult - (1 - WM234.card)) < 1e-12)
  assert.ok(Math.abs(s.readMult - (1 - 2 * WM234.matchup)) < 1e-12)
  assert.equal(s.subFrom, 70, 'a poor reader changes from 70')
  assert.equal(sideCoach({ ...m, reading: 1.4 }, '4-4-2', neutral).subFrom, 60, 'a good reader from 60')
  assert.ok(Math.abs(s.coach - (0.006 + WM234.style)) < 1e-12, 'knowledge term and the whole style term')
  // a manager with no style read (a pack without the style fields): no style term, factors 1
  assert.deepEqual(sideCoach({ formations: ['4-4-2'], develop: 0, motivate: 0 }, '4-4-2', neutral), { coach: 0.006, cardMult: 1, readMult: 1, subFrom: 65 })
})

test("a value follows the coach's stars and his evidence: base 5.75 at 7 stars, 0.5 less a star under; +2 reaches 7.0 at 7 stars, 0.25 less a star under; −2 sits 1.5 under the base", () => {
  assert.deepEqual({ base: C234.base, baseStars: C234.baseStars, perStar: C234.perStar, perZ: C234.perZ, top: C234.top, topPerStar: C234.topPerStar, zMax: C234.zMax },
    { base: 5.75, baseStars: 7, perStar: 0.5, perZ: 0.75, top: 7, topPerStar: 0.25, zMax: 2 })
  const url = 'https://en.wikipedia.org/wiki/X'
  const at = (stars: number, level: number) =>
    coachCharacteristics({ id: 1, stars, characteristics: [{ kind: 'reading', level, source: url, quote: 'q' }] }).reading
  const card = (stars: number) => [-2, -1, 0, 1, 2].map((l) => toStars(at(stars, l)))
  // the bases: 5.75, 4.75, 4.25 and 3.25
  assert.deepEqual([7, 5, 4, 2].map((s) => coachRating(0, s)), [5.75, 4.75, 4.25, 3.25])
  // a 7- or 6.5-star coach's card reads the same at each whole level, so the pack's 7.0s do not grow
  assert.deepEqual(card(7), [4, 5, 5.5, 6.5, 7], 'a 7-star coach')
  assert.deepEqual(card(6.5), [4, 4.5, 5.5, 6, 7], 'a 6.5-star coach')
  // "qualcuno di questi ha dei 6 o 6.5 su qualcosa": +2 reads 6.5 at 5 stars and 6.0 at 4, +1 5.5 at 5; −2 at 5 stars 3.0
  assert.deepEqual(card(5), [3, 4, 4.5, 5.5, 6.5], 'a 5-star coach')
  assert.deepEqual(card(4), [2.5, 3.5, 4, 5, 6], 'a 4-star coach')
  assert.equal(toStars(at(6, 2)), 6.5, 'no 7.0 under 6.5 stars')
  assert.deepEqual([-2, 0, 2].map((l) => coachRating(l, 2)), [1.75, 3.25, 5.75], 'a 2-star coach')
  assert.equal(coachValue(0, 7), Math.round(19 * (2 * 5.75 - 0.8)))
  assert.equal(coachValue(9, 7), coachValue(2, 7), 'z clamped at ±2')
  assert.equal(coachRating(2, 7), 7, 'the top at 7 stars')
  assert.equal(coachRating(-2, 0.5), 1, 'the bottom of the scale: base 2.5 at 0.5 stars, 1.5 under')
  for (let id = 1; id <= 200; id++) {
    const great = coachCharacteristics({ id, stars: 7 }), plain = coachCharacteristics({ id, stars: 4 })
    assert.ok(great.discipline > plain.discipline && great.reading > plain.reading, 'a drawn value follows the stars')
    assert.ok(Math.abs(toStars(great.reading) - 5.75) <= 1.25, `a value with no evidence near the base: ${toStars(great.reading)}`)
  }
  // the engine reads a value's z around the seated managers' mean, 1.5 stars a unit (163 and 165.1 on the new curve): a
  // great coach's best reading acts, his base reads above the mean and a 4-star coach's base below it
  assert.ok(characteristicZ(at(7, 2), 'reading') > 1 && characteristicZ(at(7, 0), 'reading') > 0 && characteristicZ(at(4, 0), 'reading') < 0)
  assert.ok(Math.abs(characteristicZ(WM234.centre.reading + WM234.star, 'reading') - 1) < 1e-12)
})
