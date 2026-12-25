// Transfers lists each heading's deals from the highest fee down, the deals with no fee last (rows in transfers-order-rows.ts).
import test from 'node:test'

import { ui670, ui671, ui672 } from './transfers-order-rows.ts'

test('UI-670: a window\'s deals from the highest fee down, equal fees the latest first, then the deals with no fee by wage', ui670)
test('UI-671: each window\'s first page holds its 25 biggest fees, and each More the next 25 in the same order', ui671)
test('UI-672: the user\'s club\'s deals under their own heading in the same order', ui672)
