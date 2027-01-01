// Executor for specs/game-ui-loans.tsv (WM-270…WM-276): the user's and another club's loans on the card, the LoanSheet,
// Home's loan replies, the Squad and the Finances pane; Playwright tests of game/e2e/loans.spec.ts read from the same report as
// specs/game-ui.tsv. UI-2760…UI-2766: For sale and For loan on the card's boxes, the rows, the filters and the row keys, from
// game/e2e/sale-loan.spec.ts. UI-2850…UI-2854: one Offer key and a sheet with Transfer and Loan tabs, from
// sale-loan.spec.ts, market.spec.ts and next-season.spec.ts.
// UI-3313, UI-3314: how a clone listed for loan stands, under the boxes, from sale-loan.spec.ts.
// UI-3478: a winter loan's cost until the season's end, from loan-cost.spec.ts.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(['UI-1100', 'UI-1101', 'UI-1102', 'UI-1103', 'UI-1104', 'UI-1105', 'UI-2760', 'UI-2761', 'UI-2762', 'UI-2763', 'UI-2764', 'UI-2765', 'UI-2766', 'UI-2850', 'UI-2851', 'UI-2852', 'UI-2853', 'UI-2854', 'UI-3166', 'UI-3412', 'UI-3413', 'UI-3313', 'UI-3314', 'UI-3478'].map((id) => [id, passed]))
