// The 43 invented sponsors' logos on disk, each with a mark of its own shape; UI-1320 (specs/game-ui-sponsors.tsv).
import test from 'node:test'

import { ui1320 } from './sponsor-logos-rows.ts'

test('UI-1320: no two invented sponsors\' marks share a shape once colours are ignored, and the written files equal the generator\'s', () => {
  ui1320()
})
