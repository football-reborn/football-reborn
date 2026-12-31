// Executor for specs/game-ui-honours.tsv: Tables' roll of honour, a finished season's winner and top scorers, the clubs by
// titles, the all-time scorers and a past season's final table in a sheet, and a cup's roll of honour, each a Playwright test
// of game/e2e/honours.spec.ts read from the same report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(['UI-3469', 'UI-3470', 'UI-3471'].map((id) => [id, passed]))
