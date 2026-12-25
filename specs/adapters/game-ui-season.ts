// Executor for specs/game-ui-season.tsv: the season summary, the youth draft's board, Retirements, History and the new
// season, Playwright tests of game/e2e/matchdays.spec.ts and
// (UI-606) game/e2e/retirements-page.spec.ts read from the same report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(['UI-050', 'UI-051', 'UI-052', 'UI-053', 'UI-054', 'UI-055', 'UI-057', 'UI-606', 'UI-910', 'UI-911', 'UI-912', 'UI-913', 'UI-914', 'UI-1290'].map((id) => [id, passed]))
