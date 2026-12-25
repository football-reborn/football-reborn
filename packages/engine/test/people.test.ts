// specs/people.tsv's rows, from people-rows.ts.
import test from 'node:test'

import { peopleRows } from './people-rows.ts'

for (const [id, run] of Object.entries(peopleRows)) test(id, run)
