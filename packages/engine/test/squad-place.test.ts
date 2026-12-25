// a full squad blocks no talks; an agreed deal waits for a free place (rows in squad-place-rows.ts).
import { test } from 'node:test'

import { neg050, neg051, neg052, neg053, neg054, neg055, neg056, neg057, neg058 } from './squad-place-rows.ts'

test('NEG-050: at 32 the user may open a purchase, a free agent, a loan and a pre-contract, counter and accept', neg050)
test('NEG-051: a purchase agreed at 32 waits with place 1, its fee counts in committedK and a second over it is refused', neg051)
test('NEG-052: two waiting deals complete oldest first at the user\'s releases, the squad never above 32', neg052)
test('NEG-053: a free agent and a loan agreed at 32 wait and complete at the user\'s releases, the loan with its share', neg053)
test('NEG-054: a sale completed in advance-window-day frees a place and the waiting deal completes in that command', neg054)
test('NEG-055: walk-away on a deal waiting for the user\'s place is accepted; one waiting for the seller\'s replacement is not', neg055)
test('NEG-056: a waiting deal closes squad-full at the deadline and after the last matchday', neg056)
test('NEG-057: an AI buyer at 32 waits with a place and completes as soon as a clone leaves, never above 32', neg057)
test('NEG-058: a save with agreed deals waiting for a place opens again, loans included', neg058)
