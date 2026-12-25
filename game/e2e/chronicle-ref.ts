// UI-125 and UI-126's reference: the career the e2e suite started, its journal built as the Home builds it (as league-ref.ts), with
// matchdays played by `play-matchday` until the first whose followed match stops for an injury of the user's clone; prints that
// matchday, the stop's minute and clone, whether a bench clone took the injured clone's place, the score of the followed match
// played to its end as the e2e answers its stops (the sheet's first bench clone in the injured clone's place, or a man short
// without one; Resume at every other stop), and the one `play-matchday` gives the same journal (they differ: the followed side
// plays short from the injury to the stop). Run with Node: node game/e2e/chronicle-ref.ts <seed> <league> <clubId> <coachId>
// <firstName>
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

import type { AlmanacClubs, RuntimePack } from '@football-reborn/contract'
import {
  applyCommand, buildPackIndex, createCareer, pendingDecisions, replay, runQuery, type CloneId, type ClubId, type Command, type FixturesView, type MatchMinuteView, type Session,
} from '@football-reborn/engine'

import { nextMinute } from '../src/components/match/clock.ts'

const root = new URL('../../', import.meta.url)
const [seed, league, clubId, coachId, firstName] = process.argv.slice(2)
const json = gunzipSync(readFileSync(new URL('build/runtime-pack.json.gz', root)))
const pack = buildPackIndex(JSON.parse(json.toString('utf8')) as RuntimePack, createHash('sha256').update(json).digest('hex'))
const clubs = JSON.parse(readFileSync(new URL('build/almanac/clubs.json', root), 'utf8')) as AlmanacClubs
const opts = { seed, league: Number(league), userClubId: Number(clubId) as ClubId, clubs, coach: Number(coachId), firstName }

const live = createCareer(pack, opts)
if ('error' in live) throw new Error(live.error)
const journal: Command[] = []
const apply = (s: Session, cmd: Command) => { const r = applyCommand(s, cmd); if (!r.ok) throw new Error(`${cmd.type}: ${r.rejection.code}`); return r.events }
const step = (cmd: Command) => { apply(live, cmd); journal.push(cmd) }
step({ type: 'auto-complete-draft' })
// AI clubs bid for the user's surplus clones from season 1 and a bid holds the advance; the UI career declines each (Walk away,
// Decline all) before the next window day, and so does the reference. They bid between the windows too and a bid holds the
// matchday, so the reference declines them before each matchday as well
const declineBids = () => { for (const d of pendingDecisions(live)) if (d.kind === 'negotiation-reply') step({ type: 'walk-away', negotiationId: d.negotiationId }) }
// the cup day after a matchday of a cup week is played on, the bids declined before it
const playCupDay = () => { if (live.world.phase.kind === 'cup-day') { declineBids(); step({ type: 'play-cup-day' }) } }
while (live.world.phase.kind === 'summer-window') {
  declineBids()
  step({ type: 'advance-window-day' })
}

/** The e2e's answer to a stop that waits: the sheet's first bench clone in the injured clone's place, else a man short. */
function answer(s: Session, v: MatchMinuteView): boolean {
  const stop = v.stop
  if (!stop?.waits) return false
  const bench = stop.substitutionsLeft > 0 ? stop.clones.find((c) => c.place === 'bench') : undefined
  apply(s, { type: 'substitute', outId: stop.cloneId! as CloneId, inId: (bench?.cloneId ?? null) as CloneId | null })
  return bench !== undefined
}

/** Plays the open match to its end as the e2e does, answering each stop that waits; the events of its last minute. */
function playOut(s: Session) {
  for (;;) {
    const v = runQuery(s, { type: 'match-state' }) as MatchMinuteView
    answer(s, v)
    const events = apply(s, { type: 'advance-match', toMinute: nextMinute(runQuery(s, { type: 'match-state' }) as MatchMinuteView) })
    if (events.some((e) => e.type === 'match-ended')) return events
  }
}

/**
 * The followed match of the next matchday on a replayed copy: the first stop for an injury of the user's, answered as the e2e answers
 * it, then the match played to its end; null when the match has no such stop.
 */
function injuryStop(md: number): { minute: number; plus: number; cloneId: number; replaced: boolean; followed: number[] } | null {
  const s = replay(pack, opts, journal)
  apply(s, { type: 'open-match' })
  while (s.match) {
    const v = runQuery(s, { type: 'match-state' }) as MatchMinuteView
    if (v.stop?.cause === 'injury') {
      const replaced = answer(s, v)
      playOut(s)
      const f = (runQuery(s, { type: 'fixtures', matchday: md }) as FixturesView).fixtures.find((x) => x.homeId === opts.userClubId || x.awayId === opts.userClubId)!
      return { minute: v.stop.minute, plus: v.stop.plus, cloneId: v.stop.cloneId!, replaced, followed: [f.homeGoals!, f.awayGoals!] }
    }
    if (apply(s, { type: 'advance-match', toMinute: nextMinute(v) }).some((e) => e.type === 'match-ended')) return null
  }
  return null
}

for (let md = 1; md <= 30; md++) {
  declineBids()
  if (pendingDecisions(live).length) throw new Error(`matchday ${md}: a decision waits`)
  const stop = injuryStop(md)
  if (stop) {
    step({ type: 'play-matchday' })
    const f = (runQuery(live, { type: 'fixtures', matchday: md }) as FixturesView).fixtures.find((x) => x.homeId === opts.userClubId || x.awayId === opts.userClubId)!
    console.log(JSON.stringify({ matchday: md, ...stop, score: [f.homeGoals, f.awayGoals] }))
    process.exit(0)
  }
  step({ type: 'play-matchday' })
  playCupDay()
}
throw new Error('no followed match with an injury of the user in 30 matchdays')
