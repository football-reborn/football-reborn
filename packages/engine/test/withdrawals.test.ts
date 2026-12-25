// an offer can be withdrawn while the other side decides (WM-99, WM-258). The rows live in withdrawal-rows.ts, shared with
// specs/adapters/withdrawals.ts.
import { test } from 'node:test'

import { wdr001, wdr002, wdr003, wdr004, wdr005 } from './withdrawal-rows.ts'

test('WDR-001: the user withdraws on the other side\'s turn: a purchase, a signing and a renewal close walked-away, a countered bid for his clone rejected; counter and accept stay not-your-turn, as a seller\'s walk-away once the fee is agreed', wdr001)
test('WDR-002: an AI buyer withdraws a purchase for its role minimum once a signing of the role meets it, and not after a signing of another role or one that leaves it short', wdr002)
test('WDR-003: an AI buyer withdraws a purchase whose fee its budget less its committed fees no longer covers, on either side\'s turn, a sale of the user\'s clone told as fallen through; below 0 WM-90 ends it as before', wdr003)
test('WDR-004: a club\'s open bench bid counts in its bench cover, so a surplus clone whose slot values the open bid matches is no longer tried for need (4), while one who still beats the cover read with him on the bench is tried', wdr004)
test('WDR-005: after a signing of the role a bench bid is withdrawn only when its clone no longer beats the club\'s bench cover by 8 in a slot and exceeds no starter: a signing before the bid opened or one that leaves the cover unchanged withdraws nothing, a better bench clone does', wdr005)
