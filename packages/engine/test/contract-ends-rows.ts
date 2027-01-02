// contract-end rows (CEN-001, CEN-002, CEN-003). An invariant audit of every clone's contract end over a
// played 20-club synthetic career, and the Home's list of contracts ending (newspaper view contractsEnding).
// Shared by contract-ends.test.ts and specs/adapters/contract-ends.ts; scripts/contract-ends.ts runs the same audit on
// bigger worlds and more seasons.
import assert from 'node:assert/strict'

import {
  WM91, afterRollover, ageOf, applyCommand, createCareer, demand, nextStep, passDeadline, pendingDecisions, pendingOf, runQuery,
  type CloneId, type Command, type EngineEvent, type IssueKey, type Phase, type Session, type World,
} from '../src/index.ts'
import { lendClone } from '../src/loans.ts'
import { pack } from './codec-rows.ts'
import { testUser } from './synthetic-pack.ts'

export interface Audit {
  commands: number; checks: number; failures: Record<string, string[]>; counts: Record<string, number>
  renewals: number; early: number; releases: number; ended: number; renewedAtEnd: number
}

type SnapEntry = { club: number | null; until: number | null; academy: boolean; renewal: boolean }
type Snap = Map<CloneId, SnapEntry>

const snap = (w: World): Snap => new Map(Object.values(w.clones).map((c) => [c.id, {
  club: c.clubId, until: c.contract?.untilSeason ?? null, academy: c.contract?.academy ?? false, renewal: c.contract?.renewalWageK !== undefined,
}]))

/** The user's clones whose contracts end this season, with no renewal agreed and no pending transfer, by id. */
function endingIds(w: World): number[] {
  if (w.userClubId === null) return []
  return Object.values(w.clones)
    .filter((c) => (c.loan ? c.loan.ownerId : c.clubId) === w.userClubId && c.contract && c.contract.renewalWageK === undefined
      && c.contract.untilSeason === w.season && pendingOf(w, c.id) === undefined)
    .map((c) => c.id).sort((a, b) => a - b)
}
/** The expected Home contract list for an issue key: season -> sorted clone ids (only summer day 1 and matchday 19). */
function expectedLists(w: World, key: IssueKey | undefined): Map<number, number[]> {
  const out = new Map<number, number[]>()
  if (w.userClubId === null || !key) return out
  const summer = key.kind === 'window' && key.window === 'summer' && key.day === 1
  const winter = key.kind === 'matchday' && key.matchday === WM91.winterAfterMatchday
  if (!summer && !winter) return out
  const ids = endingIds(w)
  if (ids.length) out.set(w.season, ids)
  return out
}
/** The expected live Home contract list: this season's ending contracts on every day of the season, empty in the draft and at its end. */
function expectedLive(w: World): Map<number, number[]> {
  const out = new Map<number, number[]>()
  const live = w.phase.kind === 'summer-window' || w.phase.kind === 'matchday' || w.phase.kind === 'cup-day' || w.phase.kind === 'winter-window'
  if (!live || w.userClubId === null) return out
  const ids = endingIds(w)
  if (ids.length) out.set(w.season, ids)
  return out
}
const entries = (m: Map<number, number[]>): [number, number[]][] => [...m.entries()].sort((a, b) => a[0] - b[0])

const walks = new Map<string, Audit>()

/**
 * Play `session` until `reached` says to stop, checking every clone's contract end after each command and calling
 * `onSeason` at the end of each season played.
 */
