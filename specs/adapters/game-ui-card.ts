// Executor for specs/game-ui-card.tsv: the player card as a popup, numbers in lists, the credits glyph, the seasons
// table, a card with no stature and no range, the nation on the player and coach cards, the clone's popularity and the market value under the name the moves in the seasons table, List for sale disabled for a clone who joined this season, a past season's average on the card and in a retired clone's record and the record's totals with the noun of each count in the singular at 1, each a Playwright test of game/e2e/squad.spec.ts, game/e2e/card-value.spec.ts, game/e2e/card-moves.spec.ts, game/e2e/arrival-list.spec.ts or game/e2e/card-seasons.spec.ts read from the same report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(['UI-140', 'UI-141', 'UI-142', 'UI-143', 'UI-144', 'UI-184', 'UI-185', 'UI-193', 'UI-407', 'UI-408', 'UI-409', 'UI-520', 'UI-679', 'UI-801', 'UI-802', 'UI-803', 'UI-865', 'UI-3084', 'UI-3085', 'UI-3086', 'UI-3464'].map((id) => [id, passed]))
