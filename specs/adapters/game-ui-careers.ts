// Executor for specs/game-ui-careers.tsv: the careers saved on the device, listed on Start, resumed, deleted and reached again
// from Home, each a Playwright test of game/e2e/careers.spec.ts read from the same report as specs/game-ui.tsv; resumed on their
// own DNA bank, game/e2e/career-bank.spec.ts.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(['UI-060', 'UI-061', 'UI-062', 'UI-063', 'UI-064', 'UI-065', 'UI-510', 'UI-511', 'UI-512', 'UI-513', 'UI-514', 'UI-2511'].map((id) => [id, passed]))
