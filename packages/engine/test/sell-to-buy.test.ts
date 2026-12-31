// WM-312: an AI club that strongly wants a clone it cannot pay names one of its own to sell and waits for the sale's money.
import { test } from 'node:test'

import { money012, money013, money014, money015, money016, money017 } from './sell-to-buy-rows.ts'

test('MONEY-012: a chase is open from season 1, in a window, up to 4 days before its last, with a budget of 0 or more and a yes draw', money012)
test('MONEY-013: the target gains 12, costs over the fee limit, may be the user\'s clone; the cheapest sale covering the shortfall is named', money013)
test('MONEY-014: the chase opens at the first offer and W, the named clone is listed from the fee agreed, and no bid opens under W', money014)
test('MONEY-015: an over-budget chase asks the seller, a yes holds and completes when covered, a no closes insufficient-budget', money015)
test('MONEY-016: at the end of the talks a held chase closes insufficient-budget and the named clone leaves the list', money016)
test('MONEY-017: a world with hidden.sellId validates and round-trips; an off-grid sellId is refused', money017)
