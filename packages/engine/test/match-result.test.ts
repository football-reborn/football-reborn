// VIS-044: a played match's stored result, from match-result-rows.ts.
import { test } from 'node:test'

import { vis044 } from './match-result-rows.ts'

test('VIS-044: match-result gives a played league fixture or cup match its stored result, and changes nothing', vis044)
