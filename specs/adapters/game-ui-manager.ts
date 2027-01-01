// Executor for specs/game-ui-manager.tsv (WM-233, WM-223): the user's manager retires, the decision's Choose key opens page 150
// for the next, page 151 appoints him, and the season moves on; Home's Manager row opens his card, and the newspaper tells his
// retirement; Playwright tests of game/e2e/next-manager.spec.ts read from the same report as specs/game-ui.tsv. WM-257: the switches
// that leave the lineup, the captains and takers and the tactics to him, game/e2e/delegation.spec.ts; the four lineup policies
// and the manager card's formations, game/e2e/lineup-policy.spec.ts.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(['UI-601', 'UI-602', 'UI-603', 'UI-604', 'UI-605', 'UI-607', 'UI-608', 'UI-609', 'UI-660', 'UI-661', 'UI-662', 'UI-663', 'UI-664', 'UI-665', 'UI-666', 'UI-974', 'UI-975', 'UI-3476', 'UI-3477', 'UI-3479'].map((id) => [id, passed]))
