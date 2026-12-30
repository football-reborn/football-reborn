// Executor for specs/game-ui-renewals.tsv: the renewal block after a failed talk, the academy mark on an expiring youth agreement,
// and a renewal refused for his place, each a Playwright test of game/e2e/renewals.spec.ts read from the same report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(['UI-3457', 'UI-3458', 'UI-3459'].map((id) => [id, passed]))
