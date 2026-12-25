// the clones the user lists draw bids from the AI clubs they would start or cover for (rows in listed-bids-rows.ts).
import { test } from 'node:test'

import { mkt030, mkt031, mkt032 } from './listed-bids-rows.ts'

test('MKT-030: the user\'s listed clones some AI club wants on a window\'s day 1 draw bids in it, through season 1 and season 2\'s summer', mkt030)
test('MKT-031: a listed user clone is tried by every AI club that would start or cover with him and can pay, under 8 or starting', mkt031)
test('MKT-032: a club tries a listed user clone only above its cover; another club\'s surplus keeps 8 points and no starter', mkt032)
