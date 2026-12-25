// VIS-038: a clone's suspension in the squad and lineup views, from suspension-rows.ts.
import { test } from 'node:test'

import { vis038 } from './suspension-rows.ts'

test("VIS-038: the squad and lineup views give each clone the matches he still owes in his club's next match's competition", vis038)
