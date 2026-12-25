// Executor for specs/game-ui-live-match.tsv: the live match's keys' band (Changes as its primary key, the zones key on the
// pitch's corner, the minute keys in words, a neutral play key), the statistics' whole labels with the controls kept on screen, the
// stop and half-time sheets' heading and score, whole names and Changes/Tactics tabs, and the names' told row under the header,
// each a Playwright test of game/e2e/live-match.spec.ts at the phone and the MatePad in landscape, read from the same report as
// specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passedEach } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries([...Array.from({ length: 12 }, (_, i) => `UI-${3010 + i}`), 'UI-3429'].map((id) => [id, passedEach]))
