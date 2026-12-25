// WM-259: CAR-063 through the worker host, from game/test/autopilot-rows.ts.
import { test } from 'node:test'

import { car063 } from './autopilot-rows.ts'

test('CAR-063: simulate-to season-end runs on autopilot to the summary, the field is refused, and other targets stop at a waiting bid', { timeout: 300_000 }, car063)
