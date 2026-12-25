// UI-2502: an own goal's author is named in the scorers' lines, the newspaper's match report and the commentary.
import test from 'node:test'

import { ui2502 } from './own-goal-rows.ts'

test('UI-2502: an own goal names its author in the scorers, the report and the commentary', () => ui2502())
