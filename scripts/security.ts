// Security flow: every threat declared in THREATS.md maps to a list of verifications, each a component
// and the tests that verify its control there (runtime-design §15.5). A verification applies once its
// component exists on disk; a threat passes when every applicable verification ran all its mapped
// tests and they passed, and is skipped while none applies. An optional verification (T7's, which needs the
// network) may be skipped with its reason without failing the flow; when it runs, it counts like any other.
// Exit 0 all applicable threats verified · 1 a failed, skipped or unverified case · 2 setup error
// (undeclared or unmapped threat, missing test file or test).
// node scripts/security.ts
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { run } from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

interface Verification { component: string; file?: string; tests: string[]; optional?: boolean }

const VERIFICATIONS: Record<string, Verification[]> = {
  T1: [{
    component: 'packages/contract',
    file: 'packages/contract/test/runtime-pack.security.ts',
    tests: [
      'T1: wrong schemaVersion is rejected and no runtime pack is written',
      'T1: player missing a required field is rejected and no runtime pack is written',
      'T1: rating 256 is rejected and no runtime pack is written',
      'T1: two legends sharing a DNA code are rejected and no runtime pack is written',
      'T1: two legends sharing a Wikidata QID are rejected and no runtime pack is written',
      'T1: a club with no fictional counterpart is rejected and no runtime pack is written',
      'T1: two fictional clubs sharing an id are rejected and no runtime pack is written',
      'T1: dangling club reference is rejected and no runtime pack is written',
      'T1: a fictional club naming a missing original is rejected and no runtime pack is written',
      'T1: a fictional club with no originals is rejected and no runtime pack is written',
      'T1: two fictional clubs sharing an original are rejected and no runtime pack is written',
      'T1: non-JSON content is rejected and no runtime pack is written',
    ],
  }, {
    component: 'packages/contract',
    file: 'packages/contract/test/almanac.security.ts',
    tests: [
      'T1: a wrong almanacVersion is rejected and the previous almanac stays',
      'T1: a game rating in an almanac file is rejected and the previous almanac stays',
      'T1: a game rating on a row corrected by hand is rejected and the previous almanac stays',
      'T1: a number with no source is rejected and the previous almanac stays',
      'T1: a period row carrying a number is rejected and the previous almanac stays',
      'T1: a row naming a club missing from the pack is rejected and the previous almanac stays',
      'T1: a block outside the index is rejected and the previous almanac stays',
      'T1: a block name that leaves the almanac folder is rejected and the previous almanac stays',
      'T1: an almanac that is not an object is rejected and the previous almanac stays',
    ],
  }, {
    component: 'game',
    file: 'game/test/almanac-file.security.ts',
    tests: [
      'T1: an oversized, garbled, cut short or invalid almanac file is refused and nothing is kept (PRT-053)',
      'T1: an almanac is taken from the online editor alone, and only when it opened the game (PRT-057)',
      'T1: the list of the editor\'s almanacs is heard from the editor\'s frame alone and checked entry by entry (PRT-058)',
      'T1: an almanac of the editor\'s list is heard from the editor\'s frame alone, and a malformed answer opens nothing (PRT-059)',
      'T1: a published build takes almanacs from the online editor alone, the app from none, and only a local address stands in for it',
    ],
  }],
  T2: [{
    component: 'game/src/persistence',
    file: 'game/test/persistence.security.ts',
    tests: [
      'T2: an oversized stored save is refused as oversized and the other career still loads',
      'T2: a garbled stored save is refused as garbled and the other career still loads',
      'T2: a truncated stored save is refused as truncated and the other career still loads',
      'T2: a decompression bomb is refused as too-large after the cap and the other career still loads',
      'T2: a save of another format is refused as format and the other career still loads',
      'T2: a save of a later version is refused as future-version and the other career still loads',
      'T2: a save with an invalid world is refused as invalid-world with its codes and the other career still loads',
      'T2: an oversized import file is refused as oversized, nothing is staged and the store is unchanged',
      'T2: a garbled import file is refused as garbled, nothing is staged and the store is unchanged',
      'T2: a truncated import file is refused as garbled, nothing is staged and the store is unchanged',
      'T2: a decompression bomb import file is refused as too-large, nothing is staged and the store is unchanged',
      'T2: an import file of another format is refused as format, nothing is staged and the store is unchanged',
      'T2: an import file of a later version is refused as future-version, nothing is staged and the store is unchanged',
      'T2: an import file with an invalid world is refused as invalid-world, nothing is staged and the store is unchanged',
      'T2: an import file whose meta disagrees with its world is refused as format, nothing is staged and the store is unchanged',
    ],
  }],
  T3: [
    {
      component: 'packages/engine',
      file: 'packages/engine/test/api.security.ts',
      tests: [
        'T3: commands in the wrong phase are rejected and the world is unchanged',
        'T3: a lineup with an unknown clone is rejected and the world is unchanged',
        'T3: illegal lineups are rejected and the world is unchanged',
        'T3: tactics outside WM-53 are rejected and the world is unchanged',
        'T3: a draft pick out of turn or outside the round is rejected and the world is unchanged',
        'T3: an unknown command type is rejected and the world is unchanged',
        'T3: a youth pick out of turn or of a non-prospect is rejected and the world is unchanged',
        'T3: every club command without a club is rejected no-club and the world is unchanged',
        'T3: an unknown or closed job offer is rejected and the world is unchanged',
        "T3: a release of an unknown clone, another club's clone or one that breaks a minimum is rejected and the world is unchanged",
        'T3: negotiation commands with bad amounts or lengths are rejected and the world is unchanged',
        'T3: an unknown or closed negotiation or a counter out of turn is rejected and the world is unchanged',
        'T3: an offer for an own clone or a clone in talks is rejected and the world is unchanged',
        "T3: the user's commands as seller with bad amounts, out of turn or on a closed bid are rejected and the world is unchanged",
        "T3: no event, decision or rejection of a window with AI bids, renewals and the user's talks carries the hidden part of a negotiation",
        'T3: malformed queries are rejected with their code and the world is unchanged',
        'T3: malformed followed-match commands are rejected and the open match and world are unchanged',
        'T3: malformed benches, takers and emergency signings are rejected and the world is unchanged',
        'T3: an end-loan of a clone not on loan at the user is rejected and the world is unchanged',
      ],
    },
    {
      component: 'game/src/worker',
      file: 'game/test/protocol.security.ts',
      tests: [
        'T3: an unknown message kind or type through the host is refused and the world is unchanged',
        'T3: a wrong protocol version through the host is refused and the world is unchanged',
        'T3: extra keys through the host are refused and the world is unchanged',
        'T3: non-finite, fractional or unsafe numbers through the host are refused and the world is unchanged',
        'T3: a bad club id through the host is refused or rejected and the world is unchanged',
        'T3: a set-lineup with an injured, a duplicated or another club\'s clone through the host is rejected and the saved lineup kept',
        'T3: a decision action sent after its decision is resolved through the host is rejected and the world is unchanged',
        "T3: a fractional or negative fee, an offer on the user's own clone or on a clone in talks, a counter out of turn and another club's release are refused or rejected, and the world is unchanged",
        "T3: set-listed for another club's clone, a free agent or an academy clone, or with a non-integer id or a non-boolean flag, is refused or rejected, and the world is unchanged",
        'T3: the export and import requests refuse malformed shapes through the host and the world is unchanged',
      ],
    },
  ],
  T4: [{
    component: 'game/src/persistence',
    file: 'game/test/persistence.security.ts',
    tests: [
      'T4: a write that fails after the new key is taken leaves the pointer and the previous snapshot as they were',
      'T4: a fault during the pointer swap leaves the pointer as it was, and the next save sweeps the orphan',
      'T4: a fault during pruning keeps the new save and the previous one loadable, and the next save prunes',
    ],
  }],
  T5: [{
    component: 'game/src',
    file: 'game/test/static.security.ts',
    tests: [
      'T5: game/src holds no dangerouslySetInnerHTML',
      'T5: the static check finds a planted dangerouslySetInnerHTML',
    ],
  }],
  T6: [{
    component: 'game',
    file: 'game/test/static.security.ts',
    tests: [
      'T6: check-no-deploy passes on the repository',
      'T6: check-no-deploy fails on each hosting or workflow configuration and on a tracked game/dist',
      'T6: check-no-deploy passes on the test workflows and fails on one that names a deploy',
      'T6: game.sh refuses a local almanac for the app',
      'T6: game.sh refuses a local almanac for the deploy',
      'T6: game.sh refuses a local editor for a published build',
      'T6: game.sh refuses the local almanac on another host or an every-interface LOCAL_ALMANAC_HOST',
      'T6: check-no-deploy passes on an ignored, untracked game/dist',
    ],
  }],
  T7: [{
    component: 'game',
    file: 'game/test/audit.security.ts',
    tests: ['T7: no production dependency carries a high or critical advisory'],
    optional: true,
  }],
  T8: [{
    component: 'game/desktop',
    file: 'game/test/desktop.security.ts',
    tests: [
      'T8: the desktop window runs its page in the sandbox, isolated and without Node',
      'T8: the desktop app is built with its fuses closed',
      'T8: the desktop preload gives the page one constant and no channel',
    ],
  }],
}

