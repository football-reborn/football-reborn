// Executor for specs/game-ui-asking.tsv (WM-310): the asking price of a listed clone on the player card, the Squad and
// lineup rows, Market › Search and the bids on Home, each a Playwright test of game/e2e/asking-price.spec.ts read from the same
// report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed, passedEach } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(['UI-2660', 'UI-2661', 'UI-2662', 'UI-2663', 'UI-2664', 'UI-2665', 'UI-2666', 'UI-2667', 'UI-3120', 'UI-3430'].map((id) => [id, id === 'UI-2660' || id === 'UI-3430' ? passedEach : passed]))   // UI-2660 and UI-3430 share one test
