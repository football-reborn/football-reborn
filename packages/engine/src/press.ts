// DEC-19, runtime-design §9.17, §12.9: the newspaper's issues. After every accepted command `collect` keeps the facts the
// next issue needs, and `issueDue` names the issue the command's phase change publishes: the draft issue at createCareer, the
// issue of matchday n after it is played, and a window issue on entering summer day 1, 3, …, 21 or winter day 3, 5, 7, 9, 10.
// An issue holds ranked references and facts, never text. Publication reads the world, the events and the pack, writes only
// `world.press`, and draws only from stream(seed, 'press', season, tag): no rule of the simulation reads the paper (P1).
import { ageOf } from './ageing.ts'
import { WM34, WM35, WM91 } from './constants.ts'
import type { EngineEvent } from './events.ts'
import { cupDateMatches, cupDatesOf, tieWinner } from './cups.ts'
import { divisionOf, divisionTier, fixtureList, leagueDivisions, leagueOf, matchdayOf, userDivision, userLeague } from './fixtures.ts'
import type { CloneId, ClubId, DnaId } from './ids.ts'
import { pendingOf } from './pending.ts'
import { stream } from './rng.ts'
import { standings } from './standings.ts'
import type { CupTie, DivisionId, IssueKey, IssueRecord, LeagueId, MoveKind, NewsItem, Phase, PressState, RecordKind, SectionId, Session, TransferNews, World } from './types.ts'
import { ROLES } from './world.ts'

/** The paper's presentation values (§12.9); no rule of the simulation reads them. */
export const PRESS = {
  caps: { market: 5, injuries: 3, growth: 3, retirements: 5, records: 3, cups: 4, otherDivision: 5, offers: 3 },
  growthAge: 21,                                   // the other clones the growth section lists are this age or younger
  summerDays: [1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21] as readonly number[],
  winterDays: [3, 5, 7, 9, 10] as readonly number[],
  bigWin: 4, unbeatenFrom: 10, unbeatenStep: 5, careerGoalsStep: 50,
  legendRepeatGap: 10,
} as const

export const RECORD_ORDER: readonly RecordKind[] = ['season-goals', 'career-goals', 'biggest-win', 'unbeaten-run', 'record-fee', 'points']
/** The sections of an issue in their fixed order: the user's own (§12.9), then the World sections of §19.7, the legend last. */
export const SECTION_ORDER: readonly SectionId[] = [
  'match', 'round', 'table', 'scorers', 'season', 'market', 'injuries', 'growth', 'retirements', 'records', 'boards',
  'cups', 'other-division', 'other-leagues', 'moves', 'offers', 'legend',
]
/** The moves of a league in the order the moves section lists them (§19.7). */
export const MOVE_ORDER: readonly MoveKind[] = ['promoted', 'relegated', 'left', 'entered']
const MOVE_EVENTS: Partial<Record<string, MoveKind>> = { promoted: 'promoted', relegated: 'relegated', 'club-left': 'left', 'club-entered': 'entered' }

export const emptyPress = (world: World): PressState => ({ issues: [], pending: [], newsCursor: world.news?.length ?? 0 })

/** The issue's tag for the variant hash (§12.9): d0, s<day>, w<day>, m<matchday> or r. */
export function issueTag(key: IssueKey): string {
  if (key.kind === 'draft') return 'd0'
  if (key.kind === 'review') return 'r'
  if (key.kind === 'matchday') return `m${key.matchday}`
  return `${key.window === 'summer' ? 's' : 'w'}${key.day}`
}

/**
 * WM-98: the user's clones whose contracts end this season, as one notice: no renewal agreed, no pending transfer, youth
 * agreements included; a clone on loan counts for his owner, who holds his contract and may renew him; an empty list is no item.
 */
