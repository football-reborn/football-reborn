// Executor for specs/game-ui-accessibility.tsv: what a screen reader, voice control and the keyboard find on every screen; each
// row one or more Playwright tests of game/e2e/accessibility.spec.ts and game/e2e/positions.spec.ts read from the same report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passedEach } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(
  [...Array.from({ length: 10 }, (_, i) => `UI-${3447 + i}`), 'UI-3480', 'UI-3481', 'UI-3491'].map((id) => [id, passedEach]),
)