type Status = 'passed' | 'failed' | 'error' | 'skipped'
interface Check { id: string; required: boolean; status: Status; reason: string }

const skipReasons = new Map<string, string>()

// Outcome per test name, with a skipped test's reason; when two tests share a name the worse outcome
// stands, so a passing duplicate cannot mask a failing one.
async function testOutcomes(file: string): Promise<Map<string, Status>> {
  const rank: Record<Status, number> = { passed: 0, skipped: 1, error: 2, failed: 3 }
  const outcomes = new Map<string, Status>()
  const note = (name: string, status: Status, why?: string) => {
    const prev = outcomes.get(name)
    if (!prev || rank[status] > rank[prev]) outcomes.set(name, status)
    if (why) skipReasons.set(name, why)
  }
  for await (const event of run({ files: [path.join(ROOT, file)], concurrency: false })) {
    const why = event.type === 'test:pass' && typeof event.data.skip === 'string' ? event.data.skip : undefined
    if (event.type === 'test:pass') note(event.data.name, event.data.skip || event.data.todo ? 'skipped' : 'passed', why)
    if (event.type === 'test:fail') note(event.data.name, 'failed')
  }
  return outcomes
}

// One verification: its file exists, every mapped test ran and passed, and no test of the file names the
// threat without being mapped.
async function verify(id: string, v: Verification): Promise<{ status: Status; reason: string }> {
  if (!v.file || v.tests.length === 0 || !fs.existsSync(path.join(ROOT, v.file))) {
    return { status: 'error', reason: `${v.component} exists but no verification is mapped` }
  }
  const outcomes = await testOutcomes(v.file)
  const unmapped = [...outcomes.keys()].filter((name) => name.startsWith(`${id}:`) && !v.tests.includes(name))
  const results = v.tests.map((name) => [name, outcomes.get(name)] as const)
  const missing = results.filter(([, s]) => s === undefined).map(([n]) => n)
  const bad = results.filter(([, s]) => s && s !== 'passed')
  if (missing.length || unmapped.length) {
    return { status: 'error', reason: `${v.file}: missing: ${missing.join(' | ') || '—'}; unmapped: ${unmapped.join(' | ') || '—'}` }
  }
  if (bad.length) {
    const reason = bad.map(([n, s]) => `${s}: ${n}${skipReasons.has(n) ? ` (${skipReasons.get(n)})` : ''}`).join(' | ')
    return { status: bad.some(([, s]) => s === 'failed') ? 'failed' : 'skipped', reason }
  }
  return { status: 'passed', reason: `${v.tests.length}/${v.tests.length} mapped tests passed in ${v.file}` }
}

