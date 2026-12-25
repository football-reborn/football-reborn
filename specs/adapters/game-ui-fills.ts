// Executor for specs/game-ui-fills.tsv: the Home's panel of the lineup fills the user's eleven records when a starter left,
// was injured or was suspended, and the Squad pitch's mark of each taker on the first visit after the fill (UI-2800…UI-2803,
// game/e2e/lineup-fills.spec.ts). Playwright tests read from the same report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(['UI-2800', 'UI-2801', 'UI-2802', 'UI-2803'].map((id) => [id, passed]))
