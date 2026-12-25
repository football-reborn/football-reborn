// WM-161, WM-162: a substitution is made only when play is stopped; the rows of stoppage-rows.ts.
import { test } from 'node:test'

import { mat123, mat124, mat125, mat126, mat127, mat151, mat152 } from './stoppage-rows.ts'

test("MAT-123: a change called at the user's stop is made at the first stoppage of play after it, from the next action; one withdrawn is never made", mat123)
test('MAT-124: a substitution at half-time or at an injury stop is made at once', mat124)
test("MAT-125: an AI side's change is called at its minute and made at the first stoppage of play after it", mat125)
test('MAT-126: a followed match with stops and no change of the user\'s gives the world of the same match followed with no stop', mat126)
test('MAT-127: a clone hurt with the ball in play: the side in possession puts it out, his change and every change called are made there, and the other side restarts with a throw-in', mat127)
test('MAT-151: a followed match stops for an injury of the user\'s right after the action that hurt him, or before the minute\'s first action, and plays the minute\'s other actions after the stop', mat151)
test('MAT-152: a followed match stops for a sending-off of the user\'s right after the action of the card, and plays the minute\'s other actions after the stop', mat152)
