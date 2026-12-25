// Executor for specs/game-ui-people.tsv: the managers and the referees named on Squad, a clone's card, the pre-match, the match
// page and the matchday result, and their cards; each row a Playwright test of game/e2e/people.spec.ts (UI-945…UI-949 of
// game/e2e/almanac-managers.spec.ts, UI-950…UI-955 of game/e2e/almanac-legends.spec.ts, UI-963…UI-967 of game/e2e/name-keys.spec.ts,
// UI-968 of game/e2e/next-manager.spec.ts, UI-969 and UI-970 of game/e2e/name-keys-match.spec.ts,
// UI-971 and UI-972 of game/e2e/name-keys-teletext.spec.ts) read from the same report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed, passedEach } from './game-ui.ts'

export const rows: RowExecutors = {
  'UI-710': passed, 'UI-711': passed, 'UI-712': passed, 'UI-713': passed, 'UI-714': passed, 'UI-715': passed,
  'UI-945': passed, 'UI-946': passed, 'UI-947': passed, 'UI-948': passed, 'UI-949': passed,
  'UI-950': passed, 'UI-951': passed, 'UI-952': passed, 'UI-953': passed, 'UI-954': passed, 'UI-955': passed,
  'UI-963': passed, 'UI-964': passed, 'UI-965': passed, 'UI-966': passed, 'UI-967': passed, 'UI-968': passed, 'UI-969': passed,
  'UI-970': passed, 'UI-971': passed, 'UI-972': passed, 'UI-977': passed,
  'UI-2963': passedEach,   // the manager card's values with their scale, game/e2e/home-g286.spec.ts
}
