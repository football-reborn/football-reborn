// WM-259: Season end on autopilot, CAR-056…CAR-062 from autopilot-rows.ts.
import { test } from 'node:test'

import * as rows from './autopilot-rows.ts'

test('CAR-056: a bid waiting for the user is answered as an AI seller answers it, and the report holds the talks that ended', { timeout: 300_000 }, rows.car056)
test('CAR-057: renewals, counters and the first wage offer are answered by the AI rules, and no purchase is opened', { timeout: 300_000 }, rows.car057)
test('CAR-058: squad-short, squad-illegal and a sale order are answered by the manager and the Accord', { timeout: 300_000 }, rows.car058)
test('CAR-059: the run goes through the youth draft and season 2 to the summary, taking chooseDraftPick\'s prospect', { timeout: 300_000 }, rows.car059)
test('CAR-060: the draft, the manager\'s pick, a job offer and the summary stop the autopilot with no command applied', { timeout: 300_000 }, rows.car060)
test('CAR-061: the run is deterministic, its journal replays, and a save keeps its report and steps on to the same hash', { timeout: 300_000 }, rows.car061)
test('CAR-062: the report matches the news, the newspaper query carries it, and matches counts friendlies, league and cup', { timeout: 300_000 }, rows.car062)
