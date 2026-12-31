// Executor for specs/game-ui-market-list.tsv: Market › Search at the phone and the
// MatePad in landscape, each row a Playwright test of game/e2e/market-list.spec.ts read from the same report as specs/game-ui.tsv,
// but UI-2872, a purchase's status line by state, and UI-2878, the opening order, run here from game/test/market-status-rows.ts and
// game/test/market-order-rows.ts.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { ui2872 } from '../../game/test/market-status-rows.ts'
import { ui2878 } from '../../game/test/market-order-rows.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = {
  ...Object.fromEntries(['UI-2870', 'UI-2871', 'UI-2873', 'UI-2874', 'UI-2875', 'UI-2876', 'UI-2877', 'UI-3466', 'UI-3165', 'UI-3176', 'UI-3177'].map((id) => [id, passed])),
  'UI-2872': ui2872,   // rowStatus's texts by state, game/test/market-status-rows.ts
  'UI-2878': ui2878,   // affordableFirst's order, game/test/market-order-rows.ts
}
