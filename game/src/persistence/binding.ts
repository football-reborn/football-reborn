// A save's binding to the pack it is opened with (runtime-design §13.7, DEC-12). The save keeps every clone's numbers, name and
// rows by value, so a career opens with a pack that lacks some of its DNA or clubs; checkBinding counts what is missing for the
// notice the game shows once, and names the save's almanac when the pack is another almanac's. Replaying the journal needs the pack
// it was played on, because intakes read the pack's DNA bank, so replaySave refuses any other.
import type { AlmanacClubs } from '@football-reborn/contract'
import { replay, type AlmanacRecord, type CareerOptions, type ClubId, type PackIndex, type Session } from '@football-reborn/engine'

import { samePack, type OpenedSave, type SaveError } from './envelope.ts'

/**
 * What a save names that the pack lacks: DNA of living clones and of retired records, clubs, and cooldown entries; `almanac`, the
 * save's record of the almanac it was played on when the pack is another's, for the notice that names it and its commit.
 */
export interface PackDrift {
  fingerprintChanged: boolean; missingDna: number; missingClubs: number; cooldownMissing: number; almanac: AlmanacRecord | null
}

export function checkBinding(save: OpenedSave, pack: PackIndex): PackDrift {
  const { world } = save, has = (id: number) => pack.dnaById.has(id as never), changed = !samePack(save.envelope, pack)
  return {
    fingerprintChanged: changed,
    missingDna: Object.values(world.clones).filter((c) => !has(c.dnaId)).length + Object.values(world.history.retired).filter((c) => !has(c.dnaId)).length,
    missingClubs: Object.keys(world.clubs).filter((k) => !pack.clubById.has(Number(k) as ClubId)).length,
    cooldownMissing: Object.keys(world.bank.cooldownUntil).filter((k) => !has(Number(k))).length,
    almanac: changed ? world.almanac ?? null : null,
  }
}

/** The save's journal replayed from its career's start on `pack` (clubs.json for the four-league world); `fingerprint` on another pack. */
export function replaySave(save: OpenedSave, pack: PackIndex, clubs?: AlmanacClubs): Session | SaveError {
  if (!samePack(save.envelope, pack)) return { error: 'fingerprint', detail: `saved on ${save.envelope.pack.fingerprint}, opened on ${pack.fingerprint}` }
  const { seed, userClubId, coach, firstName, league, redraws } = save.envelope.career
  const user = { coach, ...(firstName !== undefined ? { firstName } : {}) }
  let opts: CareerOptions
  if (league === undefined) opts = { seed, userClubId: userClubId as ClubId, ...user }
  else if (clubs) opts = { seed, league, userClubId: userClubId as ClubId, clubs, ...(redraws ? { redraws } : {}), ...user }
  else return { error: 'format', detail: 'a four-league career replays with clubs.json' }
  return replay(pack, opts, save.envelope.journal)
}
