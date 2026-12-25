// VIS-039, DEC-37: the event view of a purchase or signing of the user's agreed carries the reveal's level, from reveal-rows.ts.
import { test } from 'node:test'

import { vis039 } from './reveal-rows.ts'

test('VIS-039: the event view of a purchase, pre-agreement or free-agent signing of the user\'s agreed carries the level of its clone\'s legend, 0 below stature 6, and no view before the agreement carries one', vis039)
