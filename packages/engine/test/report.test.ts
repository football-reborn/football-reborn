// the match report's record, from report-rows.ts.
import { test } from 'node:test'

import { mat132 } from './report-rows.ts'

test('MAT-132: each league fixture of the user\'s division, simulated or followed, opens a report that tells the stored result from kick-off, until the next matchday', mat132)
