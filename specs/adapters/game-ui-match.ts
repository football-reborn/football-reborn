// Executor for specs/game-ui-match.tsv (DEC-16): the followed match on the chronicle screen and the pre-match,
// each a Playwright test of game/e2e/chronicle.spec.ts or prematch.spec.ts read from the same report as specs/game-ui.tsv, but UI-228, the record the page plays, run here from
// game/test/pitch-rows.ts.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { SEEDS } from '../../packages/engine/test/followed-rows.ts'
import { recordOfViews, stopSubstitution } from '../../game/test/pitch-rows.ts'
import { passed, passedEach } from './game-ui.ts'

export const rows: RowExecutors = {
  ...Object.fromEntries(['UI-375', 'UI-123', 'UI-124', 'UI-125', 'UI-126', 'UI-186', 'UI-225', 'UI-226', 'UI-227', 'UI-229', 'UI-230', 'UI-232', 'UI-246', 'UI-247', 'UI-248', 'UI-249', 'UI-250', 'UI-251', 'UI-252', 'UI-254', 'UI-255', 'UI-261', 'UI-265', 'UI-266', 'UI-267'].map((id) => [id, passed])),
  'UI-270': passed,   // in game/e2e/named.spec.ts
  'UI-292': passed,   // in game/e2e/said-once-squad.spec.ts
  'UI-293': passed,   // in game/e2e/said-once-squad.spec.ts
  'UI-294': passed,   // in game/e2e/said-once-squad.spec.ts
  'UI-295': passed,   // in game/e2e/said-once-squad.spec.ts
  // in game/e2e/match-screen.spec.ts: each row checked at the phone and the MatePad, by every test that names it
  ...Object.fromEntries(['UI-378', 'UI-379', 'UI-380', 'UI-381', 'UI-386', 'UI-392'].map((id) => [id, passedEach])),
  'UI-419': passed,   // in game/e2e/freeze.spec.ts
  'UI-420': passed,   // in game/e2e/freeze.spec.ts
  'UI-421': passed,   // in game/e2e/freeze.spec.ts
  'UI-228': () => { for (const seed of SEEDS) recordOfViews(seed); stopSubstitution() },
}
