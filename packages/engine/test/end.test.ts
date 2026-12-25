// WM-160: the match screen's End, from end-rows.ts.
import { test } from 'node:test'

import { mat131 } from './end-rows.ts'

test('MAT-131: a followed match ended with End, to half-time then to full time, gives the result and the events of the same match simulated', mat131)
