// CAR-076 (WM-180), from bench-order-rows.ts.
import { test } from 'node:test'

import { car076 } from './bench-order-rows.ts'

test('CAR-076: the automatic bench stands by position, the user\'s own order is kept', car076)
