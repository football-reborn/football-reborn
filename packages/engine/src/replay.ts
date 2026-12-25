// Re-runs a journal from createCareer (runtime-design §8.4, §9.15): the reproduction tool for bug
// reports. A rejected entry means the journal does not belong to this pack and these career options.
import { applyCommand } from './api.ts'
import { createCareer } from './career.ts'
import type { PackIndex } from './pack-index.ts'
import type { CareerOptions, Command, Session } from './types.ts'

/** `opts` are the career's createCareer options: the fixture's seed and club, or the four-league world's with its league and clubs.json. */
export function replay(pack: PackIndex, opts: CareerOptions, journal: readonly Command[]): Session {
  const session = createCareer(pack, opts)
  if ('error' in session) throw new Error(`replay: ${session.error}`)
  journal.forEach((cmd, i) => {
    const r = applyCommand(session, cmd)
    if (!r.ok) throw new Error(`replay: journal entry ${i} (${cmd.type}) rejected: ${r.rejection.code}`)
  })
  return session
}
