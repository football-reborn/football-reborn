// Executor for specs/game-ui-new-career.tsv: New Career's pages and the drafts at the phone and
// at the MatePad in landscape; each row one Playwright test a size of game/e2e/new-career-g286.spec.ts, read from the same report
// as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passedEach } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(
  Array.from({ length: 12 }, (_, i) => `UI-31${String(i).padStart(2, '0')}`).map((id) => [id, passedEach]),
)
