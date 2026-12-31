// SEA-031, SEA-032: the roll of honour, past final tables and all-time scorers, from honours-rows.ts.
import { test } from 'node:test'

import * as rows from './honours-rows.ts'

test('SEA-031: a finished season keeps every division\'s table, the top scorers of every division and cup, and the cup goals, and the all-time scorers match the matches played', { timeout: 300_000 }, rows.sea031)
test('SEA-032: an older record without tables, scorers or cup goals is valid, keeps its winners, shows only the user division\'s table and top scorer and counts only that table\'s clubs\' league goals', { timeout: 300_000 }, rows.sea032)
