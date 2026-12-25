// the free budget takes the expected revenue above the line off WM-95's dear-starter test (rows in wage-line-rows.ts).
import { test } from 'node:test'

import { mkt046 } from './wage-line-rows.ts'

test('MKT-046: an AI club lists its dear starters only while 38 × its wage bill exceeds 68% of expected revenue plus its free budget', mkt046)
