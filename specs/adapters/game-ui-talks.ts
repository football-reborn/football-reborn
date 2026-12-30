// Executor for specs/game-ui-talks.tsv: a bid for a clone in another club's talks, the In talks mark and the bars on the
// Market rows and the card, and the line of talks taken over on the Home (UI-445…UI-447, game/e2e/in-talks.spec.ts). A club's
// bid for the user's clone read from the user's side (UI-477, UI-478, game/e2e/sale-lines.spec.ts). Playwright tests read from the
// same report as specs/game-ui.tsv. An offer withdrawn while the other side decides and the talks' keys (UI-690…UI-694,
// game/e2e/withdraw-offer.spec.ts). Several agreed bids for one clone (UI-2504, UI-2505, game/e2e/several-bids.spec.ts). The open talks on the user's
// clone's card (UI-3461, game/e2e/bids.spec.ts).
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(['UI-445', 'UI-446', 'UI-447', 'UI-477', 'UI-478', 'UI-690', 'UI-691', 'UI-692', 'UI-693', 'UI-694', 'UI-2504', 'UI-2505', 'UI-3461'].map((id) => [id, passed]))
