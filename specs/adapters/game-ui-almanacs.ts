// Executor for specs/game-ui-almanacs.tsv: New Career's almanacs, each row a Playwright test of game/e2e/almanacs.spec.ts (UI-485 of almanac.spec.ts) read
// from the same report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(['UI-484', 'UI-485', 'UI-486', 'UI-487', 'UI-488', 'UI-489', 'UI-490', 'UI-491', 'UI-492', 'UI-493', 'UI-494', 'UI-515', 'UI-516', 'UI-780', 'UI-781', 'UI-782', 'UI-783', 'UI-784', 'UI-872', 'UI-978'].map((id) => [id, passed]))
