// several bids for one of the user's clones agreed, and the clone chooses (rows in several-bids-rows.ts).
import { test } from 'node:test'

import { neg044, neg045, neg046, neg047, neg048, neg049 } from './several-bids-rows.ts'

test('NEG-044: a refusal ends one club\'s talks only, and the clone joins the other', neg044)
test('NEG-045: two terms agreed the same day, the clone takes the move he scores higher with the wage agreed', neg045)
test('NEG-046: an AI seller, or the user under the autopilot, agrees every bid its draw says yes to and the clone chooses', neg046)
test('NEG-047: every reply for one clone waits before the next clone\'s', neg047)
test('NEG-048: an AI seller agrees two bids of one day and the clone joins the club he scores higher, even at the lower fee', neg048)
test('NEG-049: one yes and one counter each get their own answer before the deadline; on the deadline day only the highest fee is agreed', neg049)
