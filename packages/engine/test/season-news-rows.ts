// Rows on the news of an ended season (NWS-030…NWS-034, SAV-018; WM-113): at the rollover the ended season's items leave
// `World.news` and its moves join `World.transfers`. One synthetic 20-club career is walked into season 3 by the commands of
// golden.test.ts's walk; every transfer-news event of the walk is kept, so the expected values come from the whole career's feed
// as the engine published it, never from the world's own record. Run by season-news.test.ts and by specs/adapters/news.ts and
// specs/adapters/save.ts.
import assert from 'node:assert/strict'

import {
  applyCommand, createCareer, decodeWorld, pendingDecisions, runQuery,
  type CloneCardView, type CloneId, type Command, type IssueRecord, type NewsItem, type Session, type TransferNews, type World, type WorldErrorCode, type WorldJson,
} from '../src/index.ts'
import { jsonOf, pack } from './codec-rows.ts'
import { testUser } from './synthetic-pack.ts'

/** The kinds of item where a clone changes club, which the transfers keep (WM-113, WM-276: a loan and its return). */
export const MOVE_KINDS: ReadonlySet<TransferNews['kind']> = new Set(['purchase', 'free-agent', 'upkeep', 'release', 'expiry', 'loan', 'loan-return'])
/**
 * A move as the transfers keep it: season, window, day, clone, the club left, the club joined, the fee (a purchase's, else 0);
 * WM-276: a loan's and a return's move carries `loan` or `return` as an eighth value.
 */
export const moveOf = (n: TransferNews): unknown[] => {
  const move: unknown[] = [n.season, n.window, n.day, n.cloneId, n.fromClubId, n.toClubId, n.kind === 'purchase' ? n.feeK : 0]
  return n.kind === 'loan' ? [...move, 'loan'] : n.kind === 'loan-return' ? [...move, 'return'] : move
}

type Record_ = Extract<NewsItem, { kind: 'record' }>
/** One issue as it came out: its record, the clone of each transfer item read from the whole feed, its record-fee items expected. */
interface Published { issue: IssueRecord; clones: Map<number, number>; fees: Record_[] }
interface Walk {
  session: Session
  feed: TransferNews[]                 // every transfer-news event of the career, oldest first
  stale: string[]                      // after a command, an item of an earlier season in the world's news
  issues: Published[]
  earlier: number                      // record-fee items of seasons 2 and 3 whose previous holder is of an earlier season
}

function next(s: Session): Command {
  // WM-282, WM-135: the user's board may sack him; he takes the first offer.
  const offer = pendingDecisions(s).find((d) => d.kind === 'job-offer')
  if (offer?.kind === 'job-offer') return { type: 'accept-offer', offerId: offer.offerId }
  const bid = pendingDecisions(s).find((d) => d.kind === 'negotiation-reply')
  if (bid?.kind === 'negotiation-reply') return { type: 'walk-away', negotiationId: bid.negotiationId }
  const p = s.world.phase
  if (p.kind === 'draft') return { type: 'auto-complete-draft' }
  if (p.kind === 'matchday') return { type: 'play-matchday' }
  if (p.kind === 'season-end') return p.stage.name === 'summary' ? { type: 'continue' } : { type: 'auto-draft-youth' }
  return { type: 'advance-window-day' }
}

/** The record-fee items an issue publishing the feed's items from `from` on prints, read from every purchase before them (WM-113). */
function feeRecords(feed: readonly TransferNews[], from: number): Record_[] {
  const out: Record_[] = []
  let top: { value: number; season: number } | null = null
  feed.forEach((n, i) => {
    if (n.kind !== 'purchase') return
    if (i >= from && n.feeK > (top?.value ?? 0)) out.push({ kind: 'record', record: 'record-fee', cloneId: n.cloneId, clubId: n.toClubId, value: n.feeK, previous: top })
    if (!top || n.feeK > top.value) top = { value: n.feeK, season: n.season }
  })
  return out
}

