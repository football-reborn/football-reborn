// VIS-033, WM-246: a window day's rumours, from rumours-rows.ts.
import { test } from 'node:test'

import { vis033 } from './rumours-rows.ts'

test('VIS-033: rumours come from talks or links, at most the cap a day, the same on a seed, and reading them changes nothing', vis033)
