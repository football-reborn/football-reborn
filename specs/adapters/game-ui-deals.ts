// Executor for specs/game-ui-deals.tsv: the bids for one
// clone that fall through one by one (UI-328, game/e2e/one-sale.spec.ts), the AI market's rows of game/e2e/market-or.spec.ts
// (UI-327) and game/e2e/market-pairs.spec.ts (UI-329), the notes and lists of the talks (UI-334…UI-339, game/e2e/notes-lists.spec.ts),
// the market value with the Listed mark, a low offer's answer and the clone's refusal line on the Home (UI-341…UI-343,
// game/e2e/likely-fee.spec.ts), the number head of the lists (UI-340, game/e2e/notes-lists.spec.ts),
// the bids answered one by one (UI-356…UI-359, game/e2e/bids.spec.ts), and the answers to the user's own offers on the Home
// with the purchase cards' budget now and refused Accept (UI-361…UI-366, game/e2e/answers.spec.ts), and the reveal of a purchase or a signing
// of a legend of stature 6 or more (UI-413…UI-415, game/e2e/reveal.spec.ts), the order of Transfers by fee (UI-670…UI-672 run
// here from game/test/transfers-order-rows.ts, UI-673 game/e2e/transfers-order.spec.ts), and the notice of a sale that waits for the
// user's replacement (UI-659, game/e2e/replacement-first.spec.ts). Playwright tests read from the same report
// as specs/game-ui.tsv.
import { ui670, ui671, ui672 } from '../../game/test/transfers-order-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = {
  'UI-670': ui670, 'UI-671': ui671, 'UI-672': ui672,
  ...Object.fromEntries(['UI-327', 'UI-328', 'UI-329', 'UI-334', 'UI-335', 'UI-336', 'UI-337', 'UI-338', 'UI-339', 'UI-341', 'UI-342', 'UI-343', 'UI-340', 'UI-356', 'UI-357', 'UI-358', 'UI-359', 'UI-361', 'UI-362', 'UI-363', 'UI-364', 'UI-365', 'UI-366', 'UI-413', 'UI-414', 'UI-415', 'UI-673', 'UI-659', 'UI-224'].map((id) => [id, passed])),
}
