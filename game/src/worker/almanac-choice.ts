// a downloaded almanac turned into what a career plays on, by the contract's checks (openAlmanacGame: the reader, the content
// pack's validation, the Almanac's block check, the runtime pack and its header check). A refusal carries its reason and the first
// problem's message. An almanac too small for the four-league world is taken; page 145 suggests the largest size it fills and the
// game generates what a size lacks (WM-250…WM-252).
import { openAlmanacGame, type AlmanacClubs, type AlmanacLegend } from '@football-reborn/contract'
import { buildPackIndex, type AlmanacRecord, type PackIndex } from '@football-reborn/engine'

import { descriptionOf } from './almanac-source.ts'
import type { AlmanacRefusal } from './protocol.ts'

/** The almanac a New Career draws from once chosen: the engine's index, each legend's pack clubs, each player's Almanac entry. */
export interface ChosenAlmanac {
  index: PackIndex
  clubs: AlmanacClubs
  legends: ReadonlyMap<number, AlmanacLegend>
  record: AlmanacRecord
}

export type ReadChosen = { ok: true; almanac: ChosenAlmanac } | { ok: false; reason: AlmanacRefusal; message: string }

/**
 * `built` (a parsed build/almanac.json) read at `repo` and `commit`, or the refusal; null repo and commit for the local almanac.
 * The record carries the release's version and the build manifest's description, else `where`'s (GitHub's description of the repository).
 */
export function readChosen(built: unknown, where: { repo: string | null; commit: string | null; version?: string | null; description?: string }): ReadChosen {
  const result = openAlmanacGame(built)
  if (!result.ok) return { ok: false, reason: result.reason, message: result.message }
  const { game } = result
  const index = buildPackIndex(game.runtime, game.fingerprint)
  return {
    ok: true,
    almanac: {
      index, clubs: game.clubs, legends: game.legends,
      record: {
        name: game.name, repo: where.repo, commit: where.commit, fingerprint: game.fingerprint, version: where.version ?? null,
        description: descriptionOf((built as { manifest?: unknown }).manifest) || (where.description ?? ''),
      },
    },
  }
}