export function contractsEndingList(world: World): NewsItem[] {
  const user = world.userClubId
  if (user === null) return []
  const ids = Object.values(world.clones)
    .filter((c) => (c.loan ? c.loan.ownerId : c.clubId) === user && c.contract && c.contract.renewalWageK === undefined
      && c.contract.untilSeason === world.season && pendingOf(world, c.id) === undefined)
    .sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role) || a.id - b.id).map((c) => c.id)
  return ids.length ? [{ kind: 'contracts-ending', untilSeason: world.season, cloneIds: ids }] : []
}

/**
 * WM-98: the renewal notice. The issue of summer day 1 lists the user's clones whose contracts end this season; the issue that
 * opens the winter window (matchday 19's) lists them again. A renewal already agreed or a pending transfer is left out; youth
 * agreements are included; an empty list is no item. The Home reads the same list live, computed from the world, so a later
 * renewal, release, sale or agreed move leaves it at once.
 */
export function contractsEnding(world: World, key: IssueKey): NewsItem[] {
  const summer = key.kind === 'window' && key.window === 'summer' && key.day === 1
  const winter = key.kind === 'matchday' && key.matchday === WM91.winterAfterMatchday
  return summer || winter ? contractsEndingList(world) : []
}

/** After every accepted command: the facts the next issue needs, into press.pending (§9.17 1). */
export function collect(session: Session, events: readonly EngineEvent[]): void {
  const { world } = session, press = world.press
  if (!press) return
  for (const e of events) {
    if (e.type === 'injury') press.pending.push({ kind: 'injury', cloneId: e.cloneId, clubId: e.clubId, matchdays: e.matchdays, cause: e.cause })
    else if (e.type === 'youth-drafted') press.pending.push({ kind: 'youth-pick', cloneId: e.cloneId, clubId: e.clubId, round: e.round, pick: e.pick })
    else if (e.type === 'promoted' || e.type === 'relegated' || e.type === 'club-left' || e.type === 'club-entered') {
      press.pending.push({ kind: 'move', move: MOVE_EVENTS[e.type]!, clubId: e.clubId, league: e.league })
    } else if (e.type === 'sponsor-signed') {
      // WM-239: the user's club's sponsor contract, signed again or new at the rollover; another club's is no news
      if (world.userClubId !== null && e.clubId === world.userClubId) {
        press.pending.push({ kind: 'sponsor', clubId: e.clubId, brand: e.brand, feeK: e.feeK, until: e.until, renewal: e.renewal })
      }
    } else if (e.type === 'sale-order') {
      // WM-241: the Accord's sale order for the user's club; another club's sale is in the market as a purchase
      if (world.userClubId !== null && e.clubId === world.userClubId) {
        press.pending.push({ kind: 'sale-order', clubId: e.clubId, stage: e.stage, matchdays: e.matchdays, cloneId: e.cloneId, buyerId: e.buyerId, feeK: e.feeK })
      }
    } else if (e.type === 'user-sacked') {
      // WM-286: the user's sacking carries its club, matchday and reasons when it has them
      press.pending.push({
        kind: 'user-sacked', clubId: e.clubId ?? world.history.seasons.at(-1)?.userClubId ?? null,
        ...(e.matchday !== undefined ? { matchday: e.matchday } : {}),
        ...(e.reasons !== undefined ? { reasons: e.reasons } : {}),
      })
    } else if (e.type === 'manager-sacked') {
      // WM-286: an in-season sacking of a coach clone in the user's league; the review issue lists the review sackings
      if (e.coachId !== null && e.matchday !== null && leagueOf(world, e.clubId) === userLeague(world)) {
        press.pending.push({ kind: 'manager-sacked', clubId: e.clubId, coachId: e.coachId, matchday: e.matchday, reasons: e.reasons })
      }
    } else if (e.type === 'board-worried') {
      // WM-286: the user's board first falls under T + 20 this season
      press.pending.push({ kind: 'board-worried', clubId: e.clubId })
    } else if (e.type === 'user-manager-retired') {
      // WM-233: the user's manager retired at the rollover; the record it kept of him (WM-238) and the club of the season he ended
      const record = world.history.retiredCoaches.findLastIndex((r) => r.user && r.dnaId === e.dnaId)
      if (record >= 0) press.pending.push({ kind: 'manager-retired', record, clubId: world.history.seasons.at(-1)?.userClubId ?? null })
    }
    else if (e.type === 'stars-changed') {
      const c = world.clones[e.cloneId]
      const prev = press.pending.find((p): p is Extract<NewsItem, { kind: 'stars' }> => p.kind === 'stars' && p.cloneId === e.cloneId)
      const change = { category: e.category, from: e.from, to: e.to }
      if (prev) {
        const same = prev.changes.find((ch) => ch.category === e.category)
        if (same) same.to = e.to
        else prev.changes.push(change)
      } else press.pending.push({ kind: 'stars', cloneId: e.cloneId, clubId: e.clubId, age: c ? ageOf(c, world.season) : 0, changes: [change] })
    }
  }
}

