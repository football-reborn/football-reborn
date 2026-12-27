// otherTies (game/src/components/season-ties.ts, G368): whether a table has a tie on points beyond the user's own pair.
import assert from 'node:assert/strict'
import test from 'node:test'

import { otherTies } from '../src/components/season-ties.ts'

const row = (clubId: number, points: number) => ({ clubId, points })

test('a table with no tie on points has no other tie', () => {
  assert.equal(otherTies([row(1, 40), row(2, 39), row(3, 38)], null, 1), false)
})

test('the user\'s pair alone is not another tie', () => {
  const table = [row(1, 40), row(2, 40), row(3, 38), row(4, 37)]
  assert.equal(otherTies(table, { clubId: 2 }, 1), false)
})

test('a tie beside the user\'s pair, or a group of three around the user, is another tie', () => {
  const pair = [row(1, 40), row(2, 40), row(3, 38), row(4, 38)]
  assert.equal(otherTies(pair, { clubId: 2 }, 1), true)
  const three = [row(1, 40), row(2, 40), row(3, 40), row(4, 38)]
  assert.equal(otherTies(three, { clubId: 2 }, 1), true)
})

test('without a user tie, any tie on points counts', () => {
  assert.equal(otherTies([row(1, 40), row(2, 40), row(3, 38)], null, 1), true)
  assert.equal(otherTies([row(1, 40), row(2, 40), row(3, 38)], null, null), true)
  assert.equal(otherTies([row(1, 40), row(2, 39)], null, 1), false)
})
