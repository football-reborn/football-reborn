// Executes specs/match-view.tsv against packages/engine/src: what the match view and a played match's stored result give the game.
import { vis041 } from '../../packages/engine/test/followed-rows.ts'
import { vis044 } from '../../packages/engine/test/match-result-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

export const rows: RowExecutors = {
  'VIS-041': vis041,   // each appearance's condition by the minute, WM-159's, as the stop sheet reads it
  'VIS-044': vis044,   // a played match's stored result
}
