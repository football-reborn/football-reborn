// Executor for specs/game-ui-no-club.tsv (WM-134, WM-135): the sacking, the job offers, the club tabs without a club and an
// accepted offer, Playwright tests of game/e2e/no-club.spec.ts read from the same report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(['UI-120', 'UI-121', 'UI-122', 'UI-183'].map((id) => [id, passed]))
