// Executor for specs/game-ui-teletext.tsv: the teletext pages at the phone
// and at the MatePad in landscape; each row one or more Playwright tests of game/e2e/teletext-lines.spec.ts read from the same
// report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passedEach } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(
  ['UI-3000', 'UI-3001', 'UI-3002', 'UI-3003', 'UI-3004', 'UI-3005', 'UI-3006', 'UI-3007'].map((id) => [id, passedEach]),
)
