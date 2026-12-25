// Executes specs/contract-look.tsv, a person's look in the content pack, with the helpers of the contract area: the
// values of the open format's appearance block, a source for any value, a beard colour only with a beard, no free hair text.
// PCK-114 is the look read from a Wikipedia revision.
import assert from 'node:assert/strict'

import { validateContentPack } from '../../packages/contract/src/index.ts'
import { applyAssignments, contentPackFixture } from '../../packages/contract/test/fixture.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'
import { accepted, rejected } from './contract.ts'

export const rows: RowExecutors = {
  'PCK-061': rejected,
  'PCK-062': rejected,
  'PCK-063': rejected,
  'PCK-064': rejected,
  'PCK-065': accepted,
  'PCK-114'(row) {
    assert.equal(row.when, 'fixture with people.0.appearance.lookSource a Wikipedia revision (https://en.wikipedia.org/w/index.php?title=<page>&oldid=<n>), first with no photo date, then with people.0.appearance.lookPhotoDate="1990"', `unrecognised when: ${row.when}`)
    assert.equal(row.expect, 'accepted with no photo date; rejected: look with one')
    const page = '"https://en.wikipedia.org/w/index.php?title=Legend_1&oldid=1234"'
    assert.deepEqual(validateContentPack(applyAssignments(contentPackFixture(), `people.0.appearance.lookSource=${page}; people.0.appearance.lookPhotoDate=null`)), [], 'a revision with no photo date')
    assert.deepEqual(validateContentPack(applyAssignments(contentPackFixture(), `people.0.appearance.lookSource=${page}; people.0.appearance.lookPhotoDate="1990"`)).map((e) => e.code), ['look'], 'a revision with a photo date')
  },
}
