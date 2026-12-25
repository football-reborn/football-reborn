// WM-280…WM-286: UI-1011, the boards' texts in the catalogue, their placeholders filled and no key left. UI-1013, the objective
// words read top N and finish in the top N, and Home's Season objectives line.
import test from 'node:test'

import { ui1011, ui1013 } from './board-text-rows.ts'

test('UI-1011: every board reason, objective, cup objective and board news item has its text with every placeholder filled', ui1011)
test('UI-1013: no objective reads "a place from 1 to"; the short forms read top N, the long forms finish in the top N, and Home\'s Season objectives line joins the league and the cup', ui1013)
