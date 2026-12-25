// purchases agreed outside a window (WM-245). The rows live in pre-agreement-rows.ts, shared with specs/adapters.
import { test } from 'node:test'

import { matchdayFreeAgentNumber, mkt016, mkt017, mkt018, mkt019, mkt020, mkt021, neg029, neg030, nws029, vis031 } from './pre-agreement-rows.ts'

test('NEG-029: a purchase agreed on a matchday is a pending transfer; the clone moves and the fee is paid as winter-window day 1 opens', neg029)
test('NEG-030: the fee of a pending arrival is committed: offers, accepts, AI completions and the AI plan read the budget less it', neg030)
test('MKT-016: pending arrivals count against the buyer\'s 30, pending departures against the seller\'s minimums', mkt016)
test('MKT-017: a pending clone is in no other talks: no purchase, renewal, AI opening, forced sale, release or expiry', mkt017)
test('MKT-018: summer transfers lapse with no fee when the clone retired or left the seller, and complete after skipping the expiry', mkt018)
test('MKT-019: AI clubs open on matchdays only at their rate, one purchase at most, for an upgrade or bench cover', mkt019)
test('MKT-020: bids for the user\'s clones between the windows open on a quarter of the matchdays, one at most, none while one is open', mkt020)
test('MKT-021: the rollover\'s AI upkeep counts the summer window\'s pending arrivals against the 30 and leaves its departures out of the minimums', mkt021)
test('NWS-029: a pre-agreement item at agreement and a purchase item as the window opens', nws029)
test('VIS-031: counters, finances, card, squad, negotiations and transfers views of pending transfers', vis031)
test('a free agent an AI club agrees on a matchday joins as the window opens and wears a free number of his role from his arrival (WM-147, WM-245)', matchdayFreeAgentNumber)
