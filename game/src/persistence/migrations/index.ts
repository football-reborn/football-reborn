// The save format's migration chain (runtime-design §13.5). Each step takes an envelope of `from` to `from + 1` as plain JSON; the
// chain runs in ascending order. A change to WorldJson or to the envelope bumps CURRENT_SAVE_VERSION with its step here, a SAV row
// and a committed save of the version before (game/test/fixtures/). A step that changes nothing still moves the version, so an older
// build refuses the save as newer instead of naming a field unknown or dropping it.
//
// 1 → 2 (WM-113, SAV-017; save-v1-season3): the news of the seasons before the world's leave the feed, as at the rollover, their
//   moves kept in `transfers` and the newspaper's references moved back.
// 2 → 3 (WM-148, SAV-021; save-v2-season2): a season row may hold the season's average rating. Nothing changes: an old average was
//   never kept, and the card shows a dash for it.
// 3 → 4 (SAV-022; save-v3-season2): the envelope may hold `reports`, the user's club's match records of the season, gzipped as base64
//   (runtime-design §13.1). Nothing changes: the matches already played cannot be rebuilt.
// 4 → 5 (WM-262, WM-264, SAV-023; save-v4-*): the career may stop on the user's cup day (the phase `cup-day`, `seasonState.cupDay`),
//   and the finals are at the season's end. Nothing changes: a final already stored is read from its round.
// 5 → 6 (SAV-024; save-v5-season2): a clone may hold `loan` and `loanListed`, the news the kinds `loan` and `loan-return` with
//   `share`, a kept move an 8th value. Nothing changes.
// 6 → 7 (WM-280…WM-286, BRD-021; save-v5-matchday12, save-v4-season1): the world may hold the clubs' boards, the sackings and the
//   coaches' reputations. Nothing changes: openSession gives every club a board as the summer window would, with no league match
//   counted under its manager, and every coach his start reputation.
// 7 → 8 (WM-300, SAV-025; save-v5-matchday3): a side's tactics hold the mentality; every club's tactics and every set-tactics of the
//   journal take the neutral level 3, the level a coach with no stated mentality plays.
// 8 → 9 (WM-310, SAV-026; save-v5-season2): a clone may hold askingK and listedWindows, a negotiation's need the kind bargain.
//   Nothing changes.
// 9 → 10 (WM-95, WM-310 (1), SAV-027): a listed clone with no asking price takes his market value clamped to WM-99's fee range, and a
//   journal's set-listed with askingK null drops the key, so it replays as listed with no price sent.
// 10 → 11 (WM-104, WM-309, SAV-028; save-v5-season2): a club may hold popularityRest and popularityDue, a ledger its commercialK, each
//   read as 0 when absent. Nothing changes; a division's season with no popularityStart skips WM-104's re-centre once.
// 11 → 12 (WM-95, SAV-029; save-v5-season2): a clone and a negotiation's hidden side may hold notForSale. Nothing changes.
import { closeSeasonNews, defaultAskingK, type SeasonNews } from '@football-reborn/engine'

/** The save format this build writes. */
export const CURRENT_SAVE_VERSION = 12

export interface Migration { from: number; to: number; migrate(envelope: unknown): unknown }
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
export const MIGRATIONS: readonly Migration[] = [
  {
    from: 1, to: 2,
    migrate(envelope) {
      // a world of the wrong shape is left as it is, for decodeWorld to refuse with its errors
      const world = isObj(envelope) ? envelope.world : undefined
      if (isObj(world) && Number.isInteger(world.season) && (world.news === undefined || Array.isArray(world.news))) {
        try { closeSeasonNews(world as unknown as SeasonNews) } catch { /* a malformed item: decodeWorld refuses the world */ }
      }
      return envelope
    },
  },
  { from: 2, to: 3, migrate: (envelope) => envelope },
  { from: 3, to: 4, migrate: (envelope) => envelope },
  { from: 4, to: 5, migrate: (envelope) => envelope },
  { from: 5, to: 6, migrate: (envelope) => envelope },
  { from: 6, to: 7, migrate: (envelope) => envelope },
  {
    from: 7, to: 8,
    migrate(envelope) {
      // a world or journal of the wrong shape is left as it is, for the decoder to refuse
      if (!isObj(envelope)) return envelope
      const world = envelope.world
      if (isObj(world) && isObj(world.clubs)) {
        for (const club of Object.values(world.clubs)) {
          if (isObj(club) && isObj(club.tactics) && !('mentality' in club.tactics)) club.tactics.mentality = 3
        }
      }
      if (Array.isArray(envelope.journal)) {
        for (const cmd of envelope.journal) {
          if (isObj(cmd) && cmd.type === 'set-tactics' && isObj(cmd.tactics) && !('mentality' in cmd.tactics)) cmd.tactics.mentality = 3
        }
      }
      return envelope
    },
  },
  { from: 8, to: 9, migrate: (envelope) => envelope },
  {
    from: 9, to: 10,
    migrate(envelope) {
      // a world or journal of the wrong shape is left as it is, for the decoder to refuse
      if (!isObj(envelope)) return envelope
      const world = envelope.world
      if (isObj(world) && isObj(world.clones)) {
        for (const clone of Object.values(world.clones)) {
          if (isObj(clone) && clone.listed === true && clone.askingK === undefined && typeof clone.marketValueK === 'number') {
            clone.askingK = defaultAskingK(clone.marketValueK)
          }
        }
      }
      if (Array.isArray(envelope.journal)) {
        for (const cmd of envelope.journal) {
          if (isObj(cmd) && cmd.type === 'set-listed' && cmd.askingK === null) delete cmd.askingK
        }
      }
      return envelope
    },
  },
  { from: 10, to: 11, migrate: (envelope) => envelope },
  { from: 11, to: 12, migrate: (envelope) => envelope },
]

/**
 * `envelope` brought to `current` by the steps of `chain` from its saveVersion on, each once in ascending order; `future-version`
 * for a save newer than this build, `gap` when a step is missing.
 */
export function migrateToCurrent(
  envelope: { saveVersion: number }, chain: readonly Migration[] = MIGRATIONS, current = CURRENT_SAVE_VERSION,
): { envelope: unknown } | { error: 'future-version' | 'gap' } {
  if (envelope.saveVersion > current) return { error: 'future-version' }
  let out: unknown = envelope
  for (let v = envelope.saveVersion; v < current; v++) {
    const step = chain.find((m) => m.from === v && m.to === v + 1)
    if (!step) return { error: 'gap' }
    out = step.migrate(out)
    ;(out as { saveVersion: number }).saveVersion = v + 1
  }
  return { envelope: out }
}
