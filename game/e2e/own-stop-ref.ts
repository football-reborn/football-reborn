// UI-432…UI-434's reference: the career the e2e suite started, with matchdays played by `play-matchday` until the first whose
// followed match stops for `cause` (`sending-off` or `injury` of the user's clone, or `half-time`), played as the e2e plays it: a
// stop that waits gets the sheet's first bench clone, or a man short; every other stop is resumed. Prints that matchday, the stop's
// minute and added minute, the clone it names, and the 0-based index (among the minute's actions) of the action that caused it: the
// action whose red card or injury names the clone (the event's place), or the minute's last action at half-time. With `later`, only
// a stop that falls inside its minute counts (`midMinute` at the stop: actions of it are still to play). Also prints what the e2e
// searches ask of the stop: `inside` (`midMinute` at the stop, for every cause), `first` (no earlier injury or sending-off of the
// user's in the match, the interval not counted), `libero`/`slot` (the named clone's slot), `formation`/`slots`, `waits`, `mid`
// (another midfielder on another slot than the named clone's), and whether a later injury or sending-off of the user's follows in
// the match. Run with Node: node game/e2e/own-stop-ref.ts <seed> <league> <clubId> <coachId> <firstName> <cause> [later]
// [matchdays]
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

import type { AlmanacClubs, RuntimePack } from '@football-reborn/contract'
import {
  applyCommand, buildPackIndex, createCareer, pendingDecisions, runQuery, type CloneId, type ClubId, type Command, type MatchMinuteView, type Session,
} from '@football-reborn/engine'

const root = new URL('../../', import.meta.url)
const [seed, league, clubId, coachId, firstName, cause, later = '', mds = '30'] = process.argv.slice(2)
const json = gunzipSync(readFileSync(new URL('build/runtime-pack.json.gz', root)))
const pack = buildPackIndex(JSON.parse(json.toString('utf8')) as RuntimePack, createHash('sha256').update(json).digest('hex'))
const clubs = JSON.parse(readFileSync(new URL('build/almanac/clubs.json', root), 'utf8')) as AlmanacClubs
const opts = { seed, league: Number(league), userClubId: Number(clubId) as ClubId, clubs, coach: Number(coachId), firstName }

const created = createCareer(pack, opts)
if ('error' in created) throw new Error(created.error)
const live: Session = created
const journal: Command[] = []
const apply = (s: Session, cmd: Command) => { const r = applyCommand(s, cmd); if (!r.ok) throw new Error(`${cmd.type}: ${r.rejection.code}`); return r.events }
const step = (cmd: Command) => { apply(live, cmd); journal.push(cmd) }
step({ type: 'auto-complete-draft' })
// as freeze-ref.ts: each bid declined before the next window day and before each matchday; a friendly day's friendly simulated first
const declineBids = () => { for (const d of pendingDecisions(live)) if (d.kind === 'negotiation-reply') step({ type: 'walk-away', negotiationId: d.negotiationId }) }
// the cup day after a matchday of a cup week is played on, the bids declined before it
const playCupDay = () => { if (live.world.phase.kind === 'cup-day') { declineBids(); step({ type: 'play-cup-day' }) } }
/** The window days up to the next matchday, as the e2e plays them (the search goes on past the winter window after matchday 19). */
const throughWindow = (): void => {
  while (live.world.phase.kind === 'summer-window' || live.world.phase.kind === 'winter-window') {
    declineBids()
    if (applyCommand(live, { type: 'play-friendly' }).ok) journal.push({ type: 'play-friendly' })
    step({ type: 'advance-window-day' })
  }
}
throughWindow()

const MID = /^[LCR](DM|MF|AM)$/
interface Found {
  matchday: number; minute: number; plus: number; cloneId: number | null; action: number; actions: number
  inside: boolean; first: boolean; libero: boolean; slot: string | null; formation: string; slots: string[]; waits: boolean; mid: boolean
  laterInjury: boolean; laterSendingOff: boolean
}

