// Executor for specs/game-ui-boards.tsv: the boards' screens, each row a Playwright test of game/e2e/boards.spec.ts read
// from the same report as specs/game-ui.tsv; UI-1011 is the Node test of the boards' texts, game/test/board-text-rows.ts.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { ui1011, ui1013 } from '../../game/test/board-text-rows.ts'
import { passed, passedEach } from './game-ui.ts'

export const rows: RowExecutors = {
  'UI-1000': passedEach,
  'UI-1001': passedEach,
  'UI-1002': passedEach,
  'UI-1003': passed,
  'UI-1004': passed,
  'UI-1005': passed,
  'UI-1006': passed,
  'UI-1007': passed,
  'UI-1008': passed,
  'UI-1009': passedEach,
  'UI-1010': passed,
  'UI-1011': ui1011,
  'UI-1012': passedEach,
  'UI-1013': ui1013,
  'UI-1014': passedEach,
  'UI-2960': passedEach,   // game/e2e/home-g286.spec.ts
  'UI-2967': passedEach,   // no empty band under a key's line on Home's summary panel, game/e2e/boards.spec.ts
  'UI-3445': passed,   // game/e2e/season-ties.spec.ts
}
