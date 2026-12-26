// useMatch (runtime-design §9.8): the followed match on the chronicle screen. It opens the match (or reads the one a reload
// rebuilt), asks the engine for one minute at a time and reads the minute's events with `match-state` from the record's last index.
// The minutes become the record the chronicle's page plays (components/match/record.ts), with each minute's line written by the
// commentary in the page's name tokens. The page builds a minute once it holds the next one and says how many minutes it wants: the
// store plays them, so the engine runs a minute ahead of the page. A stop holds the engine until the user resumes; the end reads
// the last minute of the ended match and its date's results. The user's Stop opens the sheet at the tap (`stopAsked`), headed with
// the minute after the last one the engine will have played (`stopFrom`); the engine takes the stop after the minute on its way, if
// any, and the sheet fills with its stop. No Result: a followed match plays to its end. Leaving the screen midway keeps the match
// and its record here, with the row the page showed (`resumeAt`), and the screen opened again plays on from there; the engine holds
// the match open meanwhile. A friendly (WM-218) is followed the same way; its end reads the day's friendlies, for the friendly's
// summary. An exception while the store opens the match or plays a minute (a read that failed, a minute the record cannot take) is
// kept as `fault`, which the screen shows with a key that tries again; opening the screen again tries again too. The page's End
// plays the engine on at once to the half-time stop or to the end (`end`), as the simulated match plays it, and `land` tells the
// page to stand where the run stopped. One match a day: the cup match of a week is opened by its own day's Play, after the league
// match has ended here.
import { create } from 'zustand'

import { countStep } from '../app/count.ts'

import { request } from '../app/engine.ts'
import { NO_FACTS, addFacts, type MatchFacts } from '../components/match/facts.ts'
import { minuteAfter, nextMinute, type MinuteAt } from '../components/match/clock.ts'
import { matchHead, PitchFeed, type ClubNames, type PageMatch } from '../components/match/record.ts'
import { createCommentary } from '../i18n/commentary.ts'
import { t } from '../i18n/t.ts'
import { EngineError } from '../worker/client.ts'
import type { Round } from '../app/screens.ts'
import { FRIENDLY_COMPETITION, type CloneId, type EventView, type FormationId, type MatchMinuteView, type Slot, type Tactics } from '../worker/protocol.ts'
import { competitionTag, friendlyTag } from '../components/competition-tag.ts'
import { usePeople } from './people.ts'
import { useCareer } from './career.ts'
import { useLeague } from './league.ts'

/** A minute's length at 1× when the URL sets `pace` (milliseconds), as the e2e suite does; null for the page's own 4 s. */
export function paceMs(search = typeof location === 'undefined' ? '' : location.search): number | null {
  const p = Number(new URLSearchParams(search).get('pace'))
  return Number.isFinite(p) && p > 0 ? p : null
}

/** The chronicle's title: the league matchday, a cup match or a friendly. */
export const matchTitle = (v: Pick<MatchMinuteView, 'competition' | 'cup' | 'matchday'>): string =>
  v.competition === FRIENDLY_COMPETITION ? t('match.title-friendly') : v.cup ? t('match.title-cup') : t('match.title', { matchday: v.matchday })

/** whether End may still play to half-time: the engine has not played past the half-time stop (it may hold at it). */
export const halfOpen = (v: Pick<MatchMinuteView, 'minute' | 'plus' | 'added' | 'stop' | 'midMinute'>): boolean =>
  v.stop?.cause === 'half-time' || v.minute < 45 || (v.minute === 45 && (v.plus < v.added[0] || v.midMinute))

