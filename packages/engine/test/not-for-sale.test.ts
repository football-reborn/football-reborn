// WM-95: a clone marked "not for sale" draws AI bids only at or above his floor, and raises stay at the floor while marked.
// AI clubs mark a few of their own clones too. The rows live in not-for-sale-rows.ts, shared with specs/adapters/not-for-sale.ts.
import { test } from 'node:test'

import { mkt070, mkt071, mkt072, mkt073, mkt074, mkt075, mkt076, mkt077, mkt078, mkt079 } from './not-for-sale-rows.ts'

test('MKT-070: set-not-for-sale marks a clone and clears his listing, and listing him again clears the mark', mkt070)
test('MKT-071: notForSaleFloorK is the floor formula and a move clears the mark', mkt071)
test('MKT-072: AI bids for a marked clone open at or above his floor with hidden.notForSale', mkt072)
test('MKT-073: a club whose W is under the floor does not pick a marked clone and may open on another', mkt073)
test('MKT-074: a marked negotiation raises to today\'s floor or closes walked-away, and an older one keeps the old rule', mkt074)
test('MKT-075: clone rows and the clone card read notForSale, and the card hides the floor', mkt075)
test('MKT-076: AI clubs mark their top two by slot value, never a free agent, and hold nothing on the clone', mkt076)
test('MKT-077: each exclusion unmarks an AI marked clone and does not pass the mark to the third best', mkt077)
test('MKT-078: a bid under a marked AI clone\'s floor closes not-for-sale, and at or above it answers feeAnswer', mkt078)
test('MKT-079: marked AI clones keep their floor through the window, their marks move only with the club, and rows read notForSale', mkt079)
