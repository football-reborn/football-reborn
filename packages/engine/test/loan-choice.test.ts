// the user's club's agreed loans wait for the clone's choice; an AI owner answers its requests together (rows in loan-choice-rows.ts).
import { test } from 'node:test'

import { loan043, loan044, loan045, loan046 } from './loan-choice-rows.ts'

test('LOAN-043: the user\'s club as owner agrees several loans for one clone, the clone chooses the highest on the next day', loan043)
test('LOAN-044: agreed loans on the deadline day wait for the clone, who answers them as the deadline day closes', loan044)
test('LOAN-045: an AI owner answers its loan requests together, counters, walk-aways, ties and refusals decide the clone\'s choice', loan045)
test('LOAN-046: loan.agreed passes the codec, validation, the negotiation view and the commands, and the owner may walk away', loan046)
