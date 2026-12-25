// the user's club's deals since the last league matchday played, newest first, each with the clone's role (NWS-036);
// and all its deals of the season, newest first, for the Market's Completed switch (NWS-037). One synthetic 20-club career is
// walked with the user's club under the AI rule from New Career to summer-window day 4 of season 2; the newspaper and
// negotiations queries are read after every command, and the expected lines come from the world's news, never from the days.
// Run by own-deals.test.ts and by specs/adapters/news.ts.
import assert from 'node:assert/strict'

import {
  WM91, afterRollover, applyCommand, assertViewShape, createCareer, harnessAnswer, nextStep, passDeadline, runQuery, todaysFriendly,
  type Command, type NegotiationsView, type NewspaperView, type Session, type TransferNews, type World,
} from '../src/index.ts'
import { pack } from './codec-rows.ts'
import { testUser } from './synthetic-pack.ts'

const SEED = 'nws-g248'
const KINDS = new Set<TransferNews['kind']>(['purchase', 'free-agent', 'upkeep', 'pre-agreement', 'pre-contract', 'loan', 'loan-return'])

const lineOf = (n: TransferNews, w: World) =>
  ({ cloneId: n.cloneId, kind: n.kind, fromClubId: n.fromClubId, toClubId: n.toClubId, feeK: n.feeK, window: n.window, day: n.day, role: w.clones[n.cloneId].role, share: n.share, paidK: n.paidK })

const dealOf = (d: NegotiationsView['completed'][number]) =>
  ({ cloneId: d.cloneId, kind: d.kind, fromClubId: d.fromClubId, toClubId: d.toClubId, feeK: d.feeK, window: d.window, day: d.day, role: d.role, share: d.share, paidK: d.paidK })

interface Bounds { boundary: number; prevBoundary: number }

/** The user's club's listed kinds of the season in `items`; a loan that ran to the rollover is not among them. */
function userDeals(w: World, items: TransferNews[]): TransferNews[] {
  const user = w.userClubId
  return items.filter((n) => n.season === w.season && KINDS.has(n.kind) && !(n.kind === 'loan-return' && n.window === 'rollover') && user !== null && (n.fromClubId === user || n.toClubId === user))
}

/** The view's lines for `items`: the pre-agreement and pre-contract whose move is listed with them are left out, newest first. */
function expectedLines(w: World, items: TransferNews[]) {
  const moved = new Set(items.filter((n) => n.kind === 'purchase' || n.kind === 'free-agent').map((n) => `${n.cloneId}|${n.toClubId}`))
  return items
    .filter((n) => !((n.kind === 'pre-agreement' || n.kind === 'pre-contract') && moved.has(`${n.cloneId}|${n.toClubId}`)))
    .filter((n) => Object.hasOwn(w.clones, n.cloneId))
    .reverse()
    .map((n) => lineOf(n, w))
}

/**
 * The start of the slice the Home's notice reads at the phase: a window day from the second holds the window's deals dated
 * the day before and that day (the day 2 boundary also skips the rollover's items); matchday 1 and 20 hold the deadline
 * day's deals; otherwise the boundary set before the last league matchday played (or the rollover).
 */
function sliceStart(w: World, b: Bounds): number {
  const p = w.phase
  if ((p.kind === 'summer-window' || p.kind === 'winter-window') && p.day >= 2) return p.day === 2 ? b.boundary : b.prevBoundary
  if (p.kind === 'matchday' && (p.next === 1 || p.next === WM91.winterAfterMatchday + 1)) return b.prevBoundary
  return b.boundary
}

