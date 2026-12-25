// WM-160, WM-162, WM-234: the user's manager makes the changes in a match he does not follow; the rows of unfollowed-rows.ts.
import { test } from 'node:test'

import { mat135, mat136, mat137, mat138 } from './unfollowed-rows.ts'

test("MAT-135: a match of the user's played with Result only makes his manager's changes, with his lineup, bench and sliders", mat135)
test("MAT-136: his side's first change comes at his manager's minute of WM-234, 60 for a good reader and 70 for a poor one", mat136)
test('MAT-137: a match he follows to its end makes no change he did not make', mat137)
test("MAT-138: Simulate to plays each of his matches with his manager's changes", mat138)