export function auditCareer(
  session: Session, mode: 'ai' | 'user', reached: (s: Session) => boolean, onSeason?: (s: Session, a: Audit) => void,
): Audit {
  const s = session
  if (mode === 'ai') s.harness = { userAi: true }

  let commands = 0, checks = 0, renewals = 0, early = 0, releases = 0, ended = 0, renewedAtEnd = 0
  const failures: Record<string, string[]> = {}
  const counts: Record<string, number> = {}
  const fail = (kind: string, msg: string): void => {
    counts[kind] = (counts[kind] ?? 0) + 1
    const list = failures[kind] ??= []
    if (list.length < 5) list.push(msg)
  }

  function check(w: World, before: Snap, events: EngineEvent[], what: string, seasonBefore: number, phaseBefore: Phase): void {
    const named = new Set<number>(), leftClubs = new Set<number>()
    for (const e of events) {
      if (e.type === 'transfer-news') named.add(e.item.cloneId)
      else if (e.type === 'entry-drafted' || e.type === 'youth-drafted' || e.type === 'draft-picked' || e.type === 'clone-retired') named.add(e.cloneId)
      else if (e.type === 'club-left') leftClubs.add(e.clubId)
    }
    const draftEnd = phaseBefore.kind === 'draft' && w.phase.kind !== 'draft'
    for (const c of Object.values(w.clones)) {
      checks++
      const b = before.get(c.id)
      const until = c.contract?.untilSeason ?? null
      if (draftEnd) {
        if (c.clubId !== null) {
          if (!c.contract || c.contract.untilSeason < w.season) fail('origin', `${what} s${w.season} clone ${c.id} club ${c.clubId} until ${until ?? 'none'}`)
        } else if (c.contract) fail('origin', `${what} s${w.season} clone ${c.id} no club, until ${until}`)
      }
      if (b && !draftEnd && (b.club !== c.clubId || b.until !== until) && !named.has(c.id) && !(b.club !== null && leftClubs.has(b.club))) {
        fail('a', `${what} s${w.season} clone ${c.id} club ${b.club}->${c.clubId} until ${b.until}->${until}`)
      }
      if (b && b.club === c.clubId && b.until !== null && until !== null && until < b.until) {
        fail('b-back', `${what} s${w.season} clone ${c.id} until ${b.until}->${until}`)
      }
      if (c.clubId !== null && c.contract && c.contract.untilSeason < w.season && !pendingOf(w, c.id)) {
        fail('b-ended', `${what} s${w.season} ${w.phase.kind} clone ${c.id} until ${c.contract.untilSeason}`)
      }
      if (w.phase.kind !== 'draft') {
        if (c.clubId !== null && !c.contract) fail('b-contract', `${what} s${w.season} clone ${c.id} club ${c.clubId} no contract`)
        if (c.clubId === null && c.contract) fail('b-contract', `${what} s${w.season} clone ${c.id} no club, until ${until}`)
      }
    }
    if (w.season !== seasonBefore) {
      for (const [id, b] of before) {
        if (b.club === null || b.until === null) continue
        const c = w.clones[id]
        // a renewal agreed in the last season takes its new wage at the rollover
        if (b.renewal) {
          if (c && c.clubId === b.club && c.contract && c.contract.untilSeason >= w.season) renewedAtEnd++
          continue
        }
        if (b.until !== seasonBefore) continue
        if (!c || c.clubId !== b.club) { ended++; continue }
        if (c.contract && c.contract.untilSeason >= w.season) { renewedAtEnd++; continue }
        if (pendingOf(w, id)) continue
        fail('c', `${what} s${w.season} clone ${id} still at ${c.clubId} until ${c.contract?.untilSeason ?? 'none'}`)
      }
    }
    const user = w.userClubId
    const newspaper = runQuery(s, { type: 'newspaper' })
    if (user !== null && newspaper.kind === 'newspaper') {
      const contracts = runQuery(s, { type: 'contracts' })
      if (contracts.kind === 'contracts') {
        for (const row of contracts.rows) {
          const c = w.clones[row.row.cloneId as CloneId]
          if (!c) continue
          const want = !!c.contract && c.contract.untilSeason === w.season
          if (row.lastSeason !== want) fail('d-contracts', `${what} s${w.season} clone ${c.id} lastSeason ${row.lastSeason} want ${want}`)
          const end = c.contract?.untilSeason ?? null
          if (row.row.contractEnd !== end) fail('d-contracts', `${what} s${w.season} clone ${c.id} contractEnd ${row.row.contractEnd} want ${end}`)
        }
      }
      const gotRaw = newspaper.contractsEnding ?? []
      const got = new Map<number, number[]>()
      for (const l of gotRaw) got.set(l.untilSeason, l.clones.map((x) => x.cloneId).sort((a, b) => a - b))
      const want = expectedLive(w)
      if (JSON.stringify(entries(got)) !== JSON.stringify(entries(want))) {
        fail('d-notice', `${what} s${w.season} ${JSON.stringify(w.phase)} got ${JSON.stringify(entries(got))} want ${JSON.stringify(entries(want))}`)
      }
    }
    for (const e of events) {
      if (e.type !== 'issue-published') continue
      const issue = w.press?.issues.find((i) => i.number === e.number && i.key.season === e.season)
      if (!issue) { fail('d-issue', `${what} s${w.season} issue ${e.number} not found`); continue }
      const got = new Map<number, number[]>()
      for (const sec of issue.sections) for (const item of sec.items) {
        if (item.kind === 'contracts-ending') got.set(item.untilSeason, [...item.cloneIds].sort((a, b) => a - b))
      }
      const want = expectedLists(w, issue.key)
      if (JSON.stringify(entries(got)) !== JSON.stringify(entries(want))) {
        fail('d-issue', `${what} s${w.season} issue ${e.number} ${JSON.stringify(issue.key)} got ${JSON.stringify(entries(got))} want ${JSON.stringify(entries(want))}`)
      }
    }
    const career = runQuery(s, { type: 'career' })
    if (newspaper.kind === 'newspaper' && newspaper.season !== w.season) fail('d-season', `${what} newspaper season ${newspaper.season} want ${w.season}`)
    if (career.kind === 'career' && career.season !== w.season) fail('d-season', `${what} career season ${career.season} want ${w.season}`)
  }

  function countCommand(cmd: Command | null, before: Snap, events: EngineEvent[], seasonBefore: number): void {
    if (cmd?.type === 'release-clone') releases++
    const user = s.world.userClubId
    for (const e of events) {
      if (e.type !== 'transfer-news' || e.item.kind !== 'renewal') continue
      const b = before.get(e.item.cloneId)
      if (!b || b.club === null || b.club !== user || b.until === null) continue
      if (b.until === seasonBefore) renewals++
      else if (b.until > seasonBefore) early++
    }
  }

  function step(cmd: Command, opts: { soft?: boolean; quiet?: boolean } = {}): boolean {
    const before = snap(s.world), seasonBefore = s.world.season, phaseBefore = { ...s.world.phase }
    const r = applyCommand(s, cmd)
    if (!r.ok) {
      if (opts.soft && cmd.type === 'accept') return step({ type: 'walk-away', negotiationId: cmd.negotiationId })
      if (opts.quiet) return false
      throw new Error(`${cmd.type}: ${JSON.stringify(r.rejection)}`)
    }
    commands++
    countCommand(cmd, before, r.events, seasonBefore)
    check(s.world, before, r.events, cmd.type, seasonBefore, phaseBefore)
    return true
  }

  function rolloverStep(): void {
    const before = snap(s.world), seasonBefore = s.world.season, phaseBefore = { ...s.world.phase }
    const newsBefore = s.world.news?.length ?? 0
    afterRollover(s)
    const added = (s.world.news ?? []).slice(newsBefore).map((item): EngineEvent => ({ type: 'transfer-news', item }))
    commands++
    countCommand(null, before, added, seasonBefore)
    check(s.world, before, added, 'afterRollover', seasonBefore, phaseBefore)
  }

  const answer = (): Command => {
    const d = pendingDecisions(s)[0]
    switch (d?.kind) {
      case 'draft-pick': return { type: 'auto-complete-draft' }
      case 'lineup-invalid': return { type: 'auto-pick-lineup', rotation: true }
      case 'youth-pick': return { type: 'auto-draft-youth' }
      case 'job-offer': return { type: 'accept-offer', offerId: d.offerId }
      case 'squad-short': return { type: 'auto-sign-emergency' }
      case 'choose-coach': {
        const v = runQuery(s, { type: 'pack-coaches' })
        if (v.kind !== 'coach-list' || !v.free?.length) throw new Error('no free coach')
        return { type: 'choose-coach', coachId: v.free[0] }
      }
      case 'negotiation-reply': {
        const n = s.world.market!.negotiations.find((x) => x.id === d.negotiationId)!
        if (n.kind === 'renewal' && n.buyerId === s.world.userClubId) return { type: 'accept', negotiationId: n.id }
        return { type: 'walk-away', negotiationId: n.id }
      }
      default: throw new Error(`cannot answer ${d?.kind}`)
    }
  }

  const seen = new Set<string>()
  function userTurn(): void {
    const w = s.world, p = w.phase, user = w.userClubId
    if (user === null || (p.kind !== 'summer-window' && p.kind !== 'winter-window') || p.day !== 1) return
    const key = `${w.season}-${p.kind}`
    if (seen.has(key)) return
    seen.add(key)
    const mine = Object.values(w.clones).filter((c) => c.clubId === user && c.contract).sort((a, b) => a.id - b.id)
    const last = mine.filter((c) => !c.contract!.academy && c.contract!.renewalWageK === undefined && c.contract!.untilSeason === w.season)
    last.forEach((c, i) => {
      if (i % 2) return
      const d = demand(w, s.derived, c.id)
      step({ type: 'open-negotiation', cloneId: c.id, wageK: Math.ceil(d.wageK * 1.25), years: d.years }, { quiet: true })
    })
    const mid = mine.find((c) => !c.contract!.academy && c.contract!.renewalWageK === undefined && c.contract!.untilSeason === w.season + 2)
    if (mid) {
      const d = demand(w, s.derived, mid.id)
      step({ type: 'open-negotiation', cloneId: mid.id, wageK: Math.ceil(d.wageK * 1.25), years: 3 }, { quiet: true })
    }
    if (p.kind === 'summer-window') {
      const elig = mine.filter((c) => ageOf(c, w.season) >= 18)
      if (elig.length > 24) {
        const x = elig[elig.length - 1]
        step({ type: 'release-clone', cloneId: x.id }, { quiet: true })
      }
    }
  }

  const auditNow = (): Audit => ({ commands, checks, failures, counts, renewals, early, releases, ended, renewedAtEnd })
  for (let y = 1; !reached(s); y++) {
    if (y > 1) {
      step({ type: 'continue' })
      while (s.world.phase.kind === 'season-end') {
        const a = answer()
        step(a, { soft: a.type === 'accept' })
      }
      rolloverStep()
    }
    for (;;) {
      if (reached(s)) break
      const st = nextStep(s, 'season-end')
      if ('stop' in st && st.stop !== 'decision') break
      if ('stop' in st && passDeadline(s)) continue
      if (mode === 'user' && !('stop' in st)) userTurn()
      if ('stop' in st) {
        const a = answer()
        step(a, { soft: a.type === 'accept' })
      } else {
        step(st)
      }
      if (reached(s)) break
    }
    onSeason?.(s, auditNow())
  }

  return auditNow()
}

