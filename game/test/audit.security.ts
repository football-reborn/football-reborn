// T7 (THREATS.md), an optional verification of the security flow (scripts/security.ts): `npm audit --omit=dev
// --audit-level=high` at the workspace root finds no high or critical advisory in a production dependency. It reads
// package-lock.json only, never node_modules, and is skipped with the reason when npm or the registry cannot be reached.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

interface AuditReport {
  message?: string
  error?: { code?: string; summary?: string }
  vulnerabilities?: Record<string, { severity: string }>
  metadata?: { vulnerabilities: Record<'high' | 'critical', number> }
}

test('T7: no production dependency carries a high or critical advisory', (t) => {
  const args = ['audit', '--omit=dev', '--audit-level=high', '--package-lock-only', '--json']
  const r = spawnSync('npm', args, { cwd: ROOT, encoding: 'utf8', timeout: 60_000 })
  if (r.error) return t.skip(`npm audit did not run: ${(r.error as NodeJS.ErrnoException).code ?? r.error.message}`)
  let report: AuditReport
  try {
    report = JSON.parse(r.stdout) as AuditReport
  } catch {
    return t.skip(`npm audit gave no report (exit ${r.status})`)
  }
  if (report.error || !report.metadata) {
    return t.skip(`npm audit could not reach the registry: ${[report.error?.code, report.error?.summary, report.message].filter(Boolean).join(' ') || `exit ${r.status}`}`)
  }
  const found = Object.entries(report.vulnerabilities ?? {}).filter(([, v]) => v.severity === 'high' || v.severity === 'critical')
  assert.equal(report.metadata.vulnerabilities.high + report.metadata.vulnerabilities.critical, 0,
    `high or critical advisories: ${found.map(([name, v]) => `${name} (${v.severity})`).join(', ')}`)
})
