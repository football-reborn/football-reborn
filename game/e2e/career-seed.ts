// the career New Career proposes for a seed, as Node reads it, and the first seed of a list that holds a moment of a career.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import type { RuntimePack } from '@football-reborn/contract'
import { buildPackIndex, coachListView, managerNameView, worldDrawView, type PackIndex } from '@football-reborn/engine'

import { coachKnowing } from './coaches.ts'
import { scorerMatch } from './marks-ref.ts'

const root = new URL('../../', import.meta.url)
let cached: PackIndex | null = null
function pack(): PackIndex {
  if (!cached) {
    const json = gunzipSync(readFileSync(new URL('build/runtime-pack.json.gz', root)))
    cached = buildPackIndex(JSON.parse(json.toString('utf8')) as RuntimePack, createHash('sha256').update(json).digest('hex'))
  }
  return cached
}

export interface Start { clubId: number; coachId: number; firstName: string }

/** The { clubId, coachId, firstName } New Career proposes on `seed`: page 150's first coach (or `coach`), page 151's first offered
 *  first name, and page 300's suggested club in league 0. */
export function suggestedStart(seed: string, coach?: number): Start {
  const p = pack()
  const coachId = coach ?? coachListView(p, seed).coaches[0].coachId
  const firstName = managerNameView(p, seed, coachId, 0)!.firstName
  const clubId = worldDrawView(p, seed).suggested
  return { clubId, coachId, firstName }
}

/** The seed `known` when it holds, else the first of `e2e-1` … `e2e-<max>` (not trying `known` twice) that does; prints the name and the seed, throws when none holds. */
export function firstSeed(name: string, holds: (seed: string) => boolean, known: string, max = 24): string {
  const test = (seed: string): boolean => {
    try { return holds(seed) } catch { return false }
  }
  if (known && test(known)) {
    console.log(`${name}: ${known}`)
    return known
  }
  for (let n = 1; n <= max; n++) {
    const seed = `e2e-${n}`
    if (seed === known) continue
    if (test(seed)) {
      console.log(known ? `${name}: known ${known} no longer holds; found ${seed}` : `${name}: ${seed}`)
      return seed
    }
  }
  throw new Error(known ? `known ${known} no longer holds and no seed e2e-1…e2e-${max} holds ${name}` : `no seed e2e-1…e2e-${max} holds ${name}`)
}

// ── the searches the e2e specs and _seeds-check.mts share ──
const OWN = fileURLToPath(new URL('./own-stop-ref.ts', import.meta.url))
const NEWS = fileURLToPath(new URL('./news-ref.ts', import.meta.url))
const LEAGUE = fileURLToPath(new URL('./league-ref.ts', import.meta.url))
export const LIBERO_FORMATIONS = ['1-3-3-3', '1-3-3-1-2', '1-2-5-2']
export const MID = /^[LCR](DM|MF|AM)$/
export const SEARCH_MATCHDAYS = 12
export const LATER_SEARCH_MATCHDAYS = 30
export const MAX_SEEDS = 40
const DAY = 5
const REF_MATCHDAYS = 10

export interface StopRef {
  matchday: number; minute: number; plus: number; cloneId: number | null; action: number; actions: number
  inside: boolean; first: boolean; libero: boolean; slot: string | null; formation: string; slots: string[]; waits: boolean; mid: boolean
  laterInjury: boolean; laterSendingOff: boolean
}
export interface FoundStop { seed: string; ref: StopRef }
export interface NewsReport {
  homeId: number; awayId: number; homeGoals: number; awayGoals: number
  goals: { at: string; club: string; name: string | null; pen: boolean; og?: boolean }[]
  off: { at: string; club: string; name: string | null; kind: 'red' | 'second-yellow' }[]
  injuries: { at: string; club: string; name: string | null }[]
}
export interface NewsRef {
  friendly: { day: number; opponent: number; band: string[]; count: number; report: NewsReport }
  league: { matchday: number; report: NewsReport }[]
}
export interface FoundNews { seed: string; matchday: number }

