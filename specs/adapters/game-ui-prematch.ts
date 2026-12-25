// Executor for specs/game-ui-prematch.tsv (DEC-16): the pre-match's manager line and formation head on both sides, at the phone
// and the MatePad; Playwright tests of game/e2e/prematch.spec.ts read from the same report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(['UI-2526', 'UI-2527'].map((id) => [id, passed]))
