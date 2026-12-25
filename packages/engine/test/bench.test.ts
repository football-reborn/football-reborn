// WM-173, WM-180, WM-185: the user's bench, takers and emergency signings, from bench-rows.ts.
import { test } from 'node:test'

import { car040, car041, car042, car043, car044, mat050, mat051 } from './bench-rows.ts'

test('CAR-040: a named bench of 7 is accepted, each other case rejected with its problem; a bench clone injured blocks the matchday', car040)
test('CAR-041: auto-pick-lineup stores the WM-180 bench beside the eleven', car041)
test("CAR-042: takers' lists of club clones are accepted; an unknown, another club's or a duplicate clone and a fourth are rejected", car042)
test('CAR-043: a club short of 11 signs a free agent of the missing role at no fee; the auto answer signs WM-185 choice', car043)
test('CAR-044: with its market blocked the club promotes academy clones aged 15; the harness signs free agents', car044)
test('MAT-050: a set piece goes to the first listed clone on the pitch, else to the WM-173 fallback', mat050)
test('MAT-051: the user side substitutes only from its named bench', mat051)
