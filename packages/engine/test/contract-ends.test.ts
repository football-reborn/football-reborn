// contract-end rows (CEN-001, CEN-002, CEN-003). The rows live in contract-ends-rows.ts, shared with
// specs/adapters/contract-ends.ts.
import { test } from 'node:test'

import { cen001, cen002, cen003, cen004 } from './contract-ends-rows.ts'

test('CEN-001: every clone\'s contract end holds its invariants over a harness-played 20-club career, with one expiry and one renewal at a rollover', cen001)
test('CEN-002: the same invariants hold when the user renews in the last season and early, and releases a clone, with each agreed', cen002)
test('CEN-003: on day 2 the day 1 issue still lists the renewed and released clones while the Home lists neither, and on day 3 the Home still lists the others', cen003)
test('CEN-004: a borrowed clone is out of the contracts ending and a clone lent out stays in them', cen004)
