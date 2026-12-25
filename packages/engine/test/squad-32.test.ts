// a squad holds up to 32 eligible clones (rows in squad-32-rows.ts).
import { test } from 'node:test'

import { mkt023, mkt024, mkt025 } from './squad-32-rows.ts'

test('MKT-023: a purchase that brings the buyer to 32 completes; one that would bring it to 33, pending arrivals counted, waits for a place', mkt023)
test('MKT-024: an AI club with 31 eligible clones plus pending signings opens talks, one with 32 does not', mkt024)
test('MKT-025: through the summer window a squad of 21 or 33 is a problem, one of 22 or 32 is not', mkt025)
