// Executor for specs/game-ui-nav.tsv: the sixth tab that moves the game forward and the Almanac from Home's head, each a
// Playwright test of game/e2e/continue.spec.ts or newspaper.spec.ts read from the same report as specs/game-ui.tsv. The
// scroll rule and the tables' heads on the phone (UI-206 to UI-211, game/e2e/scroll.spec.ts). Home without its own advance
// key, Simulate to… in Home's Next row and Simulate to here on Tables › Fixtures (UI-217 to UI-219, game/e2e/continue.spec.ts).
// Next decision's stop before each match of the user's (UI-442 to UI-444, game/e2e/next-match.spec.ts); the stop
// lands on the match's pre-match and Next decision plays none of his matches (UI-474, UI-475, the same file). The pre-match
// foot's Squad and Tactics in the tab bar's order (UI-720, game/e2e/prematch.spec.ts). The bar's labels inside their keys at 360 px (UI-922, continue.spec.ts). The Market's Finances tab takes one top from its first visible frame (UI-923, market-steady.spec.ts).
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed, passedEach } from './game-ui.ts'

export const rows: RowExecutors = {
  ...Object.fromEntries(['UI-197', 'UI-198', 'UI-199', 'UI-206', 'UI-207', 'UI-208', 'UI-209', 'UI-210', 'UI-211', 'UI-217', 'UI-218', 'UI-219', 'UI-296', 'UI-720', 'UI-922', 'UI-923'].map((id) => [id, passed])),
  // one test of game/e2e/next-match.spec.ts a screen carries the six rows
  ...Object.fromEntries(['UI-442', 'UI-443', 'UI-444', 'UI-474', 'UI-475', 'UI-1270'].map((id) => [id, passedEach])),
  // the Market's search and another club's Squad kept across a card's legend page (game/e2e/market-kept.spec.ts)
  'UI-813': passed, 'UI-814': passed, 'UI-3460': passed,
}
