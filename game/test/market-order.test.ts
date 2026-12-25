// UI-2878, the Market's opening order, affordableFirst.
import test from 'node:test'

import { ui2878 } from './market-order-rows.ts'

test('UI-2878: the Market opens with the clones within the room first, each group in its order', ui2878)
