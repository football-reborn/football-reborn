// Executor for specs/game-ui-matchpage.tsv (DEC-16): the match page's own keys and panels on the chronicle screen, each a row
// shared by Playwright tests of game/e2e/match-screen.spec.ts, match-marks.spec.ts, match-fullscreen.spec.ts and match-early.spec.ts at more than one size, read from the same report as
// specs/game-ui.tsv (match-condition.spec.ts); the rows of what the page draws over seeded matches, tests of game/e2e/match-plausible.spec.ts,
// match-counter.spec.ts and match-restarts.spec.ts; UI-979, UI-980 and UI-985, the record, commentary and report rows run here from game/test/counter-rows.ts; and the own-goal
// author rows in the scorers, the report and the commentary (UI-2502, game/test/own-goal.test.ts); the deflected shots are
// tests of match-deflections.spec.ts (UI-3153, UI-3151) and its commentary row runs from game/test/deflected-rows.ts (UI-3152).
import type { RowExecutors } from '../../scripts/conformance.ts'
import { commentaryCounters, recordCounters, reportCounters } from '../../game/test/counter-rows.ts'
import { ui3152 } from '../../game/test/deflected-rows.ts'
import { ui2502 } from '../../game/test/own-goal-rows.ts'
import { passedEach } from './game-ui.ts'

export const rows: RowExecutors = {
  'UI-2502': ui2502,
  ...Object.fromEntries(['UI-436', 'UI-437', 'UI-448', 'UI-449', 'UI-450', 'UI-451', 'UI-454', 'UI-455', 'UI-456', 'UI-460', 'UI-473', 'UI-476', 'UI-560', 'UI-561', 'UI-724', 'UI-725', 'UI-726', 'UI-727', 'UI-728', 'UI-873', 'UI-900', 'UI-902', 'UI-960', 'UI-1160', 'UI-1161', 'UI-1245', 'UI-1330', 'UI-2501', 'UI-2503', 'UI-981', 'UI-982', 'UI-983', 'UI-984', 'UI-3153', 'UI-3151'].map((id) => [id, passedEach])),
  'UI-3152': ui3152,
  'UI-979': recordCounters,
  'UI-980': commentaryCounters,
  'UI-985': reportCounters,
}
