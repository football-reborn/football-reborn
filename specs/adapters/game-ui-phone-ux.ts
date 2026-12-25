// Executor for specs/game-ui-phone-ux.tsv: the game's phone UX on Home's decisions block, its held sixth tab and answer
// line, Simulate to the next decision, the match page's Statistics, End and Zones keys and keys' band, To full time's clock, and
// the summary's scorer minutes and club names, each a Playwright test of game/e2e/phone-ux.spec.ts read from the same report as
// specs/game-ui.tsv (UI-2780…UI-2784, UI-2786…UI-2789); UI-2785 walks the engine's negotiations view in
// packages/engine/test/wage-room-after-rows.ts.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { ui2785 } from '../../packages/engine/test/wage-room-after-rows.ts'
import { passed, passedEach } from './game-ui.ts'

export const rows: RowExecutors = {
  'UI-2785': ui2785,
  ...Object.fromEntries(['UI-2780', 'UI-2781', 'UI-2782', 'UI-2783', 'UI-2784', 'UI-2786', 'UI-2787', 'UI-2788', 'UI-2789'].map((id) => [id, passed])),
  // Home's next match said once, its summary panel under the decisions block and its season review, at the
  // phone and the MatePad in landscape, game/e2e/home-g286.spec.ts
  ...Object.fromEntries(['UI-2961', 'UI-2962', 'UI-2966'].map((id) => [id, passedEach])),
}
