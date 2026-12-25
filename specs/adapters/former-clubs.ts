// Executor for specs/former-clubs.tsv (WM-97, WM-253): a clone's score of a move gains 0.3 when his legend played for
// the buyer, read from the session's exPlayers; the AI's estimate of his joining counts it once, and no screen names it. The
// rows live in packages/engine/test/former-club-rows.ts, shared with packages/engine/test/former-clubs.test.ts.
import { neg040, neg041, neg042, neg043 } from '../../packages/engine/test/former-club-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

export const rows: RowExecutors = { 'NEG-040': neg040, 'NEG-041': neg041, 'NEG-042': neg042, 'NEG-043': neg043 }
