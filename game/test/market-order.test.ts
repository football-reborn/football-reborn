// UI-2878, the Market's Within your reach filter, withinReach, and the split of a head's order, inPositionFirst.
import test from 'node:test'

import { ui2878 } from './market-order-rows.ts'

test('UI-2878: withinReach leaves out the clones over the room but keeps a clone of the user\'s talks, and inPositionFirst puts out-of-position rows last', ui2878)
