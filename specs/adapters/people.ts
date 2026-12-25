// Executes specs/people.tsv against packages/engine: every club's manager, a manager's card, a referee's card and the referee
// of the user's next match and of each result. The rows live in packages/engine/test/people-rows.ts, which people.test.ts also runs.
import { peopleRows } from '../../packages/engine/test/people-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

export const rows: RowExecutors = { ...peopleRows }
