// the seller, the clone and the AI buyer decide by chance (rows in chance-market-rows.ts).
import { test } from 'node:test'

import { neg035, neg036, neg037, neg038, neg039, neg060 } from './chance-market-rows.ts'

test('NEG-035: an offer at 35% of the market value for a listed clone of a club in debt is agreed on some seeds and ended on others, each answer the seeded draw of WM-93', neg035)
test('NEG-036: over 200 draws the share of yeses rises with F / R, about one half at R, and the ended talks fall and are never certain', neg036)
test('NEG-037: no offer is refused on its size, the user\'s at 1k and at 1% of the value open and are answered, and AI first offers fall under half and above 0.7 of the value', neg037)
test('NEG-038: some AI purchase talks end in the clone\'s refusal, each naming his main reason', neg038)
test('NEG-039: an AI club bids for an ambitious clone who would not start for it, a bid the join chance alone skipped', neg039)
test('NEG-060: a club clone idle at winter-window day 1 reads his place and negative level parts by WM-97\'s idle rule, and cloneScore and joinChance read the same parts', neg060)
