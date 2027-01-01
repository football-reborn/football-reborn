// decodeRequest (runtime-design §11.4, DEC-13): one hand-written decoder per message type, run on every message before the
// engine sees it (T3). A message passes as a plain object with exactly its declared keys, `v` equal to PROTOCOL_VERSION, a
// kind and a type from closed lists, ids that are safe positive integers, amounts, minutes and indexes that are safe
// non-negative integers, members of the engine's unions and a seed of at most MAX_SEED_LENGTH characters. The engine still
// applies its own rules to what passes (§8.3).
import {
  ALMANAC_TEXT_MAX, DELEGATION_PARTS, FORMATION_IDS, LINEUP_POLICIES, ROLES, SLOTS, SQUAD_SORT_KEYS, WM34, WM124,
  type CloneId, type ClubId, type DelegationPart, type Lineup, type LineupPolicy, type MarketFilter, type Query, type SimulateTarget, type Tactics, type Takers, type TransferNews,
} from '@football-reborn/engine'

import { isRepoName } from './almanac-source.ts'
import {
  MAX_BENCH_SEASONS, MAX_CAREER_ID_LENGTH, MAX_FILE_NAME_LENGTH, MAX_FIRST_NAME_LENGTH, MAX_REDRAW_LEAGUES, MAX_REDRAWS, MAX_REPO_LENGTH, MAX_SEED_LENGTH, MAX_STARTERS,
  PROTOCOL_VERSION, type AlmanacChoice, type CommandBody, type ProtocolError, type Request, type SessionRequest,
} from './protocol.ts'

type Reason = 'version' | 'unknown-type' | 'shape' | 'invalid-field'
type Obj = Record<string, unknown>

class Refused extends Error {
  reason: Reason
  constructor(reason: Reason, what: string) {
    super(`${reason}: ${what}`)
    this.reason = reason
  }
}
const fail = (reason: Reason, what: string): never => { throw new Refused(reason, what) }

const isPlain = (x: unknown): x is Obj => {
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return false
  const proto = Object.getPrototypeOf(x)
  return proto === Object.prototype || proto === null
}
/** `x` as an object holding every required key and no key outside required and optional. */
function record(x: unknown, what: string, required: readonly string[], optional: readonly string[] = []): Obj {
  if (!isPlain(x)) return fail('shape', `${what} is not an object`)
  for (const k of required) if (!Object.hasOwn(x, k)) fail('shape', `${what} lacks ${k}`)
  for (const k of Object.keys(x)) if (!required.includes(k) && !optional.includes(k)) fail('shape', `${what} has an extra key ${k}`)
  return x
}

const idOf = (x: unknown, what: string): number => (Number.isSafeInteger(x) && (x as number) > 0 ? (x as number) : fail('invalid-field', what))
const countOf = (x: unknown, what: string): number => (Number.isSafeInteger(x) && (x as number) >= 0 ? (x as number) : fail('invalid-field', what))
/** WM-310: an asking price in k: a whole number, 0 at least (WM-99's range is the engine's). */
const boolOf = (x: unknown, what: string): boolean => (typeof x === 'boolean' ? x : fail('invalid-field', what))
const memberOf = <T>(list: readonly T[], x: unknown, what: string): T => (list.includes(x as T) ? (x as T) : fail('invalid-field', what))
/** WM-313: one of the four lineup policies. */
const policyOf = (x: unknown, what: string): LineupPolicy => memberOf(LINEUP_POLICIES, x, what)
/** `{ [key]: check(value) }` when the body holds the key, `{}` otherwise. */
const optional = <T>(b: Obj, key: string, check: (x: unknown, what: string) => T): Record<string, T> =>
  (b[key] === undefined ? {} : { [key]: check(b[key], key) })

const SIMULATE_TARGETS: readonly SimulateTarget[] = ['next-window', 'window-end', 'season-end', 'next-decision']
/** a named target, or a league matchday of the season (1…WM34.matchdays). */
function simulateTargetOf(x: unknown): SimulateTarget {
  if (!isPlain(x)) return memberOf(SIMULATE_TARGETS, x, 'target')
  const m = record(x, 'target', ['matchday']).matchday
  return { matchday: Number.isSafeInteger(m) && (m as number) >= 1 && (m as number) <= WM34.matchdays ? (m as number) : fail('invalid-field', 'target.matchday') }
}
/** WM-259: the parts left to the manager during a run: distinct known parts. */
function delegationPartsOf(x: unknown, what: string): DelegationPart[] {
  if (!Array.isArray(x)) fail('invalid-field', what)
  const parts = (x as unknown[]).map((p, i) => memberOf(DELEGATION_PARTS, p, `${what}.${i}`))
  if (new Set(parts).size !== parts.length) fail('invalid-field', what)
  return parts
}
const TRANSFER_WINDOWS: readonly TransferNews['window'][] = ['summer', 'winter', 'season', 'rollover']
const SLIDER_LEVELS = [1, 2, 3, 4, 5] as const
const TACTICS_KEYS: readonly (keyof Tactics)[] = ['tempo', 'width', 'pressing', 'lineHeight', 'passingStyle', 'mentality']

