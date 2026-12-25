// the deadline day's waves of openings and fast rounds (rows in deadline-waves-rows.ts).
import { test } from 'node:test'

import { mkt033, mkt034 } from './deadline-waves-rows.ts'

test('MKT-033: on the deadline day a club whose talks ended opens again in the next wave, at most 2 a wave over 3 waves', mkt033)
test('MKT-034: the deadline day\'s waves raise its share of the window deals of the harness career by 3 points or more', mkt034)
