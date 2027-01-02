// a free agent signed on a matchday joins in the next window (rows in free-signing-rows.ts).
import { test } from 'node:test'

import { fsg001, fsg002, fsg003, fsg004, fsg005, fsg006, fsg007, fsg008, fsg009, fsg010, fsg011 } from './free-signing-rows.ts'

test('FSG-001: a free agent\'s signing opens on a matchday and joins at winter-window day 1', fsg001)
test('FSG-002: a free agent signed on matchday 25 joins at summer-window day 1 without retiring', fsg002)
test('FSG-003: a pending or open free-agent signing bars emergency choices and AI matchday attempts, and fills the squad cap', fsg003)
test('FSG-004: an AI club opens and agrees a free agent\'s signing on a matchday, joining at winter-window day 1', fsg004)
test('FSG-005: three AI clubs may hold signing talks with one free agent and the user is not held back', fsg005)
test('FSG-006: three AI clubs\' signing talks answer together on day 3 and the highest agreed score wins', fsg006)
test('FSG-007: a free agent hears a signing on the next matchday, at once on the deadline day, and on window day 1 from matchday 19', fsg007)
test('FSG-008: a free agent\'s refusal ends the signing at once before the hearing days pass', fsg008)
test('FSG-009: a winning signing at 32 waits for a place, closes rivals chose-other and bars another opening', fsg009)
test('FSG-010: an AI club short of a role minimum prefers a free agent in no talks to a better one in talks', fsg010)
test('FSG-011: an AI club tries a free agent as an upgrade on half its fee limit, and a club clone with the same wage is not tried', fsg011)
