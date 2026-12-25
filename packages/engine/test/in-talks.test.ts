// a club may bid for a clone in another club's talks (rows in in-talks-rows.ts).
import { test } from 'node:test'

import { mkt026, mkt027, mkt028, mkt029 } from './in-talks-rows.ts'

test('MKT-026: during another club\'s personal terms the user\'s bid opens and is answered against the higher of the price and the agreed fee, and a yes leaves both in terms', mkt026)
test('MKT-027: a yes to a bid for a clone in another club\'s personal terms leaves the first club\'s talks open beside it', mkt027)
test('MKT-028: through the summer window AI clubs join personal terms only for a listed clone under WM-109, never past 3 AI bids', mkt028)
test('MKT-029: beside 3 AI bids the user\'s bid opens and a 4th AI club\'s would not; the bars that stay still refuse', mkt029)