/** A body of `type` with no other key. */
const bare = <T extends string>(type: T) => (raw: unknown) => (record(raw, type, ['type']), { type })

/** A list of at most MAX_STARTERS clone ids; the engine reports a wrong count as a problem of its own. */
function idsOf(x: unknown, what: string): CloneId[] {
  if (!Array.isArray(x) || x.length > MAX_STARTERS) fail('invalid-field', what)
  return (x as unknown[]).map((c, i) => idOf(c, `${what}.${i}`) as CloneId)
}
/** a followed match's slots by place, each one of the 17 slots, at most MAX_STARTERS; the engine judges the count and the formation. */
function slotsOf(x: unknown, what: string) {
  if (!Array.isArray(x) || x.length > MAX_STARTERS) fail('invalid-field', what)
  return (x as unknown[]).map((s, i) => memberOf(SLOTS, s, `${what}.${i}`))
}
function lineupOf(x: unknown): Lineup {
  const l = record(x, 'lineup', ['formation', 'starters'], ['captains', 'bench'])
  return {
    formation: memberOf(FORMATION_IDS, l.formation, 'formation'),
    starters: idsOf(l.starters, 'starters'),
    ...(optional(l, 'captains', idsOf) as { captains?: CloneId[] }),   // WM-194
    ...(optional(l, 'bench', idsOf) as { bench?: CloneId[] }),   // WM-180
  }
}
/** WM-173: the three lists of takers. */
function takersOf(x: unknown): Takers {
  const t = record(x, 'takers', ['penalty', 'freeKick', 'corner'])
  return { penalty: idsOf(t.penalty, 'penalty'), freeKick: idsOf(t.freeKick, 'freeKick'), corner: idsOf(t.corner, 'corner') }
}
function tacticsOf(x: unknown): Tactics {
  const t = record(x, 'tactics', TACTICS_KEYS)
  return Object.fromEntries(TACTICS_KEYS.map((k) => [k, memberOf(SLIDER_LEVELS, t[k], k)])) as unknown as Tactics
}
function seedOf(x: unknown): string | null {
  if (x === null) return null
  return typeof x === 'string' && x.length > 0 && x.length <= MAX_SEED_LENGTH ? x : fail('invalid-field', 'seed')
}
/** a saved career's id as the store gives it, `career-<n>`. */
const careerIdOf = (x: unknown): string =>
  typeof x === 'string' && x.length <= MAX_CAREER_ID_LENGTH && /^career-[1-9][0-9]*$/.test(x) ? x : fail('invalid-field', 'careerId')
/** A seed the request names: a string of 1 to MAX_SEED_LENGTH characters. */
const seedTextOf = (x: unknown): string => seedOf(x) ?? fail('invalid-field', 'seed')
/** The user's manager's first name: a string of 1 to 20 characters; createCareer checks WM-233's letters. */
const firstNameOf = (x: unknown, what: string): string => {
  const n = typeof x === 'string' ? [...x].length : 0
  return n >= 1 && n <= MAX_FIRST_NAME_LENGTH ? (x as string) : fail('invalid-field', what)
}
/** each league's Redraws, at most MAX_REDRAW_LEAGUES counts of 0 to MAX_REDRAWS. */
function redrawsOf(x: unknown, what: string): number[] {
  if (!Array.isArray(x) || x.length > MAX_REDRAW_LEAGUES) fail('invalid-field', what)
  return (x as unknown[]).map((n, i) => (countOf(n, `${what}.${i}`) <= MAX_REDRAWS ? (n as number) : fail('invalid-field', `${what}.${i}`)))
}
/** WM-248: a world size, 2 to 4 distinct WM-124 areas in ascending order and whether the leagues keep their Liga Secunda. */
function sizeOf(x: unknown): { areas: number[]; secunda: boolean } {
  const z = record(x, 'size', ['areas', 'secunda'])
  const areas = z.areas
  if (!Array.isArray(areas) || areas.length < 2 || areas.length > WM124.leagues) return fail('invalid-field', 'size.areas')
  const list = (areas as unknown[]).map((a, i) => (Number.isSafeInteger(a) && (a as number) >= 0 && (a as number) < WM124.leagues ? (a as number) : fail('invalid-field', `size.areas.${i}`)))
  if (list.some((a, i) => i > 0 && a <= list[i - 1])) return fail('invalid-field', 'size.areas')
  return { areas: list, secunda: boolOf(z.secunda, 'size.secunda') }
}

