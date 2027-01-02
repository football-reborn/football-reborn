// Executor for specs/game-ui-sponsors.tsv (runtime-design §12.10): the shirt sponsors' list read, kept and shown.
// UI-853, UI-855 and UI-1320 run in Node, the last from scripts/sponsor-logos-rows.ts; the other rows are Playwright tests of
// game/e2e/sponsors.spec.ts and matchdays.spec.ts, read from the same report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { ui853, ui855 } from '../../game/test/sponsors-rows.ts'
import { ui1320 } from '../../scripts/sponsor-logos-rows.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = {
  ...Object.fromEntries(['UI-850', 'UI-851', 'UI-852', 'UI-854', 'UI-856', 'UI-857', 'UI-858', 'UI-859', 'UI-860', 'UI-861', 'UI-862', 'UI-1246', 'UI-3495'].map((id) => [id, passed])),
  'UI-853': ui853,
  'UI-855': ui855,
  'UI-1320': ui1320,
}
