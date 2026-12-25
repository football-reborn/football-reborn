// An AI club bids for a clone whose join chance passes its need's bar (rows in no-dead-bids-rows.ts).
import { test } from 'node:test'

import { neg034 } from './no-dead-bids-rows.ts'

test('NEG-034 (amended): every purchase and signing an AI club opens is for a clone whose join chance, as the buyer sees it, passes the bar of its need', neg034)