/** a build's fingerprint, `sha256:<64 hex>`. */
const fingerprintOf = (x: unknown, what: string): string => (typeof x === 'string' && /^sha256:[0-9a-f]{64}$/.test(x) ? x : fail('invalid-field', what))
/** the almanac chosen: official, local, one kept from a file, or a GitHub repository `owner/name`, read at its latest published release. */
function almanacChoiceOf(x: unknown): AlmanacChoice {
  const kind = isPlain(x) ? x.kind : undefined
  if (kind === 'official' || kind === 'local') return { kind: record(x, 'almanac', ['kind']).kind as 'official' | 'local' }
  if (kind === 'file') return { kind, fingerprint: fingerprintOf(record(x, 'almanac', ['kind', 'fingerprint']).fingerprint, 'almanac.fingerprint') }
  const c = record(x, 'almanac', ['kind', 'repo'])
  if (c.kind !== 'github') fail('invalid-field', 'almanac.kind')
  const repo = typeof c.repo === 'string' && c.repo.length <= MAX_REPO_LENGTH && isRepoName(c.repo) ? c.repo : fail('invalid-field', 'almanac.repo')
  return { kind: 'github', repo }
}
/** An amount in thousands, a contract length or a minute: a safe non-negative integer (the engine applies WM-99's ranges). */
const amounts = (b: Obj) => ({ ...optional(b, 'feeK', countOf), ...optional(b, 'wageK', countOf), ...optional(b, 'years', countOf) })

type Decoders<U extends { type: string }> = { [T in U['type']]: (raw: unknown) => Extract<U, { type: T }> }

const SESSION: Decoders<SessionRequest> = {
  'pack-status': bare('pack-status'),
  'end-career': bare('end-career'),
  'world-sizes': (raw) => {
    const b = record(raw, 'world-sizes', ['type'], ['size'])
    return { type: 'world-sizes', ...optional(b, 'size', sizeOf) }
  },
  'use-size': (raw) => ({ type: 'use-size', size: sizeOf(record(raw, 'use-size', ['type', 'size']).size) }),
  'list-careers': bare('list-careers'),
  'to-start': bare('to-start'),
  save: bare('save'),
  'resume-career': (raw) => {
    const b = record(raw, 'resume-career', ['type', 'careerId'], ['download'])
    return { type: 'resume-career', careerId: careerIdOf(b.careerId), ...optional(b, 'download', boolOf) }
  },
  'delete-career': (raw) => ({ type: 'delete-career', careerId: careerIdOf(record(raw, 'delete-career', ['type', 'careerId']).careerId) }),
  // the export and import requests; check-import's bytes are a non-empty Uint8Array, its size judged by the host (save/oversized)
  'export-career': (raw) => ({ type: 'export-career', careerId: careerIdOf(record(raw, 'export-career', ['type', 'careerId']).careerId) }),
  'check-import': (raw) => {
    const b = record(raw, 'check-import', ['type', 'bytes'])
    return { type: 'check-import', bytes: b.bytes instanceof Uint8Array && b.bytes.length >= 1 ? b.bytes : fail('invalid-field', 'bytes') }
  },
  'import-career': bare('import-career'),
  'drop-import': bare('drop-import'),
  'new-career': (raw) => {
    // WM-233: a career always has a manager; with `league` it plays the four-league world, without it the 20-club fixture
    const b = record(raw, 'new-career', ['type', 'clubId', 'seed', 'coachId'], ['firstName', 'league', 'redraws'])
    return {
      type: 'new-career', clubId: idOf(b.clubId, 'clubId'), seed: seedOf(b.seed), coachId: idOf(b.coachId, 'coachId'),
      ...optional(b, 'firstName', firstNameOf), ...optional(b, 'league', countOf), ...optional(b, 'redraws', redrawsOf),
    }
  },
  coaches: (raw) => {
    const b = record(raw, 'coaches', ['type', 'seed'])
    return { type: 'coaches', seed: seedTextOf(b.seed) }
  },
  'manager-name': (raw) => {
    const b = record(raw, 'manager-name', ['type', 'seed', 'coachId', 'n'])
    return { type: 'manager-name', seed: seedTextOf(b.seed), coachId: idOf(b.coachId, 'coachId'), n: countOf(b.n, 'n') }
  },
  'world-draw': (raw) => {
    const b = record(raw, 'world-draw', ['type', 'seed'], ['redraws'])
    return { type: 'world-draw', seed: seedTextOf(b.seed), ...optional(b, 'redraws', redrawsOf) }
  },
  bench: (raw) => {
    const b = record(raw, 'bench', ['type', 'seed', 'seasons'])
    const seasons = countOf(b.seasons, 'seasons')
    return { type: 'bench', seed: seedTextOf(b.seed), seasons: seasons >= 1 && seasons <= MAX_BENCH_SEASONS ? seasons : fail('invalid-field', 'seasons') }
  },
  'legend-career': (raw) => ({ type: 'legend-career', dnaId: idOf(record(raw, 'legend-career', ['type', 'dnaId']).dnaId, 'dnaId') }),
  'almanac-list': bare('almanac-list'),
  'almanac-officials': bare('almanac-officials'),
  // the file's size and what it holds are judged by the host
  'open-almanac': (raw) => {
    const b = record(raw, 'open-almanac', ['type', 'file', 'name'])
    return {
      type: 'open-almanac', file: b.file instanceof Blob ? b.file : fail('invalid-field', 'file'),
      name: typeof b.name === 'string' && b.name.length <= MAX_FILE_NAME_LENGTH ? b.name : fail('invalid-field', 'name'),
    }
  },
  'almanac-files': bare('almanac-files'),
  'remove-almanac': (raw) => ({ type: 'remove-almanac', fingerprint: fingerprintOf(record(raw, 'remove-almanac', ['type', 'fingerprint']).fingerprint, 'fingerprint') }),
  'use-almanac': (raw) => ({ type: 'use-almanac', almanac: almanacChoiceOf(record(raw, 'use-almanac', ['type', 'almanac']).almanac) }),
  'simulate-to': (raw) => {
    const b = record(raw, 'simulate-to', ['type', 'target'], ['parts', 'talks', 'policy'])
    return { type: 'simulate-to', target: simulateTargetOf(b.target), ...optional(b, 'parts', delegationPartsOf), ...optional(b, 'talks', boolOf), ...optional(b, 'policy', policyOf) }
  },
}

