// WM-262: CAR-065 and PRT-043 through the worker host, from game/test/cup-day-host-rows.ts.
import { test } from 'node:test'

import { car065, prt043 } from './cup-day-host-rows.ts'

test('CAR-065: the cup day in simulate-to, its progress pushes, cancel and save', { timeout: 300_000 }, car065)
test('PRT-043: the cup day entered, saved, resumed and followed', { timeout: 300_000 }, prt043)
