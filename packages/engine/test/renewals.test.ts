// the user renews any of his clones, at any time (WM-98, WM-99, WM-111); for a length that keeps his last season
// too. The rows live in renewal-rows.ts, shared with specs/adapters/renewals.ts.
import { test } from 'node:test'

import { ren001, ren002, ren003, ren004, ren005, ren006 } from './renewal-rows.ts'

test('REN-001: a renewal of a clone two seasons from his last, agreed, replaces the contract at once: the new wage from the next matchday played, the later last season; a youth agreement too', ren001)
test('REN-002: an offer whose last season is earlier than the contract\'s is invalid-length, on opening and on a counter; one that keeps it opens; a renewal agreed is own-clone', ren002)
test('REN-003: a renewal in the last season works as before: the old wage to the season\'s end, the new from the next', ren003)
test('REN-004: an AI club, and the harness for the user\'s club, still renews only clones in their last season', ren004)
test('REN-005: a renewal that keeps the contract\'s last season, at a lower wage, is agreed: the new wage from the next matchday played', ren005)
test('REN-006: a clone with five seasons to run has Renew contract and renews for 5 seasons only', ren006)
