// Executes specs/lineup-roles.tsv: WM-24's lineup roles, from packages/engine/test/lineup-roles-rows.ts. The rows
// sit in an area of their own because specs/match.tsv holds the index's 40 rows.
import { mat170, mat171, mat172, mat173 } from '../../packages/engine/test/lineup-roles-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

export const rows: RowExecutors = {
  'MAT-170': mat170,
  'MAT-171': mat171,
  'MAT-172': mat172,
  'MAT-173': mat173,
}