/** The issue the command's phase change publishes, from the phase before it; null when none is due (§12.9). */
export function issueDue(world: World, before: Phase): IssueKey | null {
  const p = world.phase, season = world.season
  const md = matchdayOf(before)
  if (md !== null && matchdayOf(p) !== md) return { kind: 'matchday', season, matchday: md }
  if (p.kind === 'summer-window' || p.kind === 'winter-window') {
    if (before.kind === p.kind && before.day === p.day) return null
    const days = p.kind === 'summer-window' ? PRESS.summerDays : PRESS.winterDays
    if (days.includes(p.day)) return { kind: 'window', season, window: p.kind === 'summer-window' ? 'summer' : 'winter', day: p.day }
  }
  return null
}

/** Runs after every accepted command: collects, and publishes the issue due. The rollover emptied the ended season's issues. */
export function afterCommand(session: Session, before: Phase, events: EngineEvent[]): void {
  const press = session.world.press
  if (!press) return
  collect(session, events)
  const key = issueDue(session.world, before)
  if (key) {
    const issue = publishIssue(session, key)
    events.push({ type: 'issue-published', season: key.season, number: issue.number })
  }
}

type Item<K extends NewsItem['kind']> = Extract<NewsItem, { kind: K }>
const isDeal = (n: TransferNews): boolean => n.kind === 'purchase' || n.kind === 'free-agent'
const touches = (n: TransferNews, club: ClubId | null): boolean => club !== null && (n.fromClubId === club || n.toClubId === club)
const dealOrder = (a: TransferNews, b: TransferNews): number => b.feeK - a.feeK || b.wageK - a.wageK || a.cloneId - b.cloneId

/** Cuts a ranked list at the user's items plus `cap` others, with one `more` item for the rest. */
function capped(section: SectionId, items: NewsItem[], own: (i: NewsItem) => boolean, cap: number): NewsItem[] {
  const mine = items.filter(own), others = items.filter((i) => !own(i))
  const out = [...mine, ...others.slice(0, cap)]
  if (others.length > cap) out.push({ kind: 'more', section, count: others.length - cap })
  return out
}

/** The clone a fact names, for the legend's candidates. */
function namedClone(world: World, item: NewsItem): CloneId[] {
  switch (item.kind) {
    case 'injury': case 'stars': case 'youth-pick': case 'retired': case 'legend': return [item.cloneId]
    case 'record': return item.cloneId === null ? [] : [item.cloneId]
    case 'transfer': { const n = world.news?.[item.index]; return n ? [n.cloneId] : [] }
    case 'user-match': {
      const r = world.seasonState.divisions[item.division].results[item.fixture]
      return r ? r.scorers.flatMap((g) => (g.cloneId === null ? [] : [g.cloneId])) : []
    }
    default: return []
  }
}

const dnaOf = (world: World, cloneId: CloneId): DnaId | null => world.clones[cloneId]?.dnaId ?? world.history.retired[cloneId]?.dnaId ?? null

