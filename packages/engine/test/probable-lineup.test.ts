// VIS-032: the pre-match's probable lineup, from probable-lineup-rows.ts.
import { test } from 'node:test'

import { vis032, vis037 } from './probable-lineup-rows.ts'

test("VIS-032: probable-lineup of the user's next opponent is the eleven it fields at the kick-off, and changes nothing", vis032)
test("VIS-037: probable-lineup also names the bench the club takes to the kick-off, and consumes no draw", vis037)
