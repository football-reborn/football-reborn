// WM-257; UMG-021…UMG-033: the parts the user leaves to his manager, from delegation-rows.ts.
import { test } from 'node:test'

import * as rows from './delegation-rows.ts'

test('UMG-021: the lineup left to the manager is WM-24\'s with WM-75\'s rotation at every kick-off, in the user\'s formation', { timeout: 300_000 }, rows.umg021)
test('UMG-022: the captains and takers left to the manager are WM-194\'s and WM-173\'s on the eleven that plays', { timeout: 300_000 }, rows.umg022)
test('UMG-023: the tactics left to the manager are WM-255\'s formation at a league or cup kick-off, WM-228\'s at a friendly, and WM-57\'s sliders', { timeout: 300_000 }, rows.umg023)
test('UMG-024: with no switch on, the user\'s lineup, takers and sliders play as he set them', rows.umg024)
test('UMG-025: a command that changes a part left to the manager is rejected delegated', rows.umg025)
test('UMG-026: a part switched off stays as the manager last chose it', rows.umg026)
test('UMG-027: two careers on one seed with the same commands make the same choices', rows.umg027)
test('UMG-028: the autopilot leaves all three parts to the manager and plays WM-255\'s formation with no switch on', rows.umg028)
test('UMG-029: with the lineup left to the manager and the captains not, a set-lineup that changes only the captains is accepted', rows.umg029)
test('UMG-030: the formation the manager makes the club kick off in is the one its familiarity counts by WM-254', { timeout: 300_000 }, rows.umg030)
test('UMG-031: with the lineup the user\'s, the manager\'s sliders and takers are those of the eleven that plays, two banned starters left out', { timeout: 300_000 }, rows.umg031)
test('UMG-032: the first clones of WM-173\'s auto-pick lists follow WM-173\'s class shares over the matchday-1 league lineups', { timeout: 300_000 }, rows.umg032)
test('UMG-033: a class far enough above the others on the attribute still comes first in WM-173\'s penalty list', rows.umg033)