// A check run through a command: 0 passed, a non-zero exit failed, a missing tool skipped (never clean).
function commandCheck(id: string, file: string, args: string[], cwd: string, passed: string, failed: string): Check {
  try {
    execFileSync(file, args, { cwd, stdio: 'ignore' })
    return { id, required: true, status: 'passed', reason: passed }
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return { id, required: false, status: 'skipped', reason: `${file} is not installed` }
    return { id, required: true, status: 'failed', reason: failed }
  }
}

async function main(): Promise<number> {
  const declared = [...fs.readFileSync(path.join(ROOT, 'THREATS.md'), 'utf8').matchAll(/^### (T\d+) — /gm)].map((m) => m[1])
  const checks: Check[] = []
  if (declared.length === 0 || new Set(declared).size !== declared.length) {
    checks.push({ id: 'THREAT-MAPPING', required: true, status: 'error', reason: 'THREATS.md declares no threat or repeats an ID' })
  }
  for (const id of Object.keys(VERIFICATIONS).filter((id) => !declared.includes(id))) {
    checks.push({ id, required: true, status: 'error', reason: 'mapped here but not declared in THREATS.md' })
  }
  for (const id of declared) {
    const list = VERIFICATIONS[id]
    if (!list || list.length === 0) { checks.push({ id, required: true, status: 'error', reason: 'declared threat has no mapping' }); continue }
    const applicable = list.filter((v) => fs.existsSync(path.join(ROOT, v.component)))
    if (applicable.length === 0) {
      checks.push({ id, required: false, status: 'skipped', reason: `not applicable until ${list.map((v) => v.component).join(' or ')} exists` })
      continue
    }
    const parts: { status: Status; reason: string; optional: boolean }[] = []
    for (const v of applicable) parts.push({ ...(await verify(id, v)), optional: v.optional === true })
    const reason = parts.map((p) => p.reason).join('; ')
    // An optional verification that was skipped neither passes nor fails its threat.
    const counted = parts.filter((p) => !(p.optional && p.status === 'skipped'))
    if (counted.length === 0) { checks.push({ id, required: false, status: 'skipped', reason }); continue }
    const worst = (['error', 'failed', 'skipped', 'passed'] as Status[]).find((st) => counted.some((p) => p.status === st))!
    checks.push({ id, required: true, status: worst, reason })
  }
  checks.push(commandCheck('SECRET-SCAN', 'gitleaks', ['git', '--no-banner', '--redact', '--log-level', 'error', ROOT], ROOT, 'no leak in the git history', 'gitleaks found a leak: run it with --verbose'))
  checks.push(commandCheck('LOCK-ROOT', 'npm', ['ls', '--all', '--package-lock-only'], ROOT, 'package-lock.json matches package.json', 'package-lock.json is out of step with package.json'))
  for (const c of checks) console.log(`  ${c.status.toUpperCase().padEnd(7)} ${c.id}${c.required ? '' : ' (optional)'} — ${c.reason}`)
  console.log(JSON.stringify({ flow: 'security', scope: 'full', checks }))
  if (checks.some((c) => c.status === 'error')) return 2
  if (!checks.some((c) => c.status === 'passed')) return 1
  return checks.some((c) => c.required && c.status !== 'passed') ? 1 : 0
}

process.exitCode = await main()
