// WM-259: a Simulate-to run leaves chosen parts of the user's club to his manager for the run alone, CAR-074 and CAR-075 from simulation-rows.ts.
import { test } from 'node:test'

import * as rows from './simulation-rows.ts'

test('CAR-074: a simulation gives the user\'s formation, sliders, takers and eleven back, and a part always delegated stays the manager\'s', { timeout: 300_000 }, rows.car074)
test('CAR-075: a simulation targets window-end and next-window, rejects bad commands, and its journal replays', { timeout: 300_000 }, rows.car075)
