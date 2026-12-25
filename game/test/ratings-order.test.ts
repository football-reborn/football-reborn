// the ratings after the match list the starting eleven, then the substitutes with their arrows, minutes and the clone each replaced
// (game/test/ratings-rows.ts, specs/game-ui-matchdays.tsv UI-721, UI-722).
import test from 'node:test'

import { ui721, ui722 } from './ratings-rows.ts'

test('UI-721: a played matchday\'s ratings list each side\'s eleven in formation order, then its substitutes in the order they came on, with their arrows and minutes', ui721)
test('UI-722: a side down to ten after an injury with no change left shows the injured clone\'s cross and no substitute for him', ui722)
