// Executor for specs/game-ui-offline.tsv: the service worker and the offline game, Playwright tests of
// game/e2e/offline.spec.ts read from the same report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(['UI-903', 'UI-904', 'UI-905', 'UI-906', 'UI-907', 'UI-908'].map((id) => [id, passed]))
