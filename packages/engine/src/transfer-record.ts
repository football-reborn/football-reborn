// WM-113: the career's transfers. At the rollover the ended season's items leave `World.news`; its moves, the items where
// a clone changes club, join `World.transfers` as seven values each (WM-276: eight for a loan's or a return's move), and
// the newspaper's references into the feed move back with the items dropped. The save's migration from saveVersion 1 runs the same
// trim on a world saved by an older version. WM-128's club changes publish no item, so each is recorded in the transfers when it happens
// at the rollover (`recordMove`).
import type { CloneId, ClubId } from './ids.ts'
import type { NewsItem, PressState, TransferMove, TransferNews } from './types.ts'

/** The kinds of item where a clone changes club, which the transfers keep (WM-113); WM-276: loans and returns too. */
export const MOVE_KINDS: ReadonlySet<TransferNews['kind']> = new Set(['purchase', 'free-agent', 'upkeep', 'release', 'expiry', 'loan', 'loan-return'])

/** A move as the transfers keep it: season, window, day, clone, the club left, the club joined, the fee (a purchase's, else 0); WM-276: a loan's or a return's move adds `loan` or `return`. */
export const moveOf = (n: TransferNews): TransferMove =>
  n.kind === 'loan' ? [n.season, n.window, n.day, n.cloneId, n.fromClubId, n.toClubId, 0, 'loan']
  : n.kind === 'loan-return' ? [n.season, n.window, n.day, n.cloneId, n.fromClubId, n.toClubId, 0, 'return']
  : [n.season, n.window, n.day, n.cloneId, n.fromClubId, n.toClubId, n.kind === 'purchase' ? n.feeK : 0]

/**
 * A move of the rollover that publishes no news (WM-128: a clone freed because his club leaves the world, an entry-draft pick),
 * recorded in the transfers at once, in the season it opens; its season's rollover items come before it (`inSeasonOrder`).
 */
export function recordMove(world: SeasonNews, cloneId: CloneId, from: ClubId | null, to: ClubId | null): void {
  (world.transfers ??= []).push([world.season, 'rollover', 0, cloneId, from, to, 0])
}

/**
 * One season's moves in the order they happened: the items of its rollover (the feed's first ones, window `rollover`), the moves
 * recorded at its rollover, then the rest of its items.
 */
function inSeasonOrder(items: readonly TransferMove[], recorded: readonly TransferMove[]): TransferMove[] {
  let k = 0
  while (k < items.length && items[k][1] === 'rollover') k++
  return [...items.slice(0, k), ...recorded, ...items.slice(k)]
}

/** What the trim reads and writes: a World, or a world of a save being migrated. */
export interface SeasonNews { season: number; news?: TransferNews[]; transfers?: TransferMove[]; press?: PressState }

/**
 * At the rollover, once `world.season` is the new season and before its first item: the items of earlier seasons, the feed's
 * first ones, leave the feed and their moves join the transfers, oldest first, the moves recorded at their rollovers in place; the newspaper's issues of earlier seasons are
 * emptied, and its cursor and the transfer items still held move back by the items dropped (an item that pointed at a dropped
 * one goes, with a section it leaves empty). Returns the count of items dropped.
 */
export function closeSeasonNews(world: SeasonNews): number {
  const news = world.news ?? []
  let dropped = 0
  while (dropped < news.length && news[dropped].season < world.season) dropped++
  if (dropped) {
    // the moves recorded at the rollovers of the seasons closed now, at the transfers' end, go into their seasons' order
    const kept = world.transfers ?? [], first = news[0].season
    let open = kept.length
    while (open > 0 && kept[open - 1][0] >= first) open--
    const recorded = kept.slice(open), items = news.slice(0, dropped).filter((n) => MOVE_KINDS.has(n.kind)).map(moveOf)
    const moves: TransferMove[] = []
    for (let season = first; season < world.season; season++) {
      moves.push(...inSeasonOrder(items.filter((m) => m[0] === season), recorded.filter((m) => m[0] === season)))
    }
    if (moves.length) world.transfers = [...kept.slice(0, open), ...moves]
  }
  if (dropped === news.length) delete world.news
  else if (dropped) world.news = news.slice(dropped)
  const press = world.press
  if (press) {
    const back = (i: NewsItem): NewsItem[] => (i.kind !== 'transfer' ? [i] : i.index < dropped ? [] : [{ ...i, index: i.index - dropped }])
    press.issues = press.issues.filter((x) => x.key.season >= world.season).map((x) => ({
      ...x, lead: x.lead ? back(x.lead)[0] ?? null : null,
      sections: x.sections.map((s) => ({ ...s, items: s.items.flatMap(back) })).filter((s) => s.items.length),
    }))
    press.pending = press.pending.flatMap(back)
    press.newsCursor = Math.max(0, press.newsCursor - dropped)
  }
  return dropped
}

/** One of a clone's moves on his card: from the transfers or the season's feed; WM-276: `loan` on a loan's or a return's move. */
export interface CloneMove { season: number; window: TransferNews['window']; day: number; fromClubId: ClubId | null; toClubId: ClubId | null; feeK: number; loan: 'loan' | 'return' | null }

/**
 * Every move of clone `cloneId` in the career, oldest first: the ended seasons' from the transfers, then the season's, from the
 * feed with the moves recorded at its rollover in their place.
 */
export function movesOf(world: SeasonNews, cloneId: number): CloneMove[] {
  const kept = (world.transfers ?? []).filter((m) => m[3] === cloneId)
  const items = (world.news ?? []).filter((n) => n.cloneId === cloneId && MOVE_KINDS.has(n.kind)).map(moveOf)
  return [...kept.filter((m) => m[0] < world.season), ...inSeasonOrder(items, kept.filter((m) => m[0] === world.season))]
    .map(([season, win, day, , fromClubId, toClubId, feeK, loan]) => ({ season, window: win, day, fromClubId, toClubId, feeK, loan: loan ?? null }))
}
