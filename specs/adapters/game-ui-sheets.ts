// Executor for specs/game-ui-sheets.tsv: the sheets and the player's card at the MatePad in landscape, centred
// over a black layer with their keys in view and the card above the tab bar, and unchanged at the phone; each row a Playwright
// test of game/e2e/sheets-tablet.spec.ts read from the same report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(['UI-2860', 'UI-2861', 'UI-2862', 'UI-2863', 'UI-2864'].map((id) => [id, passed]))
