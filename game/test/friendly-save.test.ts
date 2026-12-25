// PRT-044 through the worker host, from game/test/friendly-save-rows.ts.
import { test } from 'node:test'

import { prt044 } from './friendly-save-rows.ts'

test('PRT-044: a friendly the user plays is saved with no other command', { timeout: 300_000 }, prt044)
