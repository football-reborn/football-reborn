// UI-658: a club of Mare Nostrum's Liga Prima whose first season, the user at its helm, decides a moment to celebrate (a title, a
// continental place, a cup won). Found by playing the career the game's worker plays (the same runtime pack, seed, coach, first
// name and world draw, the club picked), the user's moves made as the e2e makes them: Auto-complete for the draft, then Season end
// on autopilot (autopilotStep as the worker runs it), every reply walked away from and the emergency signing made, as
// answerDecisions does, whenever a decision stops it. The clubs are tried from the highest heritage down.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

import { settle } from './one-sale.ts'
import type { AlmanacClubs, RuntimePack } from '@football-reborn/contract'
import {
  applyCommand, autopilotStep, buildPackIndex, coachListView, createCareer, managerNameView, momentsAt, pendingDecisions, worldDrawView,
  type ClubId, type Command, type MomentKind, type Session,
} from '../../packages/engine/src/index.ts'

const ROOT = path.resolve(import.meta.dirname, '../..')

/** The club, and the kinds of the moments its season decides, in the order they are decided. */
export interface Celebration { clubId: number; kinds: MomentKind[] }

const GLAD: readonly MomentKind[] = ['title', 'promoted', 'qualified', 'cup-won']

export function celebration(seed: string, tries = 12): Celebration {
  const runtime = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'build/runtime-pack.json.gz'))).toString('utf8')) as RuntimePack
  const pack = buildPackIndex(runtime, 'e2e')
  const clubs = JSON.parse(fs.readFileSync(path.join(ROOT, 'build/almanac/clubs.json'), 'utf8')) as AlmanacClubs
  const coach = coachListView(pack, seed).coaches[0].coachId
  const firstName = managerNameView(pack, seed, coach, 0)!.firstName
  const draw = worldDrawView(pack, seed, [0, 0, 0, 0])
  const prima = draw.leagues.find((l) => l.league === 0)!.divisions.find((d) => d.division === 0)!.clubs
  for (const club of [...prima].sort((a, b) => b.heritage - a.heritage || a.clubId - b.clubId).slice(0, tries)) {
    const s = createCareer(pack, { seed, league: 0, userClubId: club.clubId as ClubId, clubs, coach, firstName, redraws: [0, 0, 0, 0] }) as Session
    applyCommand(s, { type: 'auto-complete-draft' } as Command)
    let first = true   // a Season end run's first marked command opens its report, as in host.ts's simulate()
    for (let n = 0; n < 3000; n++) {
      const step = autopilotStep(s, first)
      if (!('stop' in step)) {
        if (!applyCommand(s, step).ok) break
        if ('autopilot' in step) first = false
        continue
      }
      if (step.stop !== 'decision' || pendingDecisions(s).length === 0) break
      if (pendingDecisions(s).every((d) => d.kind !== 'negotiation-reply' && d.kind !== 'squad-short')) break
      settle(s)   // the decisions answered as answerDecisions answers them, then a new Season end run
      first = true
    }
    if (s.world.phase.kind !== 'season-end') continue
    const kinds = momentsAt(s.world, Number.MAX_SAFE_INTEGER).map((m) => m.kind)
    if (kinds.some((k) => GLAD.includes(k))) return { clubId: club.clubId, kinds }
  }
  throw new Error(`no club of Mare Nostrum's Liga Prima among the ${tries} of the highest heritage on seed ${seed} has a first season that decides a moment to celebrate`)
}
