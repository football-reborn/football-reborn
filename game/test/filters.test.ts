// The folded filter panel: the Filters button counts the panel's filters that are set and sums them up on one line; the role chips
// stay outside the panel, so the role is neither counted nor summed up.
import assert from 'node:assert/strict'
import test from 'node:test'

import { marketFilters, squadFilters } from '../src/app/filters.ts'
import { en } from '../src/i18n/en.ts'
import { NO_MARKET_FILTER, availabilityRows, expiringRow, marketFilter } from '../src/stores/market.ts'
import type { CloneRowView } from '../src/worker/protocol.ts'

test('an empty Market panel counts nothing and says so', () => {
  assert.deepEqual(marketFilters({ ...NO_MARKET_FILTER, role: 'D' }), { count: 0, summary: en['filters.none'], said: en['filters.none'] })
})

test('each Market filter set is counted once and named in the summary, in the panel\'s order', () => {
  const f = { ...NO_MARKET_FILTER, role: 'F' as const, position: 'CFW' as const, freeOnly: true, minAge: 18, maxAge: 24, maxValueK: 2500, maxWageSeasonK: 400, listedOnly: true }
  const { count, summary } = marketFilters(f)
  assert.equal(count, 6)   // the two availability boxes are one filter
  assert.equal(summary, 'CFW · Age 18–24 · Value up to ₵2.5M · Wage up to ₵400k a season · For sale, Free agents')
})

test('one age bound alone, and free agents (a switch beside For sale since the club filter went), read as such', () => {
  assert.equal(marketFilters({ ...NO_MARKET_FILTER, minAge: 30, freeOnly: true }).summary, 'Age 30 or older · Free agents')
  assert.equal(marketFilters({ ...NO_MARKET_FILTER, maxAge: 21 }).summary, 'Age 21 or younger')
  assert.equal(marketFilters({ ...NO_MARKET_FILTER, maxValueK: 0 }).count, 1)
})

test('For loan is a third availability box, joined after the other two, still one filter', () => {
  assert.deepEqual(marketFilters({ ...NO_MARKET_FILTER, loanOnly: true }), { count: 1, summary: 'For loan', said: 'For loan' })
  assert.deepEqual(marketFilters({ ...NO_MARKET_FILTER, listedOnly: true, freeOnly: true, loanOnly: true }), { count: 1, summary: 'For sale, Free agents, For loan', said: 'For sale, Free agents, For loan' })
})

test('Contract ending is a fourth availability box, OR\'d with the other three, and the engine gets no availability box', () => {
  assert.deepEqual(marketFilters({ ...NO_MARKET_FILTER, expiringOnly: true }), { count: 1, summary: 'Contract ending', said: 'Contract ending' })
  assert.deepEqual(marketFilters({ ...NO_MARKET_FILTER, listedOnly: true, freeOnly: true, loanOnly: true, expiringOnly: true }),
    { count: 1, summary: 'For sale, Free agents, For loan, Contract ending', said: 'For sale, Free agents, For loan, Contract ending' })
  assert.deepEqual(marketFilter({ ...NO_MARKET_FILTER, expiringOnly: true }), {})
  assert.deepEqual(marketFilter({ ...NO_MARKET_FILTER, loanOnly: true, expiringOnly: true, listedOnly: true }), {})
  assert.deepEqual(marketFilter({ ...NO_MARKET_FILTER, listedOnly: true }), { listedOnly: true })
  assert.deepEqual(marketFilter({ ...NO_MARKET_FILTER, freeOnly: true }), { freeAgents: true })
})

test('Contract ending keeps the clones at a club in their contract\'s last season, not in the academy, and OR\'s with the other boxes', () => {
  const row = (o: Partial<CloneRowView>): CloneRowView => ({
    kind: 'clone-row', cloneId: 1, name: { firstName: 'Ada', dnaCode: 'TST', generation: 1, dnaName: null, dnaPrimeYear: null },
    shirt: null, role: 'D', age: 24, mainPosition: 'CDF', categories: [], injuredFor: 0, academy: false, clubId: 2,
    marketValueK: 1000, wageK: 10, contractEnd: 1, listed: false, askingK: null, condition: 100, suspendedFor: 0, ...o,
  })
  const rows = [
    row({ cloneId: 1 }),
    row({ cloneId: 2, contractEnd: 2 }),
    row({ cloneId: 3, academy: true }),
    row({ cloneId: 4, clubId: null }),
    row({ cloneId: 5, listed: true }),
    row({ cloneId: 6, contractEnd: 2, loanListed: true }),
  ]
  const f = { ...NO_MARKET_FILTER, expiringOnly: true }
  assert.deepEqual(availabilityRows(rows, f, 1).map((r) => r.cloneId), [1, 5])
  assert.equal(expiringRow(rows[3], 1), false, 'free agents do not match')
  assert.equal(expiringRow(rows[2], 1), false, 'academy clones do not match')
  assert.deepEqual(availabilityRows(rows, { ...f, freeOnly: true }, 1).map((r) => r.cloneId), [1, 4, 5])
  assert.deepEqual(availabilityRows(rows, { ...f, loanOnly: true }, 1).map((r) => r.cloneId), [1, 5, 6])
  assert.deepEqual(availabilityRows(rows, NO_MARKET_FILTER, 1).map((r) => r.cloneId), [1, 2, 3, 4, 5, 6])
})

test('the Squad panel counts the position and names it; the sort is on the table\'s heads', () => {
  assert.deepEqual(squadFilters(null), { count: 0, summary: en['filters.none'], said: en['filters.none'] })
  assert.deepEqual(squadFilters('LMF'), { count: 1, summary: 'LMF', said: en['position-name.LMF'] })
})

test('each role chip offers its own positions, the All chip every one, and the roles together cover the 17 slots once', async () => {
  const { ROLE_SLOTS, positionFits } = await import('../src/stores/market.ts')
  assert.deepEqual(ROLE_SLOTS.P, ['GK'])
  assert.equal(positionFits('P', 'CDF'), false)
  assert.equal(positionFits('D', 'CDF'), true)
  assert.equal(positionFits('M', 'CDF'), false)
  assert.equal(positionFits('F', 'GK'), false)
  assert.equal(positionFits(null, 'GK'), true)
  assert.equal(new Set(Object.values(ROLE_SLOTS).flat()).size, 17)
})
