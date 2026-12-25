// a clone on a transfer list comes first only when he clears the need's own test. The rows live in list-first-rows.ts,
// shared with specs/adapters/list-first.ts.
import { test } from 'node:test'

import { mkt043, mkt044, mkt045 } from './list-first-rows.ts'

test('MKT-043: an AI club under need (4) tries a listed clone that clears the test before an unlisted clone with a larger gain', mkt043)
test('MKT-044: an AI club under need (3) tries a listed clone before an unlisted larger-gain one, keeps a listed clone under gainMin out, and takes listed q1 or q2 by the join lead', mkt044)
test('MKT-045: an AI club under need (1) tries a listed goalkeeper before a cheaper unlisted one, and still signs a free goalkeeper first', mkt045)
