// UI-2878, the Market's opening order, affordableFirst, and the split of a head's order, withinFirst.
import test from 'node:test'

import { ui2878 } from './market-order-rows.ts'

test('UI-2878: the Market opens with the clones within the room first, each group in its order, and withinFirst splits a head\'s order the same way', ui2878)