/** One fact about the original legend of a clone named in the issue, the user's first; null with no candidate (§12.9). */
function legendItem(session: Session, key: IssueKey, items: NewsItem[], issues: readonly IssueRecord[]): Item<'legend'> | null {
  const { world, pack } = session, user = world.userClubId
  const used = new Set(issues.slice(-PRESS.legendRepeatGap).flatMap((i) => i.sections.flatMap((s) => s.items))
    .flatMap((i) => (i.kind === 'legend' ? [i.dnaId] : [])))
  let named = [...new Set(items.flatMap((i) => namedClone(world, i)))]
  if (!named.length && user !== null) named = Object.values(world.clones).filter((c) => c.clubId === user).map((c) => c.id)
  const facts = (dna: DnaId): { fact: Item<'legend'>['fact']; index: number }[] => {
    const player = pack.dnaById.get(dna), person = pack.personById.get(dna)
    if (!player || !person) return []
    return [
      ...(player.palmares ?? []).map((_, index) => ({ fact: 'palmares' as const, index })),
      ...(person.nationality && person.birthYear ? [{ fact: 'origin' as const, index: 0 }] : []),
    ]
  }
  const ok = named.filter((id) => { const d = dnaOf(world, id); return d !== null && !used.has(d) && facts(d).length > 0 }).sort((a, b) => a - b)
  if (!ok.length) return null
  const mine = ok.filter((id) => user !== null && world.clones[id]?.clubId === user)
  const group = mine.length ? mine : ok
  const rng = stream(world.seed, 'press', key.season, issueTag(key))
  const cloneId = group[rng.int(0, group.length - 1)]
  const dnaId = dnaOf(world, cloneId)!
  const all = facts(dnaId), kinds = [...new Set(all.map((f) => f.fact))]
  const kind = kinds[rng.int(0, kinds.length - 1)], of = all.filter((f) => f.fact === kind)
  const f = of[rng.int(0, of.length - 1)]
  return { kind: 'legend', cloneId, dnaId, fact: f.fact, index: f.index }
}

/** Every result of a division's matchday up to `upTo`, in fixture order. */
function playedUpTo(world: World, division: DivisionId, upTo: number) {
  const results = world.seasonState.divisions[division].results
  return fixtureList(world, division).filter((f) => f.matchday <= upTo && results[f.index]).map((f) => ({ f, r: results[f.index]! }))
}

