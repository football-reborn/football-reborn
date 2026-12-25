// an AI buyer stronger than a clone's club reads his gain with an age term in WM-109's needs (3) and (4). The rows live
// in buy-age-rows.ts, shared with specs/adapters/market-buy-age.ts.
import { test } from 'node:test'

import { mkt047, mkt048, mkt049 } from './buy-age-rows.ts'

test('MKT-047: buyAge reads the age points times the strength gap, 0 for a free agent, a no-stronger buyer or no lineup', mkt047)
test('MKT-048: a negative point at 35 passes over a veteran for a younger clone of slightly lower gain; a no-stronger club still takes him', mkt048)
test('MKT-049: a positive point at 21 lifts an under-gain club or listed clone over the bar; a negative term takes a listed gain under listedGainOver', mkt049)
