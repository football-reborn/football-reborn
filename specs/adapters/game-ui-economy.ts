// Executor for specs/game-ui-economy.tsv (UI-187; UI-192; UI-542, UI-543; UI-570, UI-571; UI-1295): the Market tab's Finances pane and its Contracts, the Accord's sale
// order, a renewal before the contract's last season and the Squad lists' Ratings/Contract switch, Playwright tests of game/e2e/economy.spec.ts, sale-order.spec.ts, renew-early.spec.ts and squad-contract.spec.ts read from the same
// report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(['UI-080', 'UI-081', 'UI-082', 'UI-083', 'UI-084', 'UI-085', 'UI-187', 'UI-192', 'UI-542', 'UI-543', 'UI-570', 'UI-571', 'UI-1295', 'UI-3083'].map((id) => [id, passed]))
