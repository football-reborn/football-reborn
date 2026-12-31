// young clones' renewals (WM-97, WM-98), rows in renewal-young-rows.ts.
import { test } from 'node:test'

import { neg062, neg063, neg064, neg065, neg066, neg067 } from './renewal-young-rows.ts'

test('NEG-062: a clone under 20 is never unsettled and agrees a renewal at his demand; one 20 or more with the same record refuses as unsettled', neg062)
test('NEG-063: a renewal that ended on window day d opens again on day d + 3 with the same reservation wage', neg063)
test('NEG-064: a youth agreement\'s first contract takes 0.9 of rw and keeps the 70% floor limit', neg064)
test('NEG-065: a youth agreement in its last season is in the contracts ending list and in the contracts query, marked academy', neg065)
test('NEG-066: the card\'s renewalBlock names the reason and whether it opens on a day, the next matchday or after the window', neg066)
test('NEG-067: an unsettled clone refuses by a chance that falls as he starts more, the same for the same talks', neg067)
