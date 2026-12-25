// Executor for specs/game-ui-familiarity.tsv (WM-254): the bar of the squad's familiarity with the formation on Tactics, its
// values at New Career and its following of the key tapped; Playwright tests of game/e2e/familiarity.spec.ts read from the same report
// as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(['UI-740', 'UI-741'].map((id) => [id, passed]))
