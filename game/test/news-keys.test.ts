// The teletext's names as keys to their cards: keyed splits the rows' segments where each person's text stands, so the grid can
// draw the name as a key and the reader can offer it as one button, while every row keeps its text and its length.
import assert from 'node:assert/strict'
import test from 'node:test'

import { answerLines, type PageContext } from '../src/components/news-page.ts'
import { cut, keyed, line, rowText, wrap, type Person, type Segment, type TtRow } from '../src/components/terminal.ts'
import type { AnswerView } from '../src/worker/protocol.ts'

/** A clone person, as keyed marks a segment. */
const clone = (id: number): Person => ({ kind: 'clone', id })

type KeyedSegment = Segment & { person?: Person; more?: boolean }
/** The segments of a row, with the person keyed adds. */
const segmentsOf = (row: TtRow): KeyedSegment[] => row.segments as KeyedSegment[]
/** The segments of a row that carry a person. */
const named = (row: TtRow): KeyedSegment[] => segmentsOf(row).filter((s) => s.person !== undefined)
/** Every row keeps the text it had before keyed. */
function expectSameText(before: readonly string[], after: readonly TtRow[], what: string): void {
  assert.deepEqual(after.map(rowText), before, `${what}: every row keeps its text`)
}
/** Every segment of a row except `keep` carries no person. */
function expectOnly(row: TtRow, keep: readonly KeyedSegment[], what: string): void {
  const others = segmentsOf(row).filter((s) => !keep.includes(s))
  assert.deepEqual(others.filter((s) => s.person !== undefined), [], `${what}: the other segments carry no person`)
}

test('a name at the start of a line and a name in the middle each split their segment, and every row keeps its text', () => {
  const bruno = clone(1)
  const ada = clone(2)
  const rows = [
    line('Bruno ABC signs for Northbay', ''),
    line('Eastvale signs Ada XYZ today', ''),
  ]
  const before = rows.map(rowText)
  const out = keyed(rows, [
    { person: bruno, text: 'Bruno ABC' },
    { person: ada, text: 'Ada XYZ' },
  ])
  assert.equal(out.length, rows.length, 'one row out for each row in')
  expectSameText(before, out, 'names at the start and in the middle')

  const first = named(out[0])
  assert.equal(first.length, 1, 'the first row holds one name segment')
  assert.equal(first[0].text, 'Bruno ABC', 'the first name is its own segment')
  assert.deepEqual(first[0].person, bruno, 'the first name carries Bruno')
  assert.notEqual(first[0].more, true, 'a name on one row is not a continuation')
  expectOnly(out[0], first, 'the first row')

  const second = named(out[1])
  assert.equal(second.length, 1, 'the second row holds one name segment')
  assert.equal(second[0].text, 'Ada XYZ', 'the second name is its own segment')
  assert.deepEqual(second[0].person, ada, 'the second name carries Ada')
  assert.notEqual(second[0].more, true, 'a name in the middle of one row is not a continuation')
  expectOnly(out[1], second, 'the second row')
})

test('a name over two wrapped rows carries its person on both words, more on the second, and the fee on the right carries none', () => {
  const person = clone(7)
  const fee = '12M'
  const prefix = 'a b c d e f g h i j k l m n'
  const text = `${prefix} Bruno ABC signs for Northbay`
  const wrapped = wrap(text, 37 - fee.length)
  assert.equal(wrapped[0], `${prefix} Bruno`, 'the test builds a name split between two wrapped rows')
  assert.equal(wrapped[1], 'ABC signs for Northbay', 'the test builds the second half of the name at the start of the second row')
  const rows = [
    line(wrapped[0], fee, 'text', 'deal:purchase-7-summer-1'),
    line(wrapped[1], '', 'text', 'deal:purchase-7-summer-1:1'),
  ]
  const before = rows.map(rowText)
  const out = keyed(rows, [{ person, text: 'Bruno ABC' }])
  expectSameText(before, out, 'a name over two rows')

  const first = named(out[0])
  assert.equal(first.length, 1, 'the first row holds the first word of the name')
  assert.equal(first[0].text, 'Bruno', 'the first word is its own segment')
  assert.deepEqual(first[0].person, person, 'the first word carries the person')
  assert.notEqual(first[0].more, true, 'the first word is not a continuation')
  expectOnly(out[0], first, 'the first wrapped row')
  const feeSegment = segmentsOf(out[0]).find((s) => s.text === fee)
  assert.ok(feeSegment, 'the fee is still a segment of the first row')
  assert.equal(feeSegment.person, undefined, 'the fee carries no person')

  const second = named(out[1])
  assert.equal(second.length, 1, 'the second row holds the second word of the name')
  assert.equal(second[0].text, 'ABC', 'the second word is its own segment')
  assert.deepEqual(second[0].person, person, 'the second word carries the person')
  assert.equal(second[0].more, true, 'the second word is marked as more of the same name')
  expectOnly(out[1], second, 'the second wrapped row')
})

test('a name cut with an ellipsis still carries its person', () => {
  const person = clone(3)
  const cutName = cut('Bruno ABC', 8)
  assert.equal(cutName, 'Bruno A…', 'the test cuts the name with an ellipsis')
  const rows = [line(cutName, '')]
  const before = rows.map(rowText)
  const out = keyed(rows, [{ person, text: 'Bruno ABC' }])
  expectSameText(before, out, 'a cut name')

  const hits = named(out[0])
  assert.equal(hits.length, 1, 'the cut name is one segment with the person')
  assert.equal(hits[0].text, cutName, 'the segment holds the cut text')
  assert.deepEqual(hits[0].person, person, 'the cut name carries the person')
  expectOnly(out[0], hits, 'the cut name row')
})

