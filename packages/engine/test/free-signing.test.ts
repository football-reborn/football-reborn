// a free agent signed on a matchday joins in the next window (rows in free-signing-rows.ts).
import { test } from 'node:test'

import { fsg001, fsg002, fsg003, fsg004 } from './free-signing-rows.ts'

test('FSG-001: a free agent\'s signing opens on a matchday and joins at winter-window day 1', fsg001)
test('FSG-002: a free agent signed on matchday 25 joins at summer-window day 1 without retiring', fsg002)
test('FSG-003: a pending or open free-agent signing bars emergency choices and AI matchday attempts, and fills the squad cap', fsg003)
test('FSG-004: an AI club opens and agrees a free agent\'s signing on a matchday, joining at winter-window day 1', fsg004)