const withClone = <T extends string>(type: T) => (raw: unknown) => {
  const b = record(raw, type, ['type', 'cloneId'])
  return { type, cloneId: idOf(b.cloneId, 'cloneId') as CloneId }
}
const withOffer = <T extends string>(type: T) => (raw: unknown) => {
  const b = record(raw, type, ['type', 'offerId'])
  return { type, offerId: idOf(b.offerId, 'offerId') }
}
const withNegotiation = <T extends string>(type: T) => (raw: unknown) => {
  const b = record(raw, type, ['type', 'negotiationId'])
  return { type, negotiationId: idOf(b.negotiationId, 'negotiationId') }
}

const COMMANDS: Decoders<CommandBody> = {
  'draft-pick': withClone('draft-pick'),
  'auto-draft-pick': bare('auto-draft-pick'),
  'auto-complete-draft': bare('auto-complete-draft'),
  'redraw-squad': bare('redraw-squad'),
  'set-lineup': (raw) => ({ type: 'set-lineup', lineup: lineupOf(record(raw, 'set-lineup', ['type', 'lineup']).lineup) }),
  'set-formation': (raw) => ({ type: 'set-formation', formation: memberOf(FORMATION_IDS, record(raw, 'set-formation', ['type', 'formation']).formation, 'formation') }),
  'auto-pick-lineup': (raw) => {
    const b = record(raw, 'auto-pick-lineup', ['type', 'rotation'], ['policy'])   // WM-313: an optional policy decides
    return { type: 'auto-pick-lineup', rotation: boolOf(b.rotation, 'rotation'), ...optional(b, 'policy', policyOf) }
  },
  'set-tactics': (raw) => ({ type: 'set-tactics', tactics: tacticsOf(record(raw, 'set-tactics', ['type', 'tactics']).tactics) }),
  'play-matchday': bare('play-matchday'),
  'play-cup-day': bare('play-cup-day'),
  'advance-window-day': bare('advance-window-day'),
  'play-friendly': bare('play-friendly'),
  'continue': bare('continue'),
  'draft-youth': withClone('draft-youth'),
  'auto-draft-youth': bare('auto-draft-youth'),
  'accept-offer': withOffer('accept-offer'),
  'decline-offer': withOffer('decline-offer'),
  'release-clone': withClone('release-clone'),
  'end-loan': withClone('end-loan'),   // WM-270, WM-87
  'set-listed': (raw) => {   // the user's transfer list; WM-310: the optional asking price
    const b = record(raw, 'set-listed', ['type', 'cloneId', 'listed'], ['askingK'])
    return {
      type: 'set-listed', cloneId: idOf(b.cloneId, 'cloneId') as CloneId, listed: boolOf(b.listed, 'listed'),
      ...optional(b, 'askingK', countOf) as { askingK?: number },
    }
  },
  'set-loan-listed': (raw) => {   // WM-274: the user's loan list
    const b = record(raw, 'set-loan-listed', ['type', 'cloneId', 'listed'])
    return { type: 'set-loan-listed', cloneId: idOf(b.cloneId, 'cloneId') as CloneId, listed: boolOf(b.listed, 'listed') }
  },
  'set-not-for-sale': (raw) => {   // WM-95: the user's Not for sale mark
    const b = record(raw, 'set-not-for-sale', ['type', 'cloneId', 'marked'])
    return { type: 'set-not-for-sale', cloneId: idOf(b.cloneId, 'cloneId') as CloneId, marked: boolOf(b.marked, 'marked') }
  },
  'open-negotiation': (raw) => {
    const b = record(raw, 'open-negotiation', ['type', 'cloneId'], ['feeK', 'wageK', 'years', 'preContract', 'loanShare'])   // a pre-contract (WM-253); a loan (WM-271)
    return { type: 'open-negotiation', cloneId: idOf(b.cloneId, 'cloneId') as CloneId, ...amounts(b), ...optional(b, 'preContract', boolOf), ...optional(b, 'loanShare', countOf) }
  },
  'counter': (raw) => {
    const b = record(raw, 'counter', ['type', 'negotiationId'], ['feeK', 'wageK', 'years', 'loanShare'])
    return { type: 'counter', negotiationId: idOf(b.negotiationId, 'negotiationId'), ...amounts(b), ...optional(b, 'loanShare', countOf) }
  },
  'accept': (raw) => {
    const b = record(raw, 'accept', ['type', 'negotiationId'], ['wait'])
    return { type: 'accept', negotiationId: idOf(b.negotiationId, 'negotiationId'), ...optional(b, 'wait', boolOf) }
  },
  'walk-away': withNegotiation('walk-away'),
  'settle-purchases': (raw) => {
    const b = record(raw, 'settle-purchases', ['type', 'buy', 'wait'])
    const ids = (x: unknown, what: string): number[] => {
      if (!Array.isArray(x)) fail('invalid-field', what)
      return (x as unknown[]).map((id, i) => idOf(id, `${what}.${i}`))
    }
    return { type: 'settle-purchases', buy: ids(b.buy, 'buy'), wait: ids(b.wait, 'wait') }
  },
  'answer-wait': (raw) => {
    const b = record(raw, 'answer-wait', ['type', 'negotiationId', 'yes'])
    return { type: 'answer-wait', negotiationId: idOf(b.negotiationId, 'negotiationId'), yes: boolOf(b.yes, 'yes') }
  },
  'choose-coach': (raw) => {   // WM-233: the next manager after the user's retired
    const b = record(raw, 'choose-coach', ['type', 'coachId'], ['firstName'])
    return { type: 'choose-coach', coachId: idOf(b.coachId, 'coachId'), ...optional(b, 'firstName', firstNameOf) }
  },
  'open-match': bare('open-match'),
  'advance-match': (raw) => ({ type: 'advance-match', toMinute: countOf(record(raw, 'advance-match', ['type', 'toMinute']).toMinute, 'toMinute') }),
  'stop-match': bare('stop-match'),
  'substitute': (raw) => {
    const b = record(raw, 'substitute', ['type', 'outId', 'inId'])
    return { type: 'substitute', outId: idOf(b.outId, 'outId') as CloneId, inId: b.inId === null ? null : idOf(b.inId, 'inId') as CloneId }   // null: play short
  },
  'withdraw-substitution': (raw) => {   // at a stop, a called change taken back
    const b = record(raw, 'withdraw-substitution', ['type', 'inId'])
    return { type: 'withdraw-substitution', inId: idOf(b.inId, 'inId') as CloneId }
  },
  'take-back-change': (raw) => {   // at a stop, a change made at once there taken back
    const b = record(raw, 'take-back-change', ['type', 'cloneId'])
    return { type: 'take-back-change', cloneId: idOf(b.cloneId, 'cloneId') as CloneId }
  },
  'set-match-lineup': (raw) => {   // at a stop, the formation and, optionally, each place's slot
    const b = record(raw, 'set-match-lineup', ['type', 'formation'], ['slots'])
    return { type: 'set-match-lineup', formation: memberOf(FORMATION_IDS, b.formation, 'formation'), ...optional(b, 'slots', slotsOf) }
  },
  'finish-match': bare('finish-match'),
  'finish-half': bare('finish-half'),
  'watch-friendly': (raw) => ({ type: 'watch-friendly', index: countOf(record(raw, 'watch-friendly', ['type', 'index']).index, 'index') }),
  'set-takers': (raw) => ({ type: 'set-takers', takers: takersOf(record(raw, 'set-takers', ['type', 'takers']).takers) }),
  'sign-emergency': withClone('sign-emergency'),
  'auto-sign-emergency': bare('auto-sign-emergency'),
  'choose-forced-sale': withClone('choose-forced-sale'),   // WM-241
  'delegate': (raw) => {   // WM-257: a part of the club left to the user's manager, or taken back; WM-313: the lineup policy
    const b = record(raw, 'delegate', ['type', 'part', 'on'], ['policy'])
    return { type: 'delegate', part: memberOf(DELEGATION_PARTS, b.part, 'part'), on: boolOf(b.on, 'on'), ...optional(b, 'policy', policyOf) }
  },
}

