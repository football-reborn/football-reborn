// Rows of WM-24 and WM-20: an automatic lineup first fields the fewest clones Awkward, then the highest
// Σ slot value × match factor (+ the youth bonus with rotation). From lineup-roles-rows.ts.
import { test } from 'node:test'

import { mat170, mat171, mat172, mat173 } from './lineup-roles-rows.ts'

test('MAT-170: 4-4-2 fields no clone Awkward, with the goalkeeper in goal, the four defenders in the DF slots and the strong forward in a FW slot', mat170)
test('MAT-171: 4-4-2 fields exactly one clone Awkward, in a DF slot, the fewest and highest-total assignment with one Awkward fill', mat171)
test('MAT-172: fillLineup gives an injured DF slot to the best Competent clone, and with none fit to the strong forward, Awkward', mat172)
test('MAT-173: no lineup fields a clone Awkward where a candidate outside the eleven fills the slot Competent or better', mat173)
