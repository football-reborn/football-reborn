// Executor for specs/game-ui-market.tsv: the Market tab, the offer and release on the card and the deadline day, Playwright
// tests of game/e2e/market.spec.ts read from the same report as specs/game-ui.tsv; the folded filter panels (UI-204, UI-205)
// of game/e2e/filters.spec.ts; the deal on Home's decisions (UI-212, UI-214; UI-213 in game/e2e/matchdays.spec.ts, where season 2's
// summer window brings the AI clubs' bids); the offer from the card and from the search on an Android phone (UI-220…UI-222), the deadline day's offer answered at once (UI-223), and a starter listed for sale who draws a bid (UI-224, game-ui-deals.tsv); the offer on a matchday (UI-233) and a purchase agreed on a matchday that moves the clone
// on the winter window's first day (UI-234); the Search on the table (UI-237, UI-238), the budget in the talks (UI-245), the lines named once in the heads (UI-256…UI-258, UI-260), the purchase that waits for a replacement (UI-253, game/e2e/replacement-first.spec.ts). The search by name (UI-416…UI-418, game/e2e/market-name.spec.ts); the next decision after an answer (UI-3175, game/e2e/decision-scroll.spec.ts).
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(['UI-040', 'UI-041', 'UI-042', 'UI-043', 'UI-044', 'UI-045', 'UI-046', 'UI-047', 'UI-203', 'UI-204', 'UI-205', 'UI-212', 'UI-213', 'UI-214', 'UI-220', 'UI-221', 'UI-222', 'UI-223', 'UI-233', 'UI-234', 'UI-237', 'UI-238', 'UI-245', 'UI-253', 'UI-256', 'UI-257', 'UI-258', 'UI-260', 'UI-271', 'UI-278', 'UI-279', 'UI-280', 'UI-289', 'UI-290', 'UI-291', 'UI-416', 'UI-417', 'UI-418', 'UI-921', 'UI-3175'].map((id) => [id, passed]))