let walked: Walk | null = null
/** The career on seed nws-g109-5 from New Career to summer-window day 4 of season 3, once per process. */
export function walk(): Walk {
  if (walked) return walked
  const s = createCareer(pack, { seed: 'nws-g109-5', userClubId: pack.league.clubIds[0], ...testUser(pack) }) as Session
  const w: Walk = { session: s, feed: [], stale: [], issues: [], earlier: 0 }
  let published = 0   // the feed's length at the last issue
  for (let n = 0; !(s.world.season === 3 && s.world.phase.kind === 'summer-window' && s.world.phase.day === 4); n++) {
    assert.ok(n < 5000, 'no stop in 5000 commands')
    const cmd = next(s), r = applyCommand(s, cmd)
    assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : r.rejection.code}`)
    for (const e of r.events) if (e.type === 'transfer-news') w.feed.push(e.item)
    const old = (s.world.news ?? []).filter((x) => x.season < s.world.season).length
    if (old) w.stale.push(`${old} items of an earlier season after ${cmd.type} in season ${s.world.season}`)
    if (r.events.some((e) => e.type === 'issue-published')) {
      const issue = structuredClone(s.world.press!.issues.at(-1)!)
      const offset = w.feed.length - (s.world.news ?? []).length   // the items of earlier seasons, which left the world
      const clones = new Map<number, number>()
      for (const i of itemsOf(issue)) if (i.kind === 'transfer') clones.set(i.index, w.feed[offset + i.index]?.cloneId ?? -1)
      const fees = feeRecords(w.feed, published)
      w.issues.push({ issue, clones, fees })
      w.earlier += printedFees(issue).filter((x) => issue.key.season > 1 && x.previous !== null && x.previous.season < issue.key.season).length
      published = w.feed.length
    }
  }
  return (walked = w)
}

const itemsOf = (issue: IssueRecord): NewsItem[] => [...(issue.lead ? [issue.lead] : []), ...issue.sections.flatMap((x) => x.items)]
const printedFees = (issue: IssueRecord): Record_[] =>
  itemsOf(issue).filter((i): i is Record_ => i.kind === 'record' && i.record === 'record-fee')

/** NWS-030: after every command, the rollovers included, the world's news holds no item of an earlier season. */
export function nws030(): void {
  const w = walk()
  assert.deepEqual(w.stale, [])
  assert.ok(w.feed.some((n) => n.season === 1) && w.feed.some((n) => n.season === 2), 'the walk published items in seasons 1 and 2')
  assert.deepEqual(w.session.world.news, w.feed.filter((n) => n.season === 3), 'the news are season 3\'s items, in the order published')
}

/** NWS-031: the transfers hold every move of seasons 1 and 2, oldest first, and nothing else. */
export function nws031(): void {
  const w = walk(), past = w.feed.filter((n) => n.season < 3)
  const expected = past.filter((n) => MOVE_KINDS.has(n.kind)).map(moveOf)
  assert.ok(expected.length > 0)
  assert.deepEqual(w.session.world.transfers, expected)
  for (const kind of ['purchase', 'expiry'] as const) assert.ok(past.some((n) => n.kind === kind), `a ${kind} among the ended seasons' items`)
  assert.ok(past.some((n) => !MOVE_KINDS.has(n.kind)), 'an item that is no move among them')
}

/**
 * NWS-032: each issue's record-fee items are those computed from every purchase of the career before them: the printed ones a
 * prefix of them, and in a window issue all of them, printed or counted in the records' `more` item.
 */
export function nws032(): void {
  const w = walk()
  assert.deepEqual(w.stale, [], 'the world holds only the current season\'s news')
  let records = 0
  for (const { issue, fees } of w.issues) {
    const printed = printedFees(issue), tag = `${issue.key.kind} of season ${issue.key.season}`
    assert.deepEqual(printed, fees.slice(0, printed.length), tag)
    if (issue.key.kind === 'window') {
      const more = issue.sections.find((x) => x.id === 'records')?.items.find((i) => i.kind === 'more')
      assert.equal(printed.length + (more?.kind === 'more' ? more.count : 0), fees.length, tag)
    }
    records += fees.length
  }
  assert.ok(records > 0, 'the career set a record fee')
  assert.ok(w.earlier > 0, 'a record of seasons 2 or 3 names a holder of an earlier season')
}

/**
 * NWS-033: every transfer item of an issue names, when it comes out and at the end of the walk, the clone of the feed's item it
 * was published from; the news cursor stays within the news.
 */