/** The `coachId` of the first coach page 150 lists on `seed` who knows a formation with a libero and centre-backs. */
export const sendingOffCoach = (seed: string) => coachKnowing(seed, (f) => f.some((x) => LIBERO_FORMATIONS.includes(x)))
/** The `coachId` of the first coach page 150 lists on `seed` who knows two formations or more. */
export const injuryCoach = (seed: string) => coachKnowing(seed, (f) => f.length >= 2)
function coachFor(seed: string, fits: (formations: readonly string[]) => boolean): number | null {
  try { return coachKnowing(seed, fits) } catch { return null }
}
function stopRef(seed: string, start: Start, cause: 'sending-off' | 'injury', later: boolean, matchdays = SEARCH_MATCHDAYS): StopRef | null {
  try {
    const out = execFileSync('node', [OWN, seed, '0', String(start.clubId), String(start.coachId), start.firstName, cause, later ? 'later' : '', String(matchdays)], { encoding: 'utf8', maxBuffer: 1 << 24, stdio: ['ignore', 'pipe', 'ignore'] }).trim().split('\n').at(-1)!
    return JSON.parse(out) as StopRef | null
  } catch { return null }
}

/** The seed that held when this was last run; another is found when it no longer does. */
const SENDING_OFF_SEED = 'e2e-4'
/** The seed that held when this was last run; another is found when it no longer does. */
const INJURY_LATER_SEED = 'e2e-2'
/** The seed that held when this was last run; another is found when it no longer does. */
const INJURY_PLAIN_SEED = 'e2e-2'
/** The seed that held when this was last run; another is found when it no longer does. */
const LATER_SEED = 'e2e-3'
/** The seed that held when this was last run; another is found when it no longer does. */
const NEWS_SEED = 'e2e-17'
/** The seed that held when this was last run; another is found when it no longer does. */
const SCORER_SEED = 'e2e-1'

export function findSendingOff(known = SENDING_OFF_SEED, max = MAX_SEEDS): FoundStop {
  let found: StopRef | null = null
  const seed = firstSeed('a sending-off of the user\'s with a libero coach', (s) => {
    const coach = coachFor(s, (f) => f.some((x) => LIBERO_FORMATIONS.includes(x)))
    if (coach === null) return false
    const ref = stopRef(s, suggestedStart(s, coach), 'sending-off', false, SEARCH_MATCHDAYS)
    if (!ref) return false
    if (ref.minute > 70 || !ref.first || ref.libero || !ref.slots.includes('LIB') || !ref.slots.includes('CDF')) return false
    if (ref.laterInjury || ref.laterSendingOff) return false
    found = ref
    return true
  }, known, max)
  if (!found) throw new Error(`no stop ref for ${seed}`)
  return { seed, ref: found }
}

export function findInjuryLater(known = INJURY_LATER_SEED, max = MAX_SEEDS): FoundStop {
  let found: StopRef | null = null
  const seed = firstSeed('an injury of the user\'s inside its minute and a coach knowing two formations', (s) => {
    const coach = coachFor(s, (f) => f.length >= 2)
    if (coach === null) return false
    const ref = stopRef(s, suggestedStart(s, coach), 'injury', true, SEARCH_MATCHDAYS)
    if (!ref) return false
    if (ref.minute > 43 || !ref.first || !ref.waits || !ref.mid) return false
    if (ref.laterInjury || ref.laterSendingOff) return false
    found = ref
    return true
  }, known, max)
  if (!found) throw new Error(`no stop ref for ${seed}`)
  return { seed, ref: found }
}

export function findInjuryPlain(known = INJURY_PLAIN_SEED, max = MAX_SEEDS): FoundStop {
  let found: StopRef | null = null
  const seed = firstSeed('a plain injury of the user\'s with a coach knowing two formations', (s) => {
    const coach = coachFor(s, (f) => f.length >= 2)
    if (coach === null) return false
    const ref = stopRef(s, suggestedStart(s, coach), 'injury', false, SEARCH_MATCHDAYS)
    if (!ref) return false
    if (ref.minute > 60 || !ref.first || !ref.waits) return false
    if (ref.laterInjury || ref.laterSendingOff) return false
    found = ref
    return true
  }, known, max)
  if (!found) throw new Error(`no stop ref for ${seed}`)
  return { seed, ref: found }
}

export function findLaterSendingOff(known = LATER_SEED, max = MAX_SEEDS): FoundStop {
  let found: StopRef | null = null
  const seed = firstSeed('a sending-off of the user\'s inside its minute', (s) => {
    const ref = stopRef(s, suggestedStart(s), 'sending-off', true, LATER_SEARCH_MATCHDAYS)
    if (!ref) return false
    // UI-508 waits for the screen's minute to pass the stop's, and the screen reads 90 through the added time; after a stop at 45
    // the page stops on half-time's whistle before it reads 46 (e2e-1's 45' of matchday 24)
    if (ref.minute === 45 || ref.minute >= 90) return false
    found = ref
    return true
  }, known, max)
  if (!found) throw new Error(`no stop ref for ${seed}`)
  return { seed, ref: found }
}

