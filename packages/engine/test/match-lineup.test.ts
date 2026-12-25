// WM-160, WM-24: the user's formation and slots at a stop, from match-lineup-rows.ts.
import { test } from 'node:test'

import { mat122 } from './match-lineup-rows.ts'

test('MAT-122: set-match-lineup at a stop changes the formation and slots from the next minute, refuses a wrong one, moves no stream and replays', mat122)
