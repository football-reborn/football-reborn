// Executor for specs/game-ui-draft.tsv: the draft's ticker of the other clubs' picks and its pace,
// its tablet layout, its round switch, the candidates and their cards as each pick plays, the card's Pick and the draft's
// Restart, each a Playwright test of game/e2e/draft.spec.ts, game/e2e/draft-card.spec.ts or game/e2e/restart.spec.ts, and the
// screen's place as the draft plays, a test at each size of game/e2e/draft-scroll.spec.ts, and the youth draft's role keys
// (game/e2e/youth-filter.spec.ts), read from the same report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed, passedEach } from './game-ui.ts'

export const rows: RowExecutors = {
  ...Object.fromEntries(['UI-3487', 'UI-076', 'UI-077', 'UI-153', 'UI-155', 'UI-156', 'UI-157', 'UI-158', 'UI-191', 'UI-194', 'UI-195', 'UI-215', 'UI-216', 'UI-298', 'UI-422', 'UI-423', 'UI-429', 'UI-430', 'UI-674', 'UI-675', 'UI-676'].map((id) => [id, passed])),
  // where the screen stands as the draft plays, one test at each of the three screens (game/e2e/draft-scroll.spec.ts)
  ...Object.fromEntries(['UI-452', 'UI-453'].map((id) => [id, passedEach])),
}
