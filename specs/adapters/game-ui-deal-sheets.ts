// Executor for specs/game-ui-deal-sheets.tsv: the offer, loan and
// negotiate sheets, the decision keys, the declined line, Negotiations' Ended tab, Transfers, Finances and the credits sign; each
// row one or more Playwright tests of game/e2e/deal-sheets.spec.ts, game/e2e/deal-lists.spec.ts or (the ended talks) game/e2e/ended-talks.spec.ts read from the same report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passedEach } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(
  ['UI-3050', 'UI-3051', 'UI-3052', 'UI-3053', 'UI-3054', 'UI-3055', 'UI-3060', 'UI-3061', 'UI-3062', 'UI-3063', 'UI-3064', 'UI-3065', 'UI-3066',
    'UI-3067', 'UI-3068', 'UI-3069', 'UI-3400', 'UI-3401', 'UI-3402', 'UI-3403'].map((id) => [id, passedEach]),
)
