// Executor for specs/game-ui-swipe.tsv: a finger's vertical swipe that starts on a table or on a list inside a page scrolls
// the page, each row a Playwright test of game/e2e/swipe.spec.ts at the phone and one at the MatePad in portrait, read from the
// same report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passedEach } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(['UI-438', 'UI-439', 'UI-440', 'UI-441'].map((id) => [id, passedEach]))