/** The records first broken on matchday n (§12.9). */
function matchdayRecords(world: World, division: DivisionId, n: number, issues: readonly IssueRecord[]): Item<'record'>[] {
  const out: Item<'record'>[] = []
  const earlier = issues.flatMap((i) => i.sections.flatMap((s) => s.items)).filter((i): i is Item<'record'> => i.kind === 'record')
  // season-goals: past the most goals of any top scorer in History, once per clone per season
  let best: { value: number; season: number } | null = null
  for (const s of world.history.seasons) for (const t of s.topScorers) if (!best || t.goals > best.value) best = { value: t.goals, season: s.season }
  if (best) {
    for (const c of Object.values(world.clones).sort((a, b) => a.id - b.id)) {
      if (c.seasonStats.goals > best.value && !earlier.some((e) => e.record === 'season-goals' && e.cloneId === c.id)) {
        out.push({ kind: 'record', record: 'season-goals', cloneId: c.id, clubId: c.clubId, value: c.seasonStats.goals, previous: best })
      }
    }
  }
  // career-goals: a clone's career goals reach a multiple of 50 on this matchday, in any division
  const today = new Map<CloneId, number>()
  world.seasonState.divisions.forEach((_, d) => {
    for (const { f, r } of playedUpTo(world, d, n)) {
      if (f.matchday !== n) continue
      for (const g of r.scorers) if (g.cloneId !== null) today.set(g.cloneId, (today.get(g.cloneId) ?? 0) + 1)
    }
  })
  for (const [id, g] of [...today].sort((a, b) => a[0] - b[0])) {
    const c = world.clones[id]
    if (!c) continue
    const now = c.careerStats.goals, step = PRESS.careerGoalsStep
    if (Math.floor(now / step) > Math.floor((now - g) / step)) {
      out.push({ kind: 'record', record: 'career-goals', cloneId: id, clubId: c.clubId, value: Math.floor(now / step) * step, previous: null })
    }
  }
  // biggest-win and unbeaten-run: the user's division
  const played = playedUpTo(world, division, n)
  const margin = (r: { homeGoals: number; awayGoals: number }): number => Math.abs(r.homeGoals - r.awayGoals)
  const before = Math.max(0, ...played.filter(({ f }) => f.matchday < n).map(({ r }) => margin(r)))
  const todayWins = played.filter(({ f, r }) => f.matchday === n && margin(r) >= PRESS.bigWin && margin(r) > before)
    .sort((a, b) => margin(b.r) - margin(a.r) || a.f.index - b.f.index)
  if (todayWins.length) {
    const { f, r } = todayWins[0]
    out.push({ kind: 'record', record: 'biggest-win', cloneId: null, clubId: r.homeGoals > r.awayGoals ? f.homeId : f.awayId, value: margin(r),
      previous: before > 0 ? { value: before, season: world.season } : null })
  }
  for (const clubId of [...world.divisions[division].clubIds].sort((a, b) => a - b)) {
    let run = 0, playedToday = false
    for (const { f, r } of played) {
      if (f.homeId !== clubId && f.awayId !== clubId) continue
      const own = f.homeId === clubId ? r.homeGoals : r.awayGoals, other = f.homeId === clubId ? r.awayGoals : r.homeGoals
      run = own < other ? 0 : run + 1
      if (f.matchday === n) playedToday = true
    }
    if (playedToday && run >= PRESS.unbeatenFrom && (run - PRESS.unbeatenFrom) % PRESS.unbeatenStep === 0) {
      out.push({ kind: 'record', record: 'unbeaten-run', cloneId: null, clubId, value: run, previous: null })
    }
  }
  return out
}

/** record-fee: each completed purchase whose fee exceeds every earlier fee of the career, the ended seasons' read from the transfers. */
function feeRecords(world: World, from: number): Item<'record'>[] {
  const news = world.news ?? [], out: Item<'record'>[] = []
  let top: { value: number; season: number } | null = null
  for (const [season, , , , fromClubId, toClubId, feeK] of world.transfers ?? []) {
    if (fromClubId !== null && toClubId !== null && (!top || feeK > top.value)) top = { value: feeK, season }   // a purchase
  }
  news.forEach((n, i) => {
    if (n.kind !== 'purchase') return
    if (i >= from && n.feeK > (top?.value ?? 0)) out.push({ kind: 'record', record: 'record-fee', cloneId: n.cloneId, clubId: n.toClubId, value: n.feeK, previous: top })
    if (!top || n.feeK > top.value) top = { value: n.feeK, season: n.season }
  })
  return out
}

const recordOrder = (a: Item<'record'>, b: Item<'record'>): number => RECORD_ORDER.indexOf(a.record) - RECORD_ORDER.indexOf(b.record)

// ---- The World sections of §19.7 ----

const isSecunda = (world: World, division: DivisionId): boolean => divisionTier(world, division) === 1

/**
 * The cups section of matchday n's cup date (§19.7): the user's matches, then the Liga Secunda clubs' knockout wins over Liga Prima
 * clubs, then the other matches of the user's cups on the date, each in competition order then the date's order; the user's items and
 * `caps.cups` more, the rest in one `more` item.
 */
