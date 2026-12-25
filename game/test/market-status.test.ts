// UI-2872, the one-line status of a purchase's row in the Market's search, by state.
import test from 'node:test'

import { ui2872 } from './market-status-rows.ts'

test('UI-2872: the Market row\'s status line reads each state of a purchase\'s talks', ui2872)
