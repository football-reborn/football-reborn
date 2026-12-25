// Executor for specs/game-ui-identity.tsv (DEC-25, DEC-36): the clone names, stature and profile rows, each a Playwright
// test of game/e2e/squad.spec.ts, game/e2e/draft.spec.ts, game/e2e/matchdays.spec.ts and game/e2e/names-scramble.spec.ts (
// the switch's scramble and its told row; the page's width through the scramble; each name's box held through it) read from the same report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(['UI-130', 'UI-131', 'UI-132', 'UI-133', 'UI-134', 'UI-135', 'UI-136', 'UI-137', 'UI-174', 'UI-175', 'UI-179', 'UI-180', 'UI-181', 'UI-182', 'UI-138', 'UI-139', 'UI-190', 'UI-281', 'UI-399', 'UI-400', 'UI-401', 'UI-402', 'UI-678', 'UI-864'].map((id) => [id, passed]))