const division = (b: Obj) => optional(b, 'division', countOf)
function marketFilterOf(x: unknown): MarketFilter {
  const f = record(x, 'filter', [], ['role', 'position', 'minAge', 'maxAge', 'clubId', 'listedOnly', 'freeAgents', 'maxValueK', 'maxWageK'])
  return {
    ...optional(f, 'role', (v, w) => memberOf(ROLES, v, w)), ...optional(f, 'position', (v, w) => memberOf(SLOTS, v, w)),
    ...optional(f, 'minAge', countOf), ...optional(f, 'maxAge', countOf), ...optional(f, 'clubId', (v, w) => (v === null ? null : idOf(v, w) as ClubId)),
    ...optional(f, 'listedOnly', boolOf), ...optional(f, 'freeAgents', boolOf), ...optional(f, 'maxValueK', countOf), ...optional(f, 'maxWageK', countOf),
  } as MarketFilter
}
const searchTextOf = (x: unknown): string => (typeof x === 'string' && x.length <= ALMANAC_TEXT_MAX ? x : fail('invalid-field', 'text'))
/** a DNA code, three capital letters (DEC-38). */
const codeOf = (x: unknown): string => (typeof x === 'string' && /^[A-Z]{3}$/.test(x) ? x : fail('invalid-field', 'code'))

