// Of the paths on stdin, one a line (`git diff --name-only`), prints those a spec area of specs/INDEX.tsv covers, the
// arguments e2e.yml gives `node scripts/conformance.ts`, which refuses a path no area covers.
//   git diff --name-only origin/main...HEAD | node scripts/ci/conformance-paths.ts
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { matchesScope } from '../conformance.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

/** The scopes of specs/INDEX.tsv, one an area. */
export function scopes(index = path.join(ROOT, 'specs/INDEX.tsv')): string[] {
  const [header, ...lines] = fs.readFileSync(index, 'utf8').replace(/\n$/, '').split('\n')
  const at = header.split('\t').indexOf('scope')
  if (at < 0) throw new Error(`${index} has no scope column`)
  return lines.map((l) => l.split('\t')[at])
}

export const covered = (paths: string[], areas = scopes()): string[] => paths.filter((p) => areas.some((s) => matchesScope(s, p)))

if (import.meta.main) {
  const paths = fs.readFileSync(0, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean)
  for (const p of covered(paths)) console.log(p)
}
