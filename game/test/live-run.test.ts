// CAR-066 through the worker host, from game/test/live-run-rows.ts.
import { test } from 'node:test'

import { car066 } from './live-run-rows.ts'

test('CAR-066: every step of simulate-to season-end pushes a live round of the user\'s division', { timeout: 300_000 }, car066)