export interface MatchStore {
  view: MatchMinuteView | null
  /** The record the page plays: the head, and the rows of the minutes played so far (`rows` counts them; the array grows in place). */
  pitch: PageMatch | null
  /** the goals and cards since kick-off, as far as the engine has played. */
  facts: MatchFacts
  rows: number
  /** the user pressed Stop and has not resumed: the sheet is open, with the engine's stop once it has taken it. */
  stopAsked: boolean
  /** the minute a substitution made at the user's stop walks on in, foreseen at the tap; the stop's own replaces it. */
  stopFrom: MinuteAt | null
  /** the round whose followed match ended, once its results are in: the screen then opens its summary. */
  ended: Round | null
  /** The date held no match of the user's, which opens the result at once; a match played out opens it once the page has shown the end. */
  skipped: boolean
  /** the row the page showed when the user left the screen midway, where the page plays on when it opens again; 0 from the start. */
  resumeAt: number
  /** what went wrong while the store opened the match or played a minute; null when nothing did. */
  fault: string | null
  /** End's runs played on this match; each one tells the page to stand at the point the run reached. */
  land: number
  open(): Promise<void>
  /** The page wants `want` minutes: the engine plays until the record holds them, unless a stop or the end holds it. */
  ahead(want: number): Promise<void>
  /** The user's Stop: false when no stop holds (the match ended meanwhile, or the engine refused it). */
  stop(): Promise<boolean>
  /**
   * End's choice, after the minute on its way: the engine plays the rest of the first half (`finish-half`, its half-time stop then
   * holding it) or the rest of the match (`finish-match`, the end then read as a match played out), as the simulated match plays
   * it; a point already reached plays nothing. `land` then moves.
   */
  end(to: 'half' | 'full'): Promise<void>
  resume(): Promise<void>
  substitute(outId: number, inId: number | null): Promise<boolean>
  /** a change called at the user's own stop and not yet made, named by its substitute, taken back. */
  withdraw(inId: number): Promise<boolean>
  /** takes back a change made at once at this stop, named by its substitute or by the injured clone played short. */
  takeBack(cloneId: number): Promise<boolean>
  setTactics(tactics: Tactics): Promise<boolean>
  /**
   * the formation and each place's slot at the stop, from the next minute (without `slots` the places are carried by WM-24's rule);
   * the record's head takes the new places, so the page draws them from where it stands.
   */
  setLineup(formation: FormationId, slots?: Slot[]): Promise<boolean>
  /** The screen closed: a match still open is kept, with the row the page showed (`at`); an ended one is forgotten. */
  close(at?: number): void
}

let feed: PitchFeed | null = null
let opening: Promise<void> | null = null
/** The minute on its way, whether a Stop or Result waits for it, and the minutes the page wants. */
let inflight: Promise<unknown> = Promise.resolve()
let busy = false
let stopping = false
/** The minute the step on its way plays (a Stop pressed meanwhile takes effect after it). */
let onWay: MinuteAt | null = null
let wanted = 0
/** The page builds a minute once it holds the next: it starts with two. */
const FIRST = 2
/** the date of the cup match open on the cup day, from the career at its start. */
let cupDate: number | null = null

const faultOf = (e: unknown): string => (e instanceof EngineError ? `${e.error.code}: ${e.error.reason}` : e instanceof Error ? e.message : String(e))

const clubNames = (id: number): ClubNames => {
  const c = useCareer.getState().clubs?.clubs.find((x) => x.clubId === id)
  return c ? { name: c.name, shortName: c.shortName, realName: c.realName, primaryColour: c.primaryColour, secondaryColour: c.secondaryColour }
    : { name: '', shortName: '', realName: null, primaryColour: 'white', secondaryColour: 'black' }
}