/** The first matchday among the first REF_MATCHDAYS whose match of the user's has two goals or more, one a penalty or an own goal. */
export function markedMatchday(ref: NewsRef): number | undefined {
  return ref.league.find((m) => m.report.goals.length >= 2 && m.report.goals.some((g) => g.pen || g.name === null))?.matchday
}

function refOfSeed(s: string, n: number): NewsRef {
  const start = suggestedStart(s)
  return JSON.parse(execFileSync('node', [NEWS, s, '0', String(start.clubId), String(start.coachId), start.firstName, String(DAY), String(n)], { encoding: 'utf8', maxBuffer: 1 << 24 })) as NewsRef
}

export function findNewsSeed(known = NEWS_SEED, max = 24): FoundNews {
  const refs = new Map<string, NewsRef | null>()
  let matchday = 0
  const refFor = (s: string): NewsRef | null => {
    if (!refs.has(s)) {
      try { refs.set(s, refOfSeed(s, REF_MATCHDAYS)) } catch { refs.set(s, null) }
    }
    return refs.get(s)!
  }
  const holds = (by: number) => (s: string): boolean => {
    const ref = refFor(s)
    if (!ref) return false
    const md = markedMatchday(ref)
    if (md === undefined || md > by) return false
    const both = [ref.friendly.report, ref.league[md - 1].report].filter((r): r is NewsReport => !!r)
    if (!(both.some((r) => r.off.length > 0) && both.some((r) => r.injuries.length > 0))) return false
    matchday = md
    return true
  }
  let seed: string
  try { seed = firstSeed('a marked match by matchday 5 with a sending-off and an injury', holds(5), known, max) }
  catch { seed = firstSeed('a marked match with a sending-off and an injury', holds(REF_MATCHDAYS), known, max) }
  return { seed, matchday }
}

/** the first seed whose fixed-lineup career of matchdays.spec.ts' first career stays at the user's club to the winter window (on
 *  e2e-1 the board sacks him after matchday 13). */
export function findFirstCareerSeed(known = 'e2e-2', max = MAX_SEEDS): string {
  return firstSeed('a fixed-lineup career kept at its club to the winter window', (s) => {
    const start = suggestedStart(s)
    const out = execFileSync('node', [LEAGUE, s, '0', String(start.clubId), String(start.coachId), start.firstName, '3', 'fixed', 'window'], { encoding: 'utf8', maxBuffer: 1 << 24 }).trim().split('\n').at(-1)!
    return (JSON.parse(out) as { kept?: boolean }).kept === true
  }, known, max)
}

/** UI-969's seed: the first whose matchday 1, followed and played short, has a clone's goal. */
export function findScorerSeed(known = SCORER_SEED, max = MAX_SEEDS): string {
  return firstSeed('a clone\'s goal in matchday 1 followed and played short', scorerMatch, known, max)
}

/** The seed that held when this was last run; another is found when it no longer does. */
export const OWN_GOAL_SEED = 'e2e-1'
/** UI-2503: the first seed whose league matches of the user hold an own goal (a goal with `og` true, or with `name === null`, how an
 *  own goal reads with no author kept) by matchday 6, else by matchday REF_MATCHDAYS; `matchday` is the first such. */
export function findOwnGoalSeed(known = OWN_GOAL_SEED, max = MAX_SEEDS): { seed: string; matchday: number; ref: NewsRef } {
  let found: { matchday: number; ref: NewsRef } | null = null
  const holds = (by: number) => (s: string): boolean => {
    let ref: NewsRef
    try { ref = refOfSeed(s, REF_MATCHDAYS) } catch { return false }
    const m = ref.league.find((x) => x.matchday <= by && x.report.goals.some((g) => g.og === true || g.name === null))
    if (!m) return false
    found = { matchday: m.matchday, ref }
    return true
  }
  let seed: string
  try { seed = firstSeed('an own goal in a league match by matchday 6', holds(6), known, max) }
  catch { seed = firstSeed('an own goal in a league match', holds(REF_MATCHDAYS), known, max) }
  const result = found as { matchday: number; ref: NewsRef } | null
  if (!result) throw new Error(`no own goal ref for ${seed}`)
  return { seed, ...result }
}
