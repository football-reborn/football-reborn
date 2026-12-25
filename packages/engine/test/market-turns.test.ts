// need (4) on season 1's deadline day, a club's matchday turn again after a lost upgrade, the join lead (rows in market-turns-rows.ts).
import { test } from 'node:test'

import { mkt035, mkt036, mkt037, mkt038, mkt039 } from './market-turns-rows.ts'

test('MKT-035: on season 1\'s deadline day a club whose bench bids ended bids again, need (4) taking the day\'s limit of 2 a wave', mkt035)
test('MKT-036: a club whose upgrade talks opened on its matchday turn ended with no deal opens once more before its next turn', mkt036)
test('MKT-037: a club joins another club\'s talks for a listed clone as an upgrade only 12 or more ahead of its best target in no talks (8 before)', mkt037)
test('MKT-038: the turn again after a lost upgrade is a draw below matchdayAgain (0.6) of the talks\' own', mkt038)
test('MKT-039: a matchday purchase after the winter window, which moves in the summer, counts the next season\'s wage bill in the buyer\'s wage room', mkt039)
