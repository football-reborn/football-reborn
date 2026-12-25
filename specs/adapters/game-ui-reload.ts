// Executor for specs/game-ui-reload.tsv: the leave dialog and the pull-to-refresh guard, each a Playwright test of
// game/e2e/reload.spec.ts read from the same report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(['UI-167', 'UI-168', 'UI-169'].map((id) => [id, passed]))