function cupOf(x: unknown): Extract<Query, { type: 'cup' }>['cup'] {
  if (isPlain(x) && x.kind === 'league') return { kind: 'league', league: countOf(record(x, 'cup', ['kind', 'league']).league, 'league') }
  if (isPlain(x) && x.kind === 'continental') return { kind: 'continental', cup: memberOf([0, 1] as const, record(x, 'cup', ['kind', 'cup']).cup, 'cup') }
  return fail('invalid-field', 'cup')
}

const QUERIES: Decoders<Query> = {
  'clubs': bare('clubs'),
  'draft': bare('draft'),
  'draft-picks': bare('draft-picks'),
  'career': bare('career'),
  'squad': (raw) => {
    const b = record(raw, 'squad', ['type', 'clubId'], ['sort', 'filter'])
    return {
      type: 'squad', clubId: idOf(b.clubId, 'clubId') as ClubId,
      ...optional(b, 'sort', (x) => {
        const s = record(x, 'sort', ['key', 'dir'])
        return { key: memberOf(SQUAD_SORT_KEYS, s.key, 'sort.key'), dir: memberOf(['asc', 'desc'] as const, s.dir, 'sort.dir') }
      }),
      ...optional(b, 'filter', (x) => {
        const f = record(x, 'filter', [], ['role', 'position'])
        return { ...optional(f, 'role', (v, w) => memberOf(ROLES, v, w)), ...optional(f, 'position', (v, w) => memberOf(SLOTS, v, w)) }
      }),
    }
  },
  'clone': (raw) => ({ type: 'clone', cloneId: idOf(record(raw, 'clone', ['type', 'cloneId']).cloneId, 'cloneId') as CloneId }),
  // with a lineup, the view of that lineup unsaved
  'lineup': (raw) => ({ type: 'lineup', ...optional(record(raw, 'lineup', ['type'], ['lineup']), 'lineup', lineupOf) }),
  'probable-lineup': (raw) => ({ type: 'probable-lineup', clubId: idOf(record(raw, 'probable-lineup', ['type', 'clubId']).clubId, 'clubId') as ClubId }),
  'club-kits': (raw) => ({ type: 'club-kits', clubId: idOf(record(raw, 'club-kits', ['type', 'clubId']).clubId, 'clubId') as ClubId }),
  'friendlies': (raw) => ({ type: 'friendlies', clubId: idOf(record(raw, 'friendlies', ['type', 'clubId']).clubId, 'clubId') as ClubId }),
  'slot-candidates': (raw) => {
    const b = record(raw, 'slot-candidates', ['type', 'slotIndex'], ['formation'])
    return { type: 'slot-candidates', slotIndex: countOf(b.slotIndex, 'slotIndex'), ...optional(b, 'formation', (v, w) => memberOf(FORMATION_IDS, v, w)) }
  },
  'standings': (raw) => ({ type: 'standings', ...division(record(raw, 'standings', ['type'], ['division'])) }),
  'fixtures': (raw) => {
    const b = record(raw, 'fixtures', ['type'], ['matchday', 'division'])
    return { type: 'fixtures', ...optional(b, 'matchday', idOf), ...division(b) }
  },
  'scorers': (raw) => ({ type: 'scorers', ...division(record(raw, 'scorers', ['type'], ['division'])) }),
  'matchday-result': (raw) => {
    const b = record(raw, 'matchday-result', ['type', 'matchday'], ['division'])
    return { type: 'matchday-result', matchday: idOf(b.matchday, 'matchday'), ...division(b) }
  },
  'cup-day-result': (raw) => ({ type: 'cup-day-result', date: idOf(record(raw, 'cup-day-result', ['type', 'date']).date, 'date') }),
  // a played league fixture or cup match, by its league and fixture index or by its cup, date and two clubs
  'match-result': (raw) => {
    if (isPlain(raw) && Object.hasOwn(raw, 'cup')) {
      const b = record(raw, 'match-result', ['type', 'cup', 'date', 'homeId', 'awayId'])
      return { type: 'match-result', cup: cupOf(b.cup), date: idOf(b.date, 'date'), homeId: idOf(b.homeId, 'homeId') as ClubId, awayId: idOf(b.awayId, 'awayId') as ClubId }
    }
    const b = record(raw, 'match-result', ['type', 'division', 'index'])
    return { type: 'match-result', division: countOf(b.division, 'division'), index: countOf(b.index, 'index') }
  },
  'friendly-result': (raw) => ({ type: 'friendly-result', day: idOf(record(raw, 'friendly-result', ['type', 'day']).day, 'day') }),
  'market': (raw) => ({ type: 'market', filter: marketFilterOf(record(raw, 'market', ['type', 'filter']).filter) }),
  'negotiations': bare('negotiations'),
  'transfers': (raw) => {
    const b = record(raw, 'transfers', ['type'], ['window', 'season', 'clubId'])
    return {
      type: 'transfers', ...optional(b, 'window', (v, w) => memberOf(TRANSFER_WINDOWS, v, w)), ...optional(b, 'season', idOf),
      ...(optional(b, 'clubId', idOf) as { clubId?: ClubId }),
    }
  },
  'loans': bare('loans'),   // WM-270, WM-275
  'loan-standing': (raw) => ({ type: 'loan-standing', cloneId: idOf(record(raw, 'loan-standing', ['type', 'cloneId']).cloneId, 'cloneId') }),   // WM-274, WM-275
  'finances': (raw) => ({ type: 'finances', ...(optional(record(raw, 'finances', ['type'], ['clubId']), 'clubId', idOf) as { clubId?: ClubId }) }),
  'contracts': bare('contracts'),
  'season-summary': (raw) => ({ type: 'season-summary', ...division(record(raw, 'season-summary', ['type'], ['division'])) }),
  'retirements': bare('retirements'),
  'youth-draft': bare('youth-draft'),
  'history': bare('history'),
  'user-seasons': bare('user-seasons'),
  'honours': (raw) => ({ type: 'honours', competition: countOf(record(raw, 'honours', ['type', 'competition']).competition, 'competition') }),
  'honours-table': (raw) => {
    const b = record(raw, 'honours-table', ['type', 'season', 'division'])
    return { type: 'honours-table', season: idOf(b.season, 'season'), division: countOf(b.division, 'division') }
  },
  'newspaper': bare('newspaper'),
  'newspaper-archive': bare('newspaper-archive'),
  'newspaper-issue': (raw) => {
    const b = record(raw, 'newspaper-issue', ['type', 'season', 'tag'])
    const tag = typeof b.tag === 'string' && /^(d0|r|[swm][0-9]{1,2})$/.test(b.tag) ? b.tag : fail('invalid-field', 'tag')
    return { type: 'newspaper-issue', season: idOf(b.season, 'season'), tag }
  },
  'cup': (raw) => ({ type: 'cup', cup: cupOf(record(raw, 'cup', ['type', 'cup']).cup) }),
  // the open followed match, its events from an index of its record
  'match-state': (raw) => {
    const b = record(raw, 'match-state', ['type'], ['from', 'ended'])
    return { type: 'match-state', ...optional(b, 'from', countOf), ...optional(b, 'ended', boolOf) }
  },
  // a match's report, by its competition and its fixture
  'match-record': (raw) => {
    const b = record(raw, 'match-record', ['type', 'competition', 'fixture'])
    return { type: 'match-record', competition: countOf(b.competition, 'competition'), fixture: countOf(b.fixture, 'fixture') }
  },
  // the Almanacs; a search text of at most ALMANAC_TEXT_MAX characters
  'legends': (raw) => {
    const b = record(raw, 'legends', ['type', 'text', 'who'])
    return { type: 'legends', text: searchTextOf(b.text), who: memberOf(['players', 'coaches'] as const, b.who, 'who') }
  },
  'legend': (raw) => ({ type: 'legend', dnaId: idOf(record(raw, 'legend', ['type', 'dnaId']).dnaId, 'dnaId') }),
  'world-almanac': (raw) => ({ type: 'world-almanac', text: searchTextOf(record(raw, 'world-almanac', ['type', 'text']).text) }),
  'retired-clone': (raw) => ({ type: 'retired-clone', cloneId: idOf(record(raw, 'retired-clone', ['type', 'cloneId']).cloneId, 'cloneId') as CloneId }),
  'coach-almanac': (raw) => ({ type: 'coach-almanac', text: searchTextOf(record(raw, 'coach-almanac', ['type', 'text']).text) }),
  'retired-coach': (raw) => ({ type: 'retired-coach', record: countOf(record(raw, 'retired-coach', ['type', 'record']).record, 'record') }),
  managers: (raw) => (record(raw, 'managers', ['type']), { type: 'managers' }),
  'manager-card': (raw) => ({ type: 'manager-card', clubId: idOf(record(raw, 'manager-card', ['type', 'clubId']).clubId, 'clubId') as ClubId }),
  'manager-record': (raw) => ({ type: 'manager-record', clubId: idOf(record(raw, 'manager-record', ['type', 'clubId']).clubId, 'clubId') as ClubId }),
  'referee-card': (raw) => ({ type: 'referee-card', code: codeOf(record(raw, 'referee-card', ['type', 'code']).code) }),
  // WM-233: page 150 in a career, and the first names offered for the next manager
  'pack-coaches': bare('pack-coaches'),
  'next-manager-name': (raw) => {
    const b = record(raw, 'next-manager-name', ['type', 'coachId', 'n'])
    return { type: 'next-manager-name', coachId: idOf(b.coachId, 'coachId'), n: countOf(b.n, 'n') }
  },
}

