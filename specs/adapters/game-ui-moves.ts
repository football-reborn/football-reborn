// Executor for specs/game-ui-moves.tsv: the Home's notice of the user's club's market, the clones it sold or signed in
// the cut, and the Market's Completed switch of all the season's moves (UI-2480…UI-2486, UI-1310, UI-1311,
// game/e2e/club-moves.spec.ts), and the tag on a deal for next season in both (UI-2487, UI-2488, game/e2e/next-season.spec.ts).
// Playwright tests read from the same report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(['UI-2480', 'UI-2481', 'UI-2482', 'UI-2483', 'UI-2484', 'UI-2485', 'UI-2486', 'UI-1310', 'UI-1311', 'UI-2487', 'UI-2488', 'UI-3414'].map((id) => [id, passed]))
