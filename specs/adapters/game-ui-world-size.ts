// Executor for specs/game-ui-world-size.tsv: New Career's world size, page 145, each row a Playwright test of
// game/e2e/world-size.spec.ts read from the same report as specs/game-ui.tsv; UI-507 runs at three devices, each passing.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed, passedEach } from './game-ui.ts'

export const rows: RowExecutors = { 'UI-505': passed, 'UI-506': passed, 'UI-507': passedEach, 'UI-650': passedEach }
