// Executor for specs/game-ui-competitions.tsv: the Competitions tab, the competition label, the season's moments and a Home
// of the present, Playwright tests of game/e2e/competitions.spec.ts read from the same report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(['UI-652', 'UI-653', 'UI-654', 'UI-655', 'UI-656', 'UI-657', 'UI-658', 'UI-909', 'UI-962'].map((id) => [id, passed]))