test('two people with the same text in one line take the first and second places in order', () => {
  const firstPerson = clone(4)
  const secondPerson = clone(5)
  const rows = [line('Bruno ABC meets Bruno ABC today', '')]
  const before = rows.map(rowText)
  const out = keyed(rows, [
    { person: firstPerson, text: 'Bruno ABC' },
    { person: secondPerson, text: 'Bruno ABC' },
  ])
  expectSameText(before, out, 'two people with one text')

  const hits = named(out[0])
  assert.equal(hits.length, 2, 'the line holds two name segments')
  assert.equal(hits[0].text, 'Bruno ABC', 'the first segment holds the name')
  assert.deepEqual(hits[0].person, firstPerson, 'the first person takes the first place')
  assert.equal(hits[1].text, 'Bruno ABC', 'the second segment holds the name')
  assert.deepEqual(hits[1].person, secondPerson, 'the second person takes the second place')
  expectOnly(out[0], hits, 'the repeated name row')
})

test('a name inside a longer word is no match, and a name whose first letter the line wrote as a capital is', () => {
  const person = clone(6)
  const inside = [line('Nada XYZ signs today', '')]
  const insideBefore = inside.map(rowText)
  const insideOut = keyed(inside, [{ person, text: 'Ada XYZ' }])
  expectSameText(insideBefore, insideOut, 'a name inside a longer word')
  assert.deepEqual(named(insideOut[0]), [], 'a name inside a longer word carries no person')

  const capital = [line('Ada XYZ signs today', '')]
  const capitalBefore = capital.map(rowText)
  const capitalOut = keyed(capital, [{ person, text: 'ada XYZ' }])
  expectSameText(capitalBefore, capitalOut, 'a name written with a capital first letter')
  const hits = named(capitalOut[0])
  assert.equal(hits.length, 1, 'the capitalised name is one segment')
  assert.equal(hits[0].text, 'Ada XYZ', 'the segment keeps the capital the line wrote')
  assert.deepEqual(hits[0].person, person, 'the capitalised name carries the person')
  expectOnly(capitalOut[0], hits, 'the capitalised name row')
})

test('a person whose text is not on the rows changes nothing', () => {
  const rows = [
    line('Bruno ABC signs for Northbay', ''),
    line('Eastvale 2–1 Northbay', '', 'text', 'round-0'),
  ]
  const out = keyed(rows, [{ person: clone(8), text: 'Ada XYZ' }])
  assert.deepEqual(out, rows, 'no name on the rows leaves them as they were')
  for (const row of out) assert.deepEqual(named(row), [], 'no segment carries a person')
})

test('a short name inside a longer one is not taken before the longer name, in either order', () => {
  const long = clone(1)
  const short = clone(2)
  const row = line('Bruno ABC Lima, Bruno ABC', '')
  const before = [rowText(row)]
  const orders: { person: Person; text: string }[][] = [
    [{ person: long, text: 'Bruno ABC Lima' }, { person: short, text: 'Bruno ABC' }],
    [{ person: short, text: 'Bruno ABC' }, { person: long, text: 'Bruno ABC Lima' }],
  ]
  for (const people of orders) {
    const out = keyed([row], people)
    expectSameText(before, out, 'a short name inside a longer one')
    const hits = named(out[0])
    assert.equal(hits.length, 2, 'the row holds two name segments')
    assert.equal(hits[0].text, 'Bruno ABC Lima', 'the longer name is its own segment')
    assert.deepEqual(hits[0].person, long, 'the longer name carries person 1')
    assert.equal(hits[1].text, 'Bruno ABC', 'the short name is its own segment')
    assert.deepEqual(hits[1].person, short, 'the short name carries person 2')
  }
})

test('one person listed twice holds the whole name on one row and the cut name on another', () => {
  const person = clone(9)
  const rows = [
    line('Bruno ABC', ''),
    line('Bruno A… · second', ''),
  ]
  const before = rows.map(rowText)
  const out = keyed(rows, [{ person, text: 'Bruno ABC' }, { person, text: 'Bruno ABC' }])
  expectSameText(before, out, 'one person listed twice')
  for (const row of out) {
    const hits = named(row)
    assert.equal(hits.length, 1, 'the row holds one name segment')
    assert.deepEqual(hits[0].person, person, 'the segment carries the person')
  }
  assert.equal(named(out[0])[0].text, 'Bruno ABC', 'the first row holds the whole name')
  assert.equal(named(out[1])[0].text, 'Bruno A…', 'the second row holds the cut name')
})

test('an answer that writes his name three times makes each of them a key', () => {
  const name = { firstName: 'Bruno', dnaCode: 'ABC', generation: 1, dnaName: null, dnaPrimeYear: null }
  const answer: AnswerView = {
    negotiationId: 1, answer: 'waiting', end: null, refusal: null, kind: 'purchase', cloneId: 12, name, sellerId: null, feeK: 650, joins: null, waits: null, nextSeason: false,
  }
  const c: PageContext = { clubs: [], mode: 'clone', userClubId: 3 }
  const firsts = answerLines(c, answer).flatMap(named).filter((s) => !s.more)
  assert.equal(firsts.length, 3, 'the sentence names him three times, each a key')
  for (const s of firsts) assert.deepEqual(s.person, clone(12), 'each place carries him')
})
