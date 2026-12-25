// UI-419 and UI-420's reference: the careers the e2e suite can start with the clubs given, in that order, each with matchdays
// played by `play-matchday` up to the third, until the first whose followed match ends its first half on an action the page used to
// fail to build with no next action known: a corner or free kick headed clear (`cleared`), or a goal kick won by the other side,
// whose winner the record does not name (`lost` with no `b`). Prints that club, matchday and the half-time stop's minute; `null`
// with none. One club's first thirty matchdays held no such match once changes waited for a stoppage, so the search runs over the
// clubs. The followed match is played as the e2e plays it: the injured clone at a stop that waits gets the sheet's first bench
// clone, or a man short. Run with Node: node game/e2e/freeze-ref.ts <seed> <league> <clubId,…> <coachId> <firstName> [matchdays]
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { gunzipSync } from 'node:zlib'

import type { AlmanacClubs, RuntimePack } from '@football-reborn/contract'
import {
  applyCommand, buildDerived, buildPackIndex, createCareer, pendingDecisions, replay, runQuery, type CloneId, type ClubId, type Command,
  type MatchMinuteView, type Session,
} from '@football-reborn/engine'

import { nextMinute } from '../src/components/match/clock.ts'
import { PitchFeed } from '../src/components/match/record.ts'
import { createCommentary } from '../src/i18n/commentary.ts'

const root = new URL('../../', import.meta.url)
const [seed, league, clubIds, coachId, firstName, mds = '3'] = process.argv.slice(2)
const json = gunzipSync(readFileSync(new URL('build/runtime-pack.json.gz', root)))
const pack = buildPackIndex(JSON.parse(json.toString('utf8')) as RuntimePack, createHash('sha256').update(json).digest('hex'))
const clubs = JSON.parse(readFileSync(new URL('build/almanac/clubs.json', root), 'utf8')) as AlmanacClubs

const apply = (s: Session, cmd: Command) => { const r = applyCommand(s, cmd); if (!r.ok) throw new Error(`${cmd.type}: ${r.rejection.code}`); return r.events }
/** The career's world on a copy, as one-sale.ts copies it: a matchday searched leaves the career as it was. */
const copy = (s: Session): Session => {
  const world = structuredClone(s.world)
  return { pack, world, derived: buildDerived(world), journal: [], version: 0, exPlayers: s.exPlayers }
}

/** The followed match of the next matchday on s, to its half-time stop: that stop's minute when its last action is one of the two. */
function unbuildableAtHalf(s: Session): { minute: number; plus: number } | null {
  apply(s, { type: 'open-match' })
  let v = runQuery(s, { type: 'match-state', from: 0 }) as MatchMinuteView
  const feed = new PitchFeed(createCommentary('ref'))
  let last = null as { k: string; b: unknown } | null   // set in `take`, which the narrowing does not follow
  const take = (x: MatchMinuteView) => { for (const r of feed.add(x)) if (r.acts.length) last = r.acts.at(-1) as { k: string; b: unknown }; v = x }
  take(v)
  for (;;) {
    if (v.stop?.cause === 'half-time') return last && (last.k === 'cleared' || (last.k === 'lost' && !last.b)) ? { minute: v.stop.minute, plus: v.stop.plus } : null
    if (v.stop?.waits) {
      const bench = v.stop.substitutionsLeft > 0 ? v.stop.clones.find((c) => c.place === 'bench') : undefined
      // the injured clone waiting for his answer, as the sheet opens his place (a sending-off in the same minute may name the stop)
      const out = v.stop.clones.find((c) => c.place === 'injured')?.cloneId ?? v.stop.cloneId!
      apply(s, { type: 'substitute', outId: out as CloneId, inId: (bench?.cloneId ?? null) as CloneId | null })
      take(runQuery(s, { type: 'match-state', from: v.next }) as MatchMinuteView)
    }
    if (apply(s, { type: 'advance-match', toMinute: nextMinute(v) }).some((e) => e.type === 'match-ended')) return null
    take(runQuery(s, { type: 'match-state', from: v.next }) as MatchMinuteView)
  }
}

for (const clubId of clubIds.split(',')) {
  const opts = { seed, league: Number(league), userClubId: Number(clubId) as ClubId, clubs, coach: Number(coachId), firstName }
  const live = createCareer(pack, opts)
  if ('error' in live) throw new Error(live.error)
  const journal: Command[] = []
  const step = (cmd: Command) => { apply(live, cmd); journal.push(cmd) }
  step({ type: 'auto-complete-draft' })
  // as chronicle-ref.ts: the UI career declines each bid before the next window day and before each matchday
  const declineBids = () => { for (const d of pendingDecisions(live)) if (d.kind === 'negotiation-reply') step({ type: 'walk-away', negotiationId: d.negotiationId }) }
  // the cup day after a matchday of a cup week is played on, the bids declined before it
  const playCupDay = () => { if (live.world.phase.kind === 'cup-day') { declineBids(); step({ type: 'play-cup-day' }) } }
  /** The window days up to the next matchday, as the e2e plays them. */
  const throughWindow = (): void => {
    while (live.world.phase.kind === 'summer-window' || live.world.phase.kind === 'winter-window') {
      declineBids()
      // on a friendly day the e2e's Next day simulates the user's friendly first, as the Home's Simulate does
      if (applyCommand(live, { type: 'play-friendly' }).ok) journal.push({ type: 'play-friendly' })   // refused off a friendly day, with no change
      step({ type: 'advance-window-day' })
    }
  }
  for (let md = 1; md <= Number(mds); md++) {
    throughWindow()
    declineBids()
    if (pendingDecisions(live).length) throw new Error(`club ${clubId}, matchday ${md}: a decision waits`)
    const half = unbuildableAtHalf(copy(live))
    console.error(`club ${clubId}, matchday ${md}: ${half ? 'found' : 'no'}`)
    if (half) {
      // the copy's answer checked on the career replayed from its journal, as the page's worker rebuilds it
      if (!isDeepStrictEqual(unbuildableAtHalf(replay(pack, opts, journal)), half)) throw new Error(`club ${clubId}, matchday ${md}: the replayed career differs`)
      console.log(JSON.stringify({ clubId: Number(clubId), matchday: md, ...half }))
      process.exit(0)
    }
    step({ type: 'play-matchday' })
    playCupDay()
  }
}
console.log('null')