export function walk(seed: string, mode: 'ai' | 'user'): Audit {
  const cacheKey = `${mode}:${seed}`
  const hit = walks.get(cacheKey)
  if (hit) return hit

  const created = createCareer(pack, { seed, userClubId: pack.league.clubIds[0], ...testUser(pack) })
  if ('error' in created) throw new Error(`createCareer: ${created.error}`)
  const audit = auditCareer(
    created, mode, (s) => s.world.season === 3 && s.world.phase.kind === 'summer-window' && s.world.phase.day === 3,
  )
  walks.set(cacheKey, audit)
  return audit
}

function assertClean(a: Audit, label: string): void {
  assert.equal(Object.keys(a.counts).length, 0, `${label}: contract-end failures: ${JSON.stringify(a.failures)}`)
}

export function cen001(): void {
  const a = walk('cen-001', 'ai')
  assertClean(a, 'CEN-001')
  assert.ok(a.ended > 0, `CEN-001: no contract ended at a rollover (${JSON.stringify(a)})`)
  assert.ok(a.renewedAtEnd > 0, `CEN-001: no contract renewed at a rollover (${JSON.stringify(a)})`)
}

export function cen002(): void {
  const a = walk('cen-002', 'user')
  assertClean(a, 'CEN-002')
  assert.ok(a.renewals >= 1, `CEN-002: no last-season renewal (${JSON.stringify(a)})`)
  assert.ok(a.early >= 1, `CEN-002: no early renewal (${JSON.stringify(a)})`)
  assert.ok(a.releases >= 1, `CEN-002: no release (${JSON.stringify(a)})`)
}

