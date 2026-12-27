// VIS-039, DEC-37, G367: an immediate purchase or signing carries the reveal on its completion; a pre-agreement or pre-contract carries it on the transfer-news of its arrival, from reveal-rows.ts.
import { test } from 'node:test'

import { vis039 } from './reveal-rows.ts'

test('VIS-039: an immediate purchase or free-agent signing of the user\'s carries the reveal on completion, a pre-agreement or pre-contract carries it on arrival, 0 below stature 6, and no view before the agreement carries one', vis039)
