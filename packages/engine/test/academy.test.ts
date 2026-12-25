// WM-24, WM-39, WM-70, WM-180: academy clones in the user's lineup, from academy-rows.ts.
import { test } from 'node:test'

import { car048, car049, sea026 } from './academy-rows.ts'

test('CAR-048: the user fields and benches fit academy clones at any time; automatic lineups and the harness keep the shortage rule', car048)
test('CAR-049: a fielded academy clone plays, counts a start, loses condition and develops; injured, he gives his slot', car049)
test('SEA-026: an academy clone develops by WM-70 on a matchday he plays and not otherwise', sea026)
