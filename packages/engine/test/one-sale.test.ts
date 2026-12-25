// a clone of the user's club is sold once (rows in one-sale-rows.ts).
import { test } from 'node:test'

import { neg033 } from './one-sale-rows.ts'

test('NEG-033: of three bids for one of the user\'s clones, the refused accept is news and the next can be accepted; an agreed fee leaves the others open; a sale that falls through is news', neg033)