export function cupItems(world: World, n: number): NewsItem[] {
  const cups = world.seasonState.cups ?? [], user = world.userClubId
  const mine: NewsItem[] = [], upsets: NewsItem[] = [], rest: NewsItem[] = []
  cups.forEach((st) => {
    // the user's cups: the league cup of the user's league, which all its clubs enter, and a continental cup whose groups hold the user's club
    const inCup = user !== null && (st.cup.kind === 'league' ? st.cup.league === userLeague(world) : !!st.groups?.some((g) => g.clubIds.includes(user)))
    for (const date of cupDatesOf(n)) {
      const matches = cupDateMatches(st, date)
      matches.forEach((m, index) => {
        if (!m.result) return
        const item: NewsItem = { kind: 'cup-match', cup: st.cup, date, index }
        if (user !== null && (m.homeId === user || m.awayId === user)) mine.push(item)
        else if (m.knockout && upset(world, m as CupTie)) upsets.push(item)
        else if (inCup) rest.push(item)
      })
    }
  })
  const others = [...upsets, ...rest]
  return [...mine, ...others.slice(0, PRESS.caps.cups), ...(others.length > PRESS.caps.cups ? [{ kind: 'more', section: 'cups', count: others.length - PRESS.caps.cups } as NewsItem] : [])]
}

/** A knockout tie a Liga Secunda club won against a Liga Prima club. */
function upset(world: World, tie: CupTie): boolean {
  const w = tieWinner(tie), l = w === tie.homeId ? tie.awayId : tie.homeId
  return isSecunda(world, divisionOf(world, w)) && !isSecunda(world, divisionOf(world, l))
}

/** The user's former club: the club of the latest finished season the user managed another club in, when it plays in `division`. */
function formerClub(world: World, division: DivisionId): ClubId | null {
  const former = [...world.history.seasons].reverse().find((s) => s.userClubId !== null && s.userClubId !== world.userClubId)?.userClubId ?? null
  return former !== null && world.divisions[division]?.clubIds.includes(former) ? former : null
}

/** The other-division and other-leagues items of matchday n (§19.7); none in a world of one league of one division. */
function worldItems(world: World, n: number): { other: NewsItem[]; leagues: NewsItem[] } {
  const league = userLeague(world), own = userDivision(world)
  const other = leagueDivisions(world, league).filter((d) => d !== own)
    .map((d): NewsItem => ({ kind: 'other-division', division: d, afterMatchday: n, formerClubId: formerClub(world, d) }))
  const leagues = world.leagues.flatMap((_, l): NewsItem[] => (l === league || leagueDivisions(world, l as LeagueId).length === 0 ? []
    : [{ kind: 'other-league', league: l as LeagueId, matchday: n }]))
  return { other, leagues }
}

