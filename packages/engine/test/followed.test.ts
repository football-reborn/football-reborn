// WM-160, WM-161: the followed match's rows, from followed-rows.ts.
import { test } from 'node:test'

import { car037, car038, car039, mat113, mat114, mat115, mat116, mat117, mat117e, mat118, mat121, mat150, vis029 } from './followed-rows.ts'

test('MAT-113: open-match then finish-match gives the world of play-matchday', mat113)
test('MAT-114: a change at a stop changes nothing played before it, and its minute draws as in a copy without it', mat114)
test('MAT-115: the followed match stops at half-time, on stop-match, at an injury and a sending-off of a user clone; result only never stops', mat115)
test('MAT-116: substitutions bring on bench clones, at most 3, and a clone that left never returns', mat116)
test("MAT-117: every action carries the export fields and no ability value; other matches record nothing but the user's division's", mat117)
test('MAT-117: the followed match builds every field of a chronicle but names and text', mat117e)
test("MAT-118: the goal minutes of the date's other matches, added minutes included, match their results", mat118)
test('CAR-037: open-match needs a matchday the user plays with a valid lineup; an open match rejects every other mutation', car037)
test('CAR-038: minute-behind, minute-past-end, not-in-a-stop and substitution-invalid', car038)
test('CAR-039: a followed match with stops and substitutions replays to the same world; a rejected match command changes nothing', car039)
test('VIS-029: the followed match read after every minute carries every field of the export the page reads', vis029)
test('MAT-121: slide marks only a ball lost in a contest, from a stream of its own that moves no other draw', mat121)
test('MAT-150: every shot off the woodwork or the wall names what follows, and the next action agrees with it', mat150)
