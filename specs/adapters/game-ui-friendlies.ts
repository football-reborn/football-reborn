// Executor for specs/game-ui-friendlies.tsv (WM-214, WM-218): the Home's Next games card, the friendly
// watched or simulated, the newspaper's Friendlies section, another club's friendlies, another club's friendly's match report
// and the longest names whole on the friendly's screens, Playwright tests of game/e2e/friendlies.spec.ts,
// game/e2e/match-report.spec.ts and game/e2e/names-whole.spec.ts read from the same report as specs/game-ui.tsv. UI-391, UI-470 and
// UI-471 share the test of the opponent's page with their own tests, so each passes when every test its ID leads passed;
// UI-462 runs once at each of three sizes, so each run passes.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed, passedEach } from './game-ui.ts'

export const rows: RowExecutors = {
  ...Object.fromEntries(['UI-367', 'UI-368', 'UI-369', 'UI-370', 'UI-371', 'UI-372', 'UI-373', 'UI-374', 'UI-426', 'UI-427', 'UI-428', 'UI-387', 'UI-388', 'UI-389', 'UI-390', 'UI-469'].map((id) => [id, passed])),
  // the Home's card of the user's club's played friendlies, and the report of each kept all season, in game/e2e/friendlies.spec.ts
  ...Object.fromEntries(['UI-2521', 'UI-2522', 'UI-2523', 'UI-2524', 'UI-2525'].map((id) => [id, passed])),
  ...Object.fromEntries(['UI-391', 'UI-470', 'UI-471', 'UI-462'].map((id) => [id, passedEach])),
}
