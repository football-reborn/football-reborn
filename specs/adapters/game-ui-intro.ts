// Executor for specs/game-ui-intro.tsv: the game opens on the start mockup's intro, each row a Playwright test of
// game/e2e/intro.spec.ts read from the same report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(['UI-550', 'UI-551', 'UI-552', 'UI-553', 'UI-554', 'UI-3472'].map((id) => [id, passed]))