/** Walks the career once, reading `check` after every command with the slice boundaries it tracks. */
function walk(check: (s: Session, what: string, bounds: Bounds) => void): void {
  const s = createCareer(pack, { seed: SEED, userClubId: pack.league.clubIds[0], ...testUser(pack) }) as Session
  s.harness = { userAi: true }
  const w = s.world
  let boundary = 0, prevBoundary = 0, season = w.season
  const apply = (cmd: Command): void => {
    if (cmd.type === 'advance-window-day') { prevBoundary = boundary; boundary = (w.news ?? []).length }
    if (cmd.type === 'play-matchday') boundary = (w.news ?? []).length
    const before = w.season
    const r = applyCommand(s, cmd)
    assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
    if (w.season !== before) { boundary = 0; prevBoundary = 0; season = w.season }
    check(s, cmd.type, { boundary, prevBoundary })
  }
  for (let n = 0; !(w.season === 2 && w.phase.kind === 'summer-window' && w.phase.day === 4); n++) {
    assert.ok(n < 5000, 'no stop in 5000 commands')
    if (w.phase.kind === 'season-end') {
      apply({ type: 'continue' })
      while (w.phase.kind === 'season-end') apply(harnessAnswer(s))
      afterRollover(s)
      check(s, 'afterRollover', { boundary, prevBoundary })
      continue
    }
    const step = nextStep(s, 'season-end')
    if ('stop' in step && step.stop !== 'decision') { if ((w.phase.kind as string) === 'season-end') continue; throw new Error(`stopped: ${step.stop}`) }
    if ('stop' in step && passDeadline(s)) { check(s, 'passDeadline', { boundary, prevBoundary }); continue }
    const cmd = 'stop' in step ? harnessAnswer(s) : step
    if (cmd.type === 'advance-window-day' && todaysFriendly(w)) apply({ type: 'play-friendly' })
    apply(cmd)
  }
  assert.ok(season === 2 && w.season === 2)
}

/** the advance from winter's day 1 to day 2 publishes the loans AI borrowers end dated day 1, so day 3's slice still holds them and its notice does not. */
const staleReturn = (w: World, n: TransferNews): boolean =>
  n.kind === 'loan-return' && n.window === 'winter' && n.day === 1 && w.phase.kind === 'winter-window' && w.phase.day === 3

export function nws036(): void {
  let outPoints = 0, inPoints = 0, shaped = false, cutPoints = 0
  walk((s, what, bounds) => {
    const w = s.world
    const user = w.userClubId
    const view = runQuery(s, { type: 'newspaper' }) as NewspaperView
    const expected = expectedLines(w, userDeals(w, (w.news ?? []).slice(sliceStart(w, bounds))).filter((n) => !staleReturn(w, n)))
    const actual = view.ownDeals.map(dealOf)
    assert.deepEqual(actual, expected, `${what}: season ${w.season} ${JSON.stringify(w.phase)}`)
    if (expected.length && !shaped) { assertViewShape(view); shaped = true }
    if (user !== null) {
      if (expected.some((n) => n.fromClubId === user)) outPoints++
      if (expected.some((n) => n.toClubId === user)) inPoints++
    }
    const p = w.phase
    if ((p.kind === 'summer-window' || p.kind === 'winter-window') && p.day >= 2 && expected.length > 0) cutPoints++
  })
  assert.ok(outPoints > 0, `the walk lists moves out of the user's club (${outPoints} points)`)
  assert.ok(inPoints > 0, `the walk lists moves into the user's club (${inPoints} points)`)
  assert.ok(cutPoints > 0, `the walk checks a non-empty window-day cut (${cutPoints} points)`)
}

export function nws037(): void {
  let shaped = false, cutPoints = 0, morePoints = 0
  walk((s, what) => {
    const w = s.world
    const user = w.userClubId
    const view = runQuery(s, { type: 'negotiations' }) as NegotiationsView
    const news = runQuery(s, { type: 'newspaper' }) as NewspaperView
    const expected = expectedLines(w, userDeals(w, w.news ?? []))
    const completed = view.completed.map(dealOf)
    assert.deepEqual(completed, expected, `${what}: season ${w.season} ${JSON.stringify(w.phase)}`)
    if (expected.length && !shaped) { assertViewShape(view); shaped = true }
    const own = news.ownDeals.map(dealOf)
    for (const l of own) assert.ok(completed.some((c) => JSON.stringify(c) === JSON.stringify(l)), `${what}: ownDeals line ${l.cloneId} in completed`)
    const p = w.phase
    if ((p.kind === 'summer-window' || p.kind === 'winter-window') && p.day >= 2 && own.length > 0) cutPoints++
    if (completed.length > own.length) morePoints++
    if (user === null) assert.equal(completed.length, 0)
  })
  assert.ok(cutPoints > 0, `the walk checks a non-empty window-day cut (${cutPoints} points)`)
  assert.ok(morePoints > 0, `the walk checks completed holding more than ownDeals (${morePoints} points)`)
}
