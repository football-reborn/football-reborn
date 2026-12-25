// Executor for specs/game-ui-stops.tsv (DEC-16): the stops of a followed match on the chronicle screen and their sheet,
// and End's run to half-time or full time, each a Playwright test of game/e2e/own-stops.spec.ts or match-end.spec.ts read from the same
// report as specs/game-ui.tsv, but UI-385, the record the page plays, run here from game/test/pitch-rows.ts. UI-790 is two tests, one with
// substitutions left and one with none, each to pass. UI-1272, the Simulate to sheet's End of the window inside a window, in
// game/e2e/own-stops.spec.ts. UI-3121, the formation's order in the sheet and the page's line-ups after a swap.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { lapsedAtFullTime } from '../../game/test/pitch-rows.ts'
import { ui2965 } from '../../game/test/simulate-lines-rows.ts'
import { passed, passedEach } from './game-ui.ts'

export const rows: RowExecutors = {
  ...Object.fromEntries(['UI-509', 'UI-432', 'UI-433', 'UI-434', 'UI-435', 'UI-403', 'UI-425', 'UI-508', 'UI-424', 'UI-382', 'UI-383', 'UI-384', 'UI-464', 'UI-465', 'UI-466', 'UI-479', 'UI-480', 'UI-481', 'UI-482', 'UI-483', 'UI-1272', 'UI-976'].map((id) => [id, passed])),
  'UI-385': lapsedAtFullTime,   // the record the page plays, run here from game/test/pitch-rows.ts
  'UI-790': passedEach,   // with substitutions left and with none
  'UI-3121': passed,   // the formation's order after a swap, in the sheet and the page's line-ups
  'UI-2964': passedEach,   // the Simulate sheet's lines, game/e2e/home-g286.spec.ts
  'UI-2965': ui2965,   // simulateLine's texts by phase, game/test/simulate-lines-rows.ts
  'UI-3150': passedEach,   // Simulate to Next window in the second half stops at the season review, game/e2e/simulate-season-end.spec.ts
}
