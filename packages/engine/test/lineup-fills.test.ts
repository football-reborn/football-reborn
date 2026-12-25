// the lineup fills the user's eleven records after a command (CAR-070, CAR-071), from lineup-fills-rows.ts. CAR-072 runs
// only through specs/adapters/career-fills.ts on the official pack's four-league world.
import { test } from 'node:test'

import { car070, car071 } from './lineup-fills-rows.ts'

test('CAR-070: each fill is recorded once in slot order and listed with both names until the next matchday is played', car070)
test('CAR-071: a command that keeps the eleven leaves the records as they were; no fill is recorded under the harness or with the lineup delegated', car071)
