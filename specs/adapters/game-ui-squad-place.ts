// Executor for specs/game-ui-squad-place.tsv (WM-41, WM-99): a full squad blocks no talks, an agreed deal waits for a free
// place, and the screens that say so. Each row is one or more Playwright tests of game/e2e/squad-place.spec.ts read from the same
// report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passedEach } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(
  ['UI-3160', 'UI-3161', 'UI-3162', 'UI-3163', 'UI-3164', 'UI-3462', 'UI-3463', 'UI-3465', 'UI-3490'].map((id) => [id, passedEach]),
)
