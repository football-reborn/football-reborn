// WM-97's past term, a clone's score of a move + 0.3 when his legend played for the buyer. The rows live in
// former-club-rows.ts, shared with specs/adapters/former-clubs.ts.
import { test } from 'node:test'

import { neg040, neg041, neg042, neg043 } from './former-club-rows.ts'

test('NEG-040: a purchase by the user\'s club and by an AI club of the user\'s clone scores + 0.3 for the buyer the legend played for, not a third club or another legend', neg040)
test('NEG-041: a free agent\'s signing by the user\'s club and by an AI club scores + 0.3 for the buyer his legend played for, not another club', neg041)
test('NEG-042: a pre-contract on matchday 30 scores WM-97\'s score + 0.3 + preContractTime for the buyer the legend played for', neg042)
test('NEG-043: a club\'s chance counts the past once, the reason names no past, and the card, negotiations and transfers views are unchanged', neg043)
