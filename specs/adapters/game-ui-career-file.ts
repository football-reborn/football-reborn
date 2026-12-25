// Executor for specs/game-ui-career-file.tsv: a career's save exported as a file and imported as a new career, its
// refusals and the row's three keys, each a Playwright test of game/e2e/career-file.spec.ts read from the same report as
// specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(['UI-3404', 'UI-3405', 'UI-3406', 'UI-3407', 'UI-3408', 'UI-3409', 'UI-3444'].map((id) => [id, passed]))