export function cen003(): void {
  // cen-003-j: the first seed tried (cen-003, -b … -j) whose summer day 1 issue lists 3 contracts ending in season 1
  // and whose days 2 and 3 advance with no bid waiting for the user
  const seed = 'cen-003-j'
  const created = createCareer(pack, { seed, userClubId: pack.league.clubIds[0], ...testUser(pack) })
  if ('error' in created) throw new Error(`CEN-003 createCareer: ${created.error}`)
  const s: Session = created
  const r = applyCommand(s, { type: 'auto-complete-draft' })
  assert.ok(r.ok, `${seed}: auto-complete-draft rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  const view = runQuery(s, { type: 'newspaper' })
  assert.ok(view.kind === 'newspaper', `CEN-003: newspaper query did not return a newspaper`)
  assert.ok(view.issue, `CEN-003: no issue after auto-complete-draft`)
  const listed = view.issue.sections.flatMap((x) => x.items)
    .flatMap((i) => i.kind === 'contracts-ending' && i.untilSeason === 1 ? i.clones.map((c) => c.cloneId) : [])
  assert.ok(listed.length >= 3, `CEN-003: seed ${seed} listed ${listed.length} contracts ending in season 1`)
  const w = s.world
  const first = listed[0] as CloneId, last = listed[listed.length - 1] as CloneId
  const d = demand(w, s.derived, first)
  const open = applyCommand(s, { type: 'open-negotiation', cloneId: first, wageK: 2 * d.wageK, years: d.years })
  assert.ok(open.ok, `CEN-003: renewal open rejected: ${open.ok ? '' : JSON.stringify(open.rejection)}`)
  const rel = applyCommand(s, { type: 'release-clone', cloneId: last })
  assert.ok(rel.ok, `CEN-003: release rejected: ${rel.ok ? '' : JSON.stringify(rel.rejection)}`)
  const adv1 = applyCommand(s, { type: 'advance-window-day' })
  assert.ok(adv1.ok, `CEN-003: advance to day 2 rejected: ${adv1.ok ? '' : JSON.stringify(adv1.rejection)}`)
  assert.deepEqual(w.phase, { kind: 'summer-window', day: 2 })
  const v2 = runQuery(s, { type: 'newspaper' })
  assert.ok(v2.kind === 'newspaper')
  const issueIds = (v2.issue?.sections ?? []).flatMap((x) => x.items)
    .flatMap((i) => i.kind === 'contracts-ending' && i.untilSeason === 1 ? i.clones.map((c) => c.cloneId) : [])
  assert.ok(issueIds.includes(first), `CEN-003: day 1 issue no longer lists renewed clone ${first}`)
  assert.ok(issueIds.includes(last), `CEN-003: day 1 issue no longer lists released clone ${last}`)
  const ending2 = (v2.contractsEnding ?? [])
    .find((l) => l.untilSeason === 1)?.clones.map((c) => c.cloneId).sort((a, b) => a - b) ?? []
  const others = issueIds.filter((id) => id !== first && id !== last).sort((a, b) => a - b)
  assert.ok(!ending2.includes(first), `CEN-003: contractsEnding still lists renewed clone ${first}`)
  assert.ok(!ending2.includes(last), `CEN-003: contractsEnding still lists released clone ${last}`)
  assert.deepEqual(ending2, others, `CEN-003: contractsEnding for season 1 lists ${JSON.stringify(ending2)} want ${JSON.stringify(others)}`)
  const adv2 = applyCommand(s, { type: 'advance-window-day' })
  assert.ok(adv2.ok, `CEN-003: advance to day 3 rejected: ${adv2.ok ? '' : JSON.stringify(adv2.rejection)}`)
  assert.deepEqual(w.phase, { kind: 'summer-window', day: 3 })
  const v3 = runQuery(s, { type: 'newspaper' })
  assert.ok(v3.kind === 'newspaper')
  const ending3 = (v3.contractsEnding ?? [])
    .find((l) => l.untilSeason === 1)?.clones.map((c) => c.cloneId).sort((a, b) => a - b) ?? []
  assert.deepEqual(ending3, others, `CEN-003: contractsEnding on day 3 lists ${JSON.stringify(ending3)} want ${JSON.stringify(others)}`)
}

/** CEN-004: the list follows the contract's holder: a borrowed clone is out of it, a clone lent out stays in it. */
export function cen004(): void {
  const created = createCareer(pack, { seed: 'cen-003-d', userClubId: pack.league.clubIds[0], ...testUser(pack) })
  if ('error' in created) throw new Error(`CEN-004 createCareer: ${created.error}`)
  const s: Session = created, w = s.world, user = w.userClubId!
  const r = applyCommand(s, { type: 'auto-complete-draft' })
  assert.ok(r.ok, 'CEN-004: auto-complete-draft rejected')
  const listed = (): number[] => {
    const v = runQuery(s, { type: 'newspaper' })
    assert.ok(v.kind === 'newspaper')
    return (v.contractsEnding.find((l) => l.untilSeason === 1)?.clones ?? []).map((c) => c.cloneId).sort((a, b) => a - b)
  }
  const before = listed()
  const borrowed = Object.values(w.clones).find((c) => c.clubId !== null && c.clubId !== user && c.contract && !c.contract.academy
    && c.contract.renewalWageK === undefined && c.contract.untilSeason === 1)!
  const lent = w.clones[before[0] as CloneId]
  const other = borrowed.clubId!
  lendClone(w, borrowed, user, 50)
  lendClone(w, lent, other, 50)
  assert.equal(borrowed.clubId, user)
  assert.equal(lent.clubId, other)
  const after = listed()
  assert.ok(!after.includes(borrowed.id), `CEN-004: the list holds the borrowed clone ${borrowed.id}`)
  assert.ok(after.includes(lent.id), `CEN-004: the list leaves out the clone lent out ${lent.id}`)
  assert.deepEqual(after, before)
}