export const useMatch = create<MatchStore>((set, get) => {
  const read = async (from: number, ended = false) =>
    request<MatchMinuteView>({ kind: 'query', body: { type: 'match-state', from, ended } })
  /** The open match's first minute, once the managers are held (the page names them from its head). */
  const firstMinute = async () => {
    const v = await read(0)
    await usePeople.getState().load(useCareer.getState().career?.version ?? 0).catch(() => {})
    return v
  }
  const take = (v: MatchMinuteView, end = false) => {
    const p = get().pitch
    if (feed && p) {
      const fresh = feed.add(v, end)
      if (fresh.length) { p.rows.push(...fresh); p.apps = matchHead(v, [clubNames(v.homeId), clubNames(v.awayId)], '', 0).apps; p.added = [...v.added] }
    }
    set({ view: v, rows: p?.rows.length ?? 0, facts: addFacts(get().facts, v) })
  }
  const start = (v: MatchMinuteView) => {
    const career = useCareer.getState().career
    const season = career?.season ?? 0
    feed = new PitchFeed(createCommentary(`${season}-${v.competition}-${v.fixture}`))
    wanted = FIRST
    const title = matchTitle(v)
    cupDate = v.cup ? career?.nextCup?.date ?? v.matchday : null
    // the competition label on the page's head; a cup match's own date
    const comp = v.competition === FRIENDLY_COMPETITION ? friendlyTag(career?.phase.day)
      : competitionTag(v.competition, v.cup ? { kind: 'cup', date: cupDate ?? v.matchday } : { kind: 'league', matchday: v.matchday })
    // the two managers as the people store holds them at the career's version (Home and the pre-match read them before kickoff)
    const people = usePeople.getState()
    const managers = people.at >= 0 ? [people.managers.get(v.homeId) ?? null, people.managers.get(v.awayId) ?? null] : []
    set({ view: null, facts: NO_FACTS, pitch: matchHead(v, [clubNames(v.homeId), clubNames(v.awayId)], title, season, managers, comp), rows: 0, ended: null, skipped: false, stopAsked: false, stopFrom: null, resumeAt: 0 })
    take(v)
  }
  /** After the command that ended the match: its last minute, then the end. */
  const afterEnd = async (v: MatchMinuteView, events: EventView[]) => {
    take(await read(v.next, true), true)
    const career = useCareer.getState().career
    // a friendly's end reads the day's friendlies, for its summary
    if (v.competition === FRIENDLY_COMPETITION) {
      const day = career?.phase.day ?? 0
      await useLeague.getState().loadFriendly(day)
      set({ ended: { kind: 'friendly', day } })
      return
    }
    // the cup match's own summary and round
    if (v.cup) {
      const date = cupDate ?? v.matchday
      await useLeague.getState().playedCup(date, events, career?.userClubId ?? null)
      set({ ended: { kind: 'cup', date } })
      return
    }
    await useLeague.getState().played(v.matchday, events, career?.userClubId ?? null)
    set({ ended: { kind: 'league', matchday: v.matchday } })
  }
  const openMatch = async (): Promise<void> => {
      await useCareer.getState().loadClubs()
      // a match the engine holds open (left midway, the store forgotten) plays on from its last minute
      try { start(await firstMinute()); set({ resumeAt: Math.max(0, get().rows - 1) }); return } catch { /* no open match: open one below */ }
      const md = useCareer.getState().career?.phase.matchday ?? 0
      if (!(await useCareer.getState().command({ type: 'open-match' }))) return
      const events = useCareer.getState().events
      if (!events.some((e) => e.type === 'match-opened')) {   // the date held no match of the user's: its results are in
        await useLeague.getState().played(md, events, useCareer.getState().career?.userClubId ?? null)
        set({ ended: { kind: 'league', matchday: md }, skipped: true })
        return
      }
      start(await firstMinute())
    }
  /** One minute (or added minute): false when the engine must hold (a stop, the end, a refusal). */
  const step = async (): Promise<boolean> => {
    const v = get().view
    if (!v || v.stop || stopping || get().ended !== null) return false
    onWay = minuteAfter(v, v)
    try {
      if (!(await useCareer.getState().command({ type: 'advance-match', toMinute: nextMinute(v) }))) return false
      const events = useCareer.getState().events
      if (events.some((e) => e.type === 'match-ended')) {
        void countStep('watch')
        await afterEnd(v, events)
        return false
      }
      const next = await read(v.next)
      take(next)
      return next.stop === null
    } finally { onWay = null }
  }
  return {
    view: null, pitch: null, facts: NO_FACTS, rows: 0, ended: null, skipped: false, stopAsked: false, stopFrom: null, resumeAt: 0, fault: null, land: 0,
    async open() {
      set({ fault: null })
      // the match left midway, kept with its record, plays on
      if (feed && get().pitch && get().view && get().ended === null) { await get().ahead(wanted); return }
      // one opening at a time: a second call (React's double effect in development) waits on the first
      try { await (opening ??= openMatch().finally(() => { opening = null })) } catch (e) { set({ fault: faultOf(e) }); return }
      await get().ahead(FIRST)
    },
    async ahead(want) {
      wanted = Math.max(wanted, want)
      if (busy || get().fault) return
      busy = true
      try {
        while (get().rows < wanted) {
          const p = step()
          inflight = p
          if (!(await p)) break
        }
      } catch (e) { set({ fault: faultOf(e) }) } finally { busy = false }
    },
    async stop() {
      // the sheet opens at once; the engine plays the minute on its way first (its worker takes commands in arrival order), no
      // other minute starts meanwhile, and the stop comes after it
      const v0 = get().view
      if (get().stopAsked) return true
      if (stopping || !v0 || get().ended !== null) return false
      set({ stopAsked: true, stopFrom: minuteAfter(onWay ?? v0, v0) })
      stopping = true
      try {
        await inflight.catch(() => {})
        const v = get().view
        if (v && get().ended === null) {
          if (v.stop) return true   // a stop of the match's own came with the minute on its way
          if (await useCareer.getState().command({ type: 'stop-match' })) { take(await read(v.next)); return true }
        }
        set({ stopAsked: false, stopFrom: null })
        return false
      } catch (e) { set({ stopAsked: false, stopFrom: null, fault: faultOf(e) }); return true } finally { stopping = false }
    },
    async end(to) {
      const v0 = get().view
      if (stopping || !v0) return
      stopping = true   // no minute starts meanwhile
      let v: MatchMinuteView | null = null, done: EventView[] | null = null
      try {
        await inflight.catch(() => {})
        v = get().view
        if (v && get().ended === null) {
          if (to === 'full') { if (await useCareer.getState().command({ type: 'finish-match' })) done = useCareer.getState().events }
          else if (halfOpen(v) && v.stop?.cause !== 'half-time' && (await useCareer.getState().command({ type: 'finish-half' }))) take(await read(v.next))
        }
      } catch (e) { set({ fault: faultOf(e) }) } finally { stopping = false }
      if (v && done) { try { await afterEnd(v, done) } catch (e) { set({ fault: faultOf(e) }) } }
      set({ land: get().land + 1 })
    },
    async resume() {
      // the engine clears the stop on the next minute it plays
      const v = get().view
      if (v?.stop && !v.stop.waits) { set({ view: { ...v, stop: null }, stopAsked: false, stopFrom: null }); await get().ahead(wanted) }
    },
    async substitute(outId, inId) {
      const v = get().view
      if (!v || !(await useCareer.getState().command({ type: 'substitute', outId: outId as CloneId, inId: inId as CloneId | null }))) return false
      take(await read(v.next))
      return true
    },
    async withdraw(inId) {
      const v = get().view
      if (!v || !(await useCareer.getState().command({ type: 'withdraw-substitution', inId: inId as CloneId }))) return false
      take(await read(v.next))
      return true
    },
    async takeBack(cloneId) {
      const v = get().view
      if (!v || !(await useCareer.getState().command({ type: 'take-back-change', cloneId: cloneId as CloneId }))) return false
      take(await read(v.next))
      return true
    },
    async setTactics(tactics) {
      const v = get().view
      if (!v || !(await useCareer.getState().command({ type: 'set-tactics', tactics }))) return false
      take(await read(v.next))
      return true
    },
    async setLineup(formation, slots) {
      const v = get().view
      if (!v || !(await useCareer.getState().command({ type: 'set-match-lineup', formation, ...(slots ? { slots } : {}) }))) return false
      const next = await read(v.next), p = get().pitch
      take(next)
      if (p) {
        const head = matchHead(next, [clubNames(next.homeId), clubNames(next.awayId)], '', 0)
        // the codes with the slots, so that a place the line-ups show empty (a clone walking off) prints the slot it holds now
        set({ pitch: { ...p, formations: head.formations, formationSlots: head.formationSlots, slots: head.slots, codes: head.codes, apps: head.apps } })
      }
      return true
    },
    close: (at = 0) => {
      if (feed && get().view && get().ended === null) { set({ resumeAt: at, stopAsked: false, stopFrom: null }); return }
      feed = null
      cupDate = null
      set({ view: null, pitch: null, facts: NO_FACTS, rows: 0, ended: null, skipped: false, stopAsked: false, stopFrom: null, resumeAt: 0, fault: null })
    },
  }
})
