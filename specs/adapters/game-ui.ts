// Executor for specs/game-ui.tsv (DEC-16): each row is a Playwright test of game/e2e/ whose title starts with the row's ID;
// the row passes when the last attempt of that test passed in reports/e2e/playwright.json, which scripts/e2e-game.sh writes in
// the e2e tier. A report missing or older than the game's sources is written again here by running scripts/e2e-game.sh.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import type { RowExecutors, SpecRow } from '../../scripts/conformance.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const REPORT = path.join(ROOT, 'reports/e2e/playwright.json')
const SOURCES = ['game/src', 'game/e2e', 'game/index.html', 'game/vite.config.ts', 'game/playwright.config.ts', 'game/official-almanac.json', 'game/almanac-blocklist.json']

/** The newest modification time under `rel`, a file or a folder. */
function newest(rel: string): number {
  const full = path.join(ROOT, rel)
  if (!fs.existsSync(full)) return 0
  const st = fs.statSync(full)
  if (!st.isDirectory()) return st.mtimeMs
  return Math.max(st.mtimeMs, ...fs.readdirSync(full).map((f) => newest(path.join(rel, f))))
}

interface Result { status: string }
interface Spec { title: string; tests: { results: Result[] }[] }
interface Suite { specs?: Spec[]; suites?: Suite[] }

const specsOf = (s: Suite): Spec[] => [...(s.specs ?? []), ...(s.suites ?? []).flatMap(specsOf)]

let report: Spec[] | null = null
function specs(): Spec[] {
  if (!report) {
    if (!fs.existsSync(REPORT) || fs.statSync(REPORT).mtimeMs < Math.max(...SOURCES.map(newest))) {
      const run = spawnSync('bash', [path.join(ROOT, 'scripts/e2e-game.sh')], { cwd: ROOT, stdio: ['ignore', 'inherit', 'inherit'] })
      assert.notEqual(run.status, 2, 'scripts/e2e-game.sh skipped, so the game-ui rows cannot run')
    }
    assert.ok(fs.existsSync(REPORT), `${path.relative(ROOT, REPORT)} is missing after scripts/e2e-game.sh`)
    report = specsOf(JSON.parse(fs.readFileSync(REPORT, 'utf8')) as Suite)
  }
  return report
}

/** A row passes when exactly one Playwright test's title starts with its ID and that test's last attempt passed. */
export function passed(row: SpecRow): void {
  const found = specs().filter((s) => s.title.startsWith(`${row.id}:`))
  assert.equal(found.length, 1, `${row.id}: ${found.length} Playwright tests carry this ID`)
  const results = found[0].tests.flatMap((t) => t.results)
  assert.ok(results.length > 0, `${row.id}: the test did not run`)
  assert.equal(results[results.length - 1].status, 'passed', `${row.id}: the last attempt ${results[results.length - 1].status}`)
}

/** A row that several tests share, at more than one size: every Playwright test whose title's leading IDs (before its colon)
 *  name the row, at least one, passed on its last attempt. */
export function passedEach(row: SpecRow): void {
  const found = specs().filter((s) => s.title.split(':')[0].split(',').map((id) => id.trim()).includes(row.id))
  assert.ok(found.length > 0, `${row.id}: no Playwright test carries this ID`)
  for (const spec of found) {
    const results = spec.tests.flatMap((t) => t.results)
    assert.ok(results.length > 0, `${row.id}: "${spec.title}" did not run`)
    assert.equal(results[results.length - 1].status, 'passed', `${row.id}: "${spec.title}", the last attempt ${results[results.length - 1].status}`)
  }
}

const IDS = ['UI-001', 'UI-002', 'UI-003', 'UI-004', 'UI-005', 'UI-006', ...Array.from({ length: 10 }, (_, i) => `UI-0${10 + i}`), 'UI-007', 'UI-008', ...Array.from({ length: 8 }, (_, i) => `UI-02${i}`), 'UI-100', 'UI-101', 'UI-102', 'UI-103', 'UI-104', 'UI-070', 'UI-071', 'UI-072', 'UI-073', 'UI-074', 'UI-075', 'UI-159', 'UI-236']
export const rows: RowExecutors = Object.fromEntries(IDS.map((id) => [id, passed]))
