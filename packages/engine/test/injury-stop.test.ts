// WM-160, WM-161: an injury at a stop never locks the followed match; a change made at once at a stop is taken back until play
// restarts. The rows of injury-stop-rows.ts.
import { test } from 'node:test'

import { mat133, mat134 } from './injury-stop-rows.ts'

test('MAT-133: an injured clone with no substitution left to replace him stays on the sheet, the stop does not wait, and play restarts with the side a clone short', mat133)
test('MAT-134: a change made at once at a stop, or a clone played short there, is taken back until play restarts, and the match is the one where it was never made', mat134)
