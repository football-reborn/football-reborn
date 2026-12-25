// Executor for specs/game-ui-news.tsv (DEC-16): the Home's news and decisions block, Playwright tests of
// game/e2e/matchdays.spec.ts and newspaper.spec.ts read from the same report as specs/game-ui.tsv (UI-176…UI-178; UI-235, in game/e2e/market.spec.ts; UI-240…UI-242, in game/e2e/telex-scroll.spec.ts; UI-349, UI-350, in game/e2e/rumours.spec.ts; UI-461, in game/e2e/sale-order.spec.ts; UI-457…UI-459, in game/e2e/news-report.spec.ts; UI-463; UI-973, in game/e2e/teletext.spec.ts; UI-1271, in game/e2e/teletext.spec.ts).
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed, passedEach } from './game-ui.ts'

export const rows: RowExecutors = {
  ...Object.fromEntries(['UI-090', 'UI-091', 'UI-092', 'UI-093', 'UI-094', 'UI-095', 'UI-096', 'UI-097', 'UI-098', 'UI-099', 'UI-164', 'UI-165', 'UI-170', 'UI-171', 'UI-172', 'UI-176', 'UI-177', 'UI-178', 'UI-235', 'UI-240', 'UI-241', 'UI-242', 'UI-268', 'UI-273', 'UI-274', 'UI-275', 'UI-276', 'UI-277', 'UI-297', 'UI-349', 'UI-350', 'UI-457', 'UI-458', 'UI-459', 'UI-461', 'UI-463'].map((id) => [id, passed])),
  // UI-973 and UI-1271 share one test of game/e2e/teletext.spec.ts
  ...Object.fromEntries(['UI-973', 'UI-1271'].map((id) => [id, passedEach])),
}