const BODIES = { session: SESSION, command: COMMANDS, query: QUERIES } as const
/** Every message type the decoder takes, by kind. */
export const MESSAGE_TYPES = { session: Object.keys(SESSION), command: Object.keys(COMMANDS), query: Object.keys(QUERIES) }

/** The message as a Request, or the `protocol` error naming why it was refused. */
export function decodeRequest(raw: unknown): Request | ProtocolError {
  try {
    if (!isPlain(raw)) return fail('shape', 'message is not an object')
    if (raw.v !== PROTOCOL_VERSION) return fail('version', `v ${String(raw.v)}`)
    if (raw.kind === 'cancel') return { v: 1, id: idOf(record(raw, 'message', ['v', 'id', 'kind']).id, 'id'), kind: 'cancel' }
    if (raw.kind !== 'session' && raw.kind !== 'command' && raw.kind !== 'query') return fail('unknown-type', `kind ${String(raw.kind)}`)
    const m = record(raw, 'message', ['v', 'id', 'kind', 'body'])
    const id = idOf(m.id, 'id')
    const decoders: Record<string, (b: unknown) => unknown> = BODIES[raw.kind]
    if (!isPlain(m.body)) return fail('shape', 'body is not an object')
    const type = m.body.type
    if (typeof type !== 'string' || !Object.hasOwn(decoders, type)) return fail('unknown-type', `type ${String(type)}`)
    return { v: 1, id, kind: raw.kind, body: decoders[type](m.body) } as Request
  } catch (e) {
    if (e instanceof Refused) return { code: 'protocol', reason: e.reason }
    throw e
  }
}

/** The id to answer a message with: its own when it is a safe positive integer, so the client can settle it; 0 otherwise. */
export const requestIdOf = (raw: unknown): number =>
  isPlain(raw) && Number.isSafeInteger(raw.id) && (raw.id as number) > 0 ? (raw.id as number) : 0
