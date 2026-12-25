// Executor for specs/game-ui-draw.tsv: To the draw, New draw and the club table's columns, and New draw keeping the
// first name (UI-677), each a Playwright test of game/e2e/new-draw.spec.ts read from the same report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(['UI-160', 'UI-161', 'UI-162', 'UI-163', 'UI-812', 'UI-677'].map((id) => [id, passed]))
