// WM-255: an AI club chooses its kick-off formation with its opponent in view, from opponent-rows.ts.
import { test } from 'node:test'

import { coa028, coa029, coa030 } from './opponent-rows.ts'

test('COA-028: an AI club kicks off in WM-255\'s lineup against its opponent\'s WM-228 auto-lineup', coa028)
test('COA-029: WM-255\'s cover, shape and matchup terms', coa029)
test('COA-030: WM-255\'s lineup on the first cup date and the probable-lineup query', coa030)