export function nws033(): void {
  const w = walk(), s = w.session
  assert.deepEqual(w.stale, [], 'the world holds only the current season\'s news')
  let items = 0
  for (const { clones } of w.issues) for (const [index, clone] of clones) { assert.notEqual(clone, -1, `${index} beyond the feed`); items++ }
  assert.ok(items > 0)
  // the season's issues stored now still resolve to the clones they named when they came out
  const now = w.issues.filter((x) => x.issue.key.season === s.world.season)
  assert.ok(now.length >= 2 && now.some((x) => x.clones.size > 0), 'issues of season 3 with transfer items')
  assert.deepEqual(s.world.press!.issues, now.map((x) => x.issue))
  for (const { issue, clones } of now) for (const [index, clone] of clones) assert.equal(s.world.news![index].cloneId, clone, `${issue.key.kind} item ${index}`)
  assert.equal(s.world.press!.newsCursor <= (s.world.news ?? []).length, true)
}

/** NWS-034: the card of a clone with moves in earlier seasons and this one lists every move of his, oldest first, for the Stats table's season rows. */
export function nws034(): void {
  const w = walk(), s = w.session
  const moves = w.feed.filter((n) => MOVE_KINDS.has(n.kind))
  const by = new Map<number, TransferNews[]>()
  for (const n of moves) by.set(n.cloneId, [...(by.get(n.cloneId) ?? []), n])
  const [cloneId, own] = [...by].filter(([id, x]) => id in s.world.clones && x.some((n) => n.season < 3) && x.some((n) => n.season === 3))
    .sort((a, b) => b[1].length - a[1].length || a[0] - b[0])[0] ?? []
  assert.ok(cloneId !== undefined && own, 'a living clone with moves in an earlier season and in season 3')
  const card = runQuery(s, { type: 'clone', cloneId: cloneId as CloneId }) as CloneCardView
  const view = (n: TransferNews) => {
    const base = { season: n.season, window: n.window, day: n.day, fromClubId: n.fromClubId, toClubId: n.toClubId, feeK: n.kind === 'purchase' ? n.feeK : 0 }
    return n.kind === 'loan' ? { ...base, loan: 'loan' } : n.kind === 'loan-return' ? { ...base, loan: 'return' } : base   // WM-276
  }
  assert.deepEqual(card.transfers, own.map(view))
  const still = Object.values(s.world.clones).find((c) => !by.has(c.id))!
  assert.deepEqual((runQuery(s, { type: 'clone', cloneId: still.id }) as CloneCardView).transfers, [], 'a clone who never moved lists none')
}

// SAV-018: the walk's world at season 3 with one value of its transfers, or of its news, broken.
type Broken = (j: WorldJson) => void
export const SAV018: [WorldErrorCode, string, Broken][] = [
  ['transfers', 'a move of a window of the world\'s own season', (j) => { j.transfers!.findLast((m) => m[1] !== 'rollover')![0] = j.season }],
  ['transfers', 'a move of season 2 before one of season 1', (j) => { const t = j.transfers!; t.unshift(t.splice(t.findIndex((m) => m[0] === 2), 1)[0]) }],
  ['transfers', 'a move with neither club', (j) => { const m = j.transfers!.find((x) => x[4] === null)!; m[5] = null }],
  ['transfers', 'a fee on a move with one club', (j) => { j.transfers!.find((x) => x[4] === null)![6] = 100 }],
  ['transfers', 'a clone at nextCloneId', (j) => { j.transfers![0][3] = j.nextCloneId as CloneId }],
  ['transfers', 'a summer day past the window', (j) => { const m = j.transfers!.find((x) => x[1] === 'summer')!; m[2] = 22 }],
  ['transfers', 'a news item of an earlier season', (j) => { j.news![0].season = j.season - 1 }],
  ['shape', 'a move of six values', (j) => { (j.transfers![0] as unknown[]).length = 6 }],   // the first move may be a loan's, of 8
  ['shape', 'a move of an unknown window', (j) => { (j.transfers![0] as unknown[])[1] = 'spring' }],
]
const codesOf = (j: unknown): WorldErrorCode[] => { const d = decodeWorld(j); return 'errors' in d ? [...new Set(d.errors.map((e) => e.code))].sort() : [] }

/** SAV-018: the validator refuses each broken value of the transfers with its code and loads the unbroken world. */
export function sav018(): void {
  const world: World = walk().session.world
  const j = jsonOf(world)
  assert.ok((j.transfers?.length ?? 0) > 0 && j.transfers!.some((m) => m[0] === 2), 'the world holds moves of seasons 1 and 2')
  assert.deepEqual(codesOf(j), [], 'the unbroken world loads')
  for (const [code, what, broken] of SAV018) {
    const b = structuredClone(j)
    broken(b)
    assert.deepEqual(codesOf(b), [code], what)
  }
}
