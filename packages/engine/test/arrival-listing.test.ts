// an AI club does not list a clone who joined it this season (rows in arrival-listing-rows.ts).
import { test } from 'node:test'

import { mkt040, mkt041, mkt042 } from './arrival-listing-rows.ts'

test('MKT-040: a clone an AI club buys is on no list of its club for the rest of the season, whatever WM-95\'s conditions', mkt040)
test('MKT-041: after the rollover the same clone is listed by WM-95\'s conditions as every other clone', mkt041)
test('MKT-042: the user may list and unlist a clone who joined his club this season, marked next season; under the harness the AI rule does not list him', mkt042)
