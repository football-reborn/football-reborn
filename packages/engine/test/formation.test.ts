// WM-24, WM-173, WM-194: the formation set on Tactics, the auto-pick in it, the captains' list, from formation-rows.ts.
import { test } from 'node:test'

import { car045, car046, car047, mat119 } from './formation-rows.ts'

test('CAR-045: set-formation carries the eleven onto the new formation, nobody dropped and no slot empty', car045)
test('CAR-046: auto-pick-lineup keeps the formation and fills the eleven, the bench, three captains and the takers', car046)
test('MAT-119: the first listed captain wears the armband, then the next listed one on the pitch, then the best leader', mat119)
test('CAR-047: the eleven, bench, captains and takers are always full; a starter who leaves or is injured is replaced in his slot', car047)