/** Whether an injury or a sending-off of the user's follows the current stop in this match, answering a waiting injury as the e2e does. */
function laterCauses(s: Session, v: MatchMinuteView): { injury: boolean; sendingOff: boolean } {
  let injury = false, sendingOff = false
  if (v.stop?.waits) {
    const bench = v.stop.substitutionsLeft > 0 ? v.stop.clones.find((c) => c.place === 'bench') : undefined
    apply(s, { type: 'substitute', outId: v.stop.cloneId! as CloneId, inId: (bench?.cloneId ?? null) as CloneId | null })
  }
  for (;;) {
    if (apply(s, { type: 'advance-match', toMinute: v.lastMinute }).some((e) => e.type === 'match-ended')) break
    v = runQuery(s, { type: 'match-state', from: 0 }) as MatchMinuteView
    const stop = v.stop
    if (!stop) break
    if (stop.cause === 'injury') injury = true
    if (stop.cause === 'sending-off') sendingOff = true
    if (stop.waits) {
      const bench = stop.substitutionsLeft > 0 ? stop.clones.find((c) => c.place === 'bench') : undefined
      apply(s, { type: 'substitute', outId: stop.cloneId! as CloneId, inId: (bench?.cloneId ?? null) as CloneId | null })
    }
  }
  return { injury, sendingOff }
}

/** The followed match of the next matchday on a copy of the live career, to its first stop for `cause` that passes `later`. */
function stopFor(md: number): Found | null {
  const s: Session = { ...live, world: structuredClone(live.world), derived: structuredClone(live.derived), journal: [], match: undefined, ended: undefined }
  apply(s, { type: 'open-match' })
  let v = runQuery(s, { type: 'match-state', from: 0 }) as MatchMinuteView
  let first = true
  for (;;) {
    const stop = v.stop
    const own = stop?.cause === 'injury' || stop?.cause === 'sending-off'
    if (stop?.cause === cause) {
      const mine = v.events.filter((e) => e.minute === stop.minute && e.plus === stop.plus)
      const acts = mine.filter((e) => e.act)
      let action = acts.length - 1
      if (cause !== 'half-time') {
        const kinds = cause === 'sending-off' ? ['red', 'second-yellow'] : ['injury']
        action = mine.find((e) => kinds.includes(e.kind) && e.cloneId === stop.cloneId)!.place
      }
      if (!later || v.midMinute) {
        const named = stop.cloneId === null ? undefined : stop.clones.find((c) => c.cloneId === stop.cloneId)
        const slot = named?.slot ?? null
        const rest = laterCauses(s, v)
        return {
          matchday: md, minute: stop.minute, plus: stop.plus, cloneId: stop.cloneId, action, actions: acts.length,
          inside: v.midMinute, first, libero: slot === 'LIB', slot, formation: stop.formation, slots: [...stop.slots], waits: stop.waits,
          mid: stop.clones.some((c) => c.cloneId !== stop.cloneId && c.place === 'pitch' && MID.test(c.slot) && c.slot !== slot),
          laterInjury: rest.injury, laterSendingOff: rest.sendingOff,
        }
      }
    }
    if (own) first = false
    if (stop?.waits) {
      const bench = stop.substitutionsLeft > 0 ? stop.clones.find((c) => c.place === 'bench') : undefined
      apply(s, { type: 'substitute', outId: stop.cloneId! as CloneId, inId: (bench?.cloneId ?? null) as CloneId | null })
    }
    if (apply(s, { type: 'advance-match', toMinute: v.lastMinute }).some((e) => e.type === 'match-ended')) return null
    v = runQuery(s, { type: 'match-state', from: 0 }) as MatchMinuteView
  }
}

for (let md = 1; md <= Number(mds); md++) {
  throughWindow()
  declineBids()
  if (pendingDecisions(live).length) throw new Error(`matchday ${md}: a decision waits`)
  const found = stopFor(md)
  console.error(`matchday ${md}: ${found ? 'found' : 'no'}`)
  if (found) { console.log(JSON.stringify(found)); process.exit(0) }
  step({ type: 'play-matchday' })
  playCupDay()
}
console.log('null')