/** Builds the issue `key` from the world and press.pending, appends it, empties pending and moves the news cursor (§9.17 2). */
export function publishIssue(session: Session, key: IssueKey): IssueRecord {
  const { world } = session
  const press = world.press ??= emptyPress(world)
  const user = world.userClubId
  const news = world.news ?? []
  // a sale that fell through is told on page 100's market (newspaperView), not in the issue; so are talks taken
  // over; and talks that ended chose-other
  const since = news.map((n, index) => ({ n, index })).slice(press.newsCursor).filter(({ n }) => n.kind !== 'fell-through' && n.kind !== 'taken-over' && n.kind !== 'chose-other')
  const sections: { id: SectionId; items: NewsItem[] }[] = []
  const put = (id: SectionId, items: NewsItem[]): void => { if (items.length) sections.push({ id, items }) }
  let lead: NewsItem | null = null
  const ownClub = (i: NewsItem): boolean => {
    if (i.kind === 'transfer') return touches(news[i.index], user)
    return user !== null && 'clubId' in i && i.clubId === user
  }

  // the market: news since the last issue, the user's club first, then fee, wage and the lower clone id
  const ranked = [...since].sort((a, b) => Number(touches(b.n, user)) - Number(touches(a.n, user)) || dealOrder(a.n, b.n))
  let market: NewsItem[] = ranked.map(({ index }): NewsItem => ({ kind: 'transfer', index }))
  let records: Item<'record'>[] = []
  const pending = press.pending
  const injuries = pending.filter((p): p is Item<'injury'> => p.kind === 'injury')
    .sort((a, b) => Number(b.clubId === user) - Number(a.clubId === user) || b.matchdays - a.matchdays || a.cloneId - b.cloneId)
  const stars = pending.filter((p): p is Item<'stars'> => p.kind === 'stars')
  const rises = (s: Item<'stars'>): number => Math.max(0, ...s.changes.filter((c) => c.to > c.from).map((c) => c.to))
  const ownStars = stars.filter((s) => user !== null && s.clubId === user).sort((a, b) => a.cloneId - b.cloneId)
  const youngStars = stars.filter((s) => !(user !== null && s.clubId === user) && s.age <= PRESS.growthAge && rises(s) > 0)
    .sort((a, b) => rises(b) - rises(a) || a.cloneId - b.cloneId)
  const growth = (extra: NewsItem[] = []): NewsItem[] => capped('growth', [...extra, ...ownStars, ...youngStars], ownClub, PRESS.caps.growth)

  const sacked = pending.find((p): p is Item<'user-sacked'> => p.kind === 'user-sacked') ?? null
  const farewell = pending.find((p): p is Item<'manager-retired'> => p.kind === 'manager-retired') ?? null
  if (key.kind === 'draft') {
    const phase = world.phase
    lead = { kind: 'draft-open', count: phase.kind === 'draft' ? phase.draft.order.length : 0 }
  } else if (key.kind === 'matchday') {
    const n = key.matchday, division = userDivision(world)
    const results = world.seasonState.divisions[division].results
    const fixtures = fixtureList(world, division).filter((f) => f.matchday === n && results[f.index])
    const own = user === null ? undefined : fixtures.find((f) => f.homeId === user || f.awayId === user)
    const match: NewsItem | null = own ? { kind: 'user-match', division, fixture: own.index } : null
    // title: the champion decided on this matchday (the leader's lead exceeds 3 × the matchdays left)
    const decided = (upTo: number): boolean => {
      if (upTo < 1) return false
      const rows = standings(world, upTo, division)
      return rows.length > 1 && rows[0].points - rows[1].points > WM35.win * (WM34.matchdays - upTo)
    }
    if (sacked) lead = sacked   // WM-286: the user's own sacking leads its matchday issue
    else if (decided(n) && !decided(n - 1)) {
      const top = standings(world, n, division)[0]
      lead = { kind: 'title', clubId: top.clubId, points: top.points, matchdaysLeft: WM34.matchdays - n }
    } else lead = match
    if (match && lead !== match) put('match', [match])
    if (fixtures.length > (own ? 1 : 0)) put('round', [{ kind: 'round', division, matchday: n }])
    if (fixtures.length) put('table', [{ kind: 'table', division, afterMatchday: n }])
    records = [...matchdayRecords(world, division, n, press.issues), ...feeRecords(world, press.newsCursor)].sort(recordOrder)
  } else if (key.kind === 'window') {
    const last = key.window === 'summer' ? WM91.summer : WM91.winter
    records = feeRecords(world, press.newsCursor).sort(recordOrder)
    const ownDeal = ranked.find(({ n }) => isDeal(n) && touches(n, user))
    const feeRecord = records.find((r) => r.record === 'record-fee')
    const leagueDeal = ranked.filter(({ n }) => n.kind === 'purchase' && n.feeK > 0).sort((a, b) => dealOrder(a.n, b.n))[0]
    if (sacked) lead = sacked
    else if (farewell) lead = farewell   // the user's manager retired at the rollover
    else if (ownDeal) lead = market.find((i) => i.kind === 'transfer' && i.index === ownDeal.index)!
    else if (feeRecord) lead = feeRecord
    else if (key.day === last) lead = { kind: 'window-close', count: news.filter((n) => n.season === key.season && n.window === key.window && isDeal(n)).length }
    else if (leagueDeal) lead = market.find((i) => i.kind === 'transfer' && i.index === leagueDeal.index)!
    else if (key.day === 1) lead = { kind: 'window-open', count: last }
  }
  if (key.kind !== 'draft') {
    market = market.filter((i) => i !== lead)
    records = records.filter((i) => i !== lead)
    // matchday 19 opens the winter window in its market section (§12.9)
    const opens: NewsItem[] = key.kind === 'matchday' && key.matchday === WM91.winterAfterMatchday ? [{ kind: 'window-open', count: WM91.winter }] : []
    const sponsor = pending.filter((p): p is Item<'sponsor'> => p.kind === 'sponsor')   // WM-239: the user's club's sponsor contract first
    const orders = pending.filter((p): p is Item<'sale-order'> => p.kind === 'sale-order')   // WM-241: the Accord's order first
    put('market', [...orders, ...sponsor, ...opens, ...contractsEnding(world, key), ...capped('market', market, ownClub, PRESS.caps.market)])
    put('injuries', capped('injuries', injuries, ownClub, PRESS.caps.injuries))
    const picks = key.kind === 'window' && key.window === 'summer' && key.day === 1
      ? pending.filter((p): p is Item<'youth-pick'> => p.kind === 'youth-pick' && ((p.round === 0 && p.pick === 0) || p.clubId === user))
        .sort((a, b) => a.round - b.round || a.pick - b.pick)
      : []
    put('growth', growth(picks))
    // the user's manager's farewell heads the retirements when a sacking leads the issue
    const own = farewell && lead !== farewell ? [farewell] : []
    if (key.kind === 'window' && key.window === 'summer' && key.day === 1 && world.history.lastRollover?.season === key.season - 1) {
      const retired = world.history.lastRollover.retired.map((r): Item<'retired'> => ({ kind: 'retired', cloneId: r.cloneId, dnaId: r.dnaId, clubId: r.clubId, age: r.age, returnsSeason: r.returnsSeason }))
        .sort((a, b) => Number(b.clubId === user && user !== null) - Number(a.clubId === user && user !== null) || b.age - a.age || a.cloneId - b.cloneId)
      put('retirements', [...own, ...capped('retirements', retired, ownClub, PRESS.caps.retirements)])
    } else put('retirements', own)
    if (records.length) put('records', [...records.slice(0, PRESS.caps.records),
      ...(records.length > PRESS.caps.records ? [{ kind: 'more', section: 'records', count: records.length - PRESS.caps.records } as NewsItem] : [])])
    // WM-286: the user's board's worry first, then the sackings of his league in the order they were collected
    const worried = pending.filter((p): p is Item<'board-worried'> => p.kind === 'board-worried')
    const sackings = pending.filter((p): p is Item<'manager-sacked'> => p.kind === 'manager-sacked')
    put('boards', [...worried, ...sackings])
  }
  if (key.kind === 'matchday') {
    put('cups', cupItems(world, key.matchday))
    const { other, leagues } = worldItems(world, key.matchday)
    put('other-division', other)
    put('other-leagues', leagues)
  }
  if (key.kind === 'window' && key.window === 'summer' && key.day === 1) {
    const moves = pending.filter((p): p is Item<'move'> => p.kind === 'move')
    put('moves', [...moves].sort((a, b) => a.league - b.league || MOVE_ORDER.indexOf(a.move) - MOVE_ORDER.indexOf(b.move)))
  }
  if (key.kind !== 'draft' && world.noClub) {
    put('offers', world.noClub.offers.slice(0, PRESS.caps.offers).map((o): NewsItem => ({ kind: 'job-offer', offerId: o.offerId, clubId: o.clubId })))
  }
  const named = [...(lead ? [lead] : []), ...sections.flatMap((s) => s.items)]
  const legend = legendItem(session, key, named, press.issues)
  if (legend) put('legend', [legend])

  const issue: IssueRecord = { key, number: key.kind === 'draft' ? 0 : press.issues.filter((i) => i.key.kind !== 'draft').length + 1, lead, sections }
  press.issues.push(issue)
  press.pending = []
  press.newsCursor = news.length
  return issue
}
