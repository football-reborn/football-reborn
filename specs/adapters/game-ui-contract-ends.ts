// Executor for specs/game-ui-contract-ends.tsv: the contract's last day and season wherever the game writes it and the
// Home's season beside its date, each a Playwright test of game/e2e/contract-ends.spec.ts read from the same report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(['UI-1300', 'UI-1301', 'UI-1302', 'UI-1303', 'UI-1304', 'UI-1305', 'UI-1306'].map((id) => [id, passed]))
