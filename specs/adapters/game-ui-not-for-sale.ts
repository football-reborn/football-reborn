// Executor for specs/game-ui-not-for-sale.tsv (UI-3350…UI-3355; WM-95): the Not for sale box on the user's player card, its note and the
// marks on the Squad and lineup rows, then an AI club's marked clone on his Market row, card and offer sheet and a bid at his
// market value refused the next day, each a Playwright test of game/e2e/not-for-sale.spec.ts read from the same report as
// specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(['UI-3350', 'UI-3351', 'UI-3352', 'UI-3353', 'UI-3354', 'UI-3355'].map((id) => [id, passed]))
