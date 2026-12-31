/// <reference path="../vite-env.d.ts" />
// the game counts how many devices play, without an identifier leaving the device. The device keeps the days it opened and the
// careers and seasons played under one localStorage key (fr-count), and sends what it has not sent yet to the website's count
// address: each day says whether it is the device's first, first of its Monday week and first of its month. Nothing is counted or
// sent until the player accepts analytics; the choice is the fr-consent cookie of the shared domain (COOKIE_DOMAIN) and its subdomains, and
// localStorage fr-notice everywhere else; a stored fr-count with off true from before reads as declined. Only the online web build
// on its own origin and the app build on its own origin count; tests, previews and local builds store only the player's choice.
// Pure helpers, so Node's tests run them.
import { CONSENT_COOKIE, CONSENT_COOKIE_ATTRS, GAME_VERSION, NOTICE_KEY } from './publisher.ts'
import { PLAY_ORIGIN, SETTINGS } from './settings.ts'
import { appFile, type AppFile } from './shell.ts'
import { getLang, type Lang } from '../i18n/lang.ts'
import { APP, ONLINE } from '../worker/release.ts'

export const COUNT_URL = SETTINGS.countUrl
export const COUNT_KEY = 'fr-count'
/** the device's season numbers reported once each. */
export const PLAYED_MARKS: readonly number[] = [1, 2, 3, 5, 10, 20, 50]

const WEB_ORIGIN = PLAY_ORIGIN
const APP_ORIGIN = 'https://localhost'
const DESKTOP_ORIGIN = 'app://game'
const COUNT_TIMEOUT_MS = 5000
const MAX_DAYS = 31
const MAX_CAREERS = 50
const MAX_SEASONS = 200
const MAX_SEASONS_EVER = 100000
const MAX_MINUTES = 1440
const MAX_ERRORS = 50
const MAX_HIDDEN_SENDS = 3
const HIDDEN_MINUTES = 10
const ACTIVE_MS = 2 * 60_000
/** a match is watched without touching the screen, but one left open does not count for ever. */
const MATCH_ACTIVE_MS = 15 * 60_000
const MINUTE_MS = 60_000

/** the community bank repositories whose kind has its own count row; every other repository counts as `other`. */
export const BANK_REPOS = {
  legends: 'bartolomeo-roberti/all-time-legends',
  serieB: ['bartolomeo-roberti/italian-serie-b', 'bartolomeo-roberti/serie-b-almanac'],
} as const

export type CountStep = 'intro' | 'career' | 'draft' | 'match' | 'watch' | 'season'
export type Action = 'career' | 'draft' | 'match' | 'watch' | 'season'
export type Window = 'day' | 'week' | 'month' | 'ever'
export type BackBand = 1 | 7 | 30
export type DeviceKind = 'phone' | 'tablet' | 'computer'
export type BankKind = 'none' | 'official' | 'legends' | 'serie-b' | 'other'
export type CountLang = Lang
export type BankSourceKind = 'official' | 'github' | 'local' | 'file'

export interface CountUse {
  lang: CountLang
  device: DeviceKind
  bank: BankKind
}

export interface DayCount {
  day: string
  open: boolean
  new: boolean
  week: boolean
  month: boolean
  careers: number
  seasons: number
  played?: number[]
  steps?: CountStep[]
  back?: BackBand[]
  since?: number
  minutes?: number
  errors?: number
  /** the windows this day marked for each action. */
  did?: Partial<Record<Action, Window[]>>
}

export interface CountState {
  off?: true
  last?: string
  days: DayCount[]
  /** the device's first day, set only when opened finds the device new. */
  first?: string
  /** the seasons ever completed on this device. */
  seasonsEver?: number
  /** the steps already counted on this device. */
  steps?: CountStep[]
  /** the return bands already counted on this device. */
  back?: BackBand[]
  /** the kind of the last bank a career was opened on. */
  bank?: BankKind
  /** hidden-page sends made today, at most MAX_HIDDEN_SENDS. */
  hidden?: { day: string; n: number }
  /** the last local day each action was marked. */
  did?: Partial<Record<Action, string>>
}

export type CountKind = 'careers' | 'seasons'
export type CountApp = 'web' | 'android' | 'windows' | 'linux'
/** the player's choice on this device. */
export type Consent = 'accepted' | 'declined'

export interface CountReport {
  app: CountApp
  version: string
  use: CountUse
  days: DayCount[]
}

export interface CountEnv {
  origin: string
  online: boolean
  app: boolean
  /** the app's file kind: android, windows, deb or appimage; null in the web build. */
  file: AppFile | null
}

/** the browser's cookie, through the same dependency seam as storage so Node's tests can fake it. */
export interface ConsentCookie {
  get(name: string): string | null
  set(name: string, value: string, attrs: string): void
}

export interface CountDeps {
  env?: Partial<CountEnv>
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
  fetch?: typeof fetch
  now?: Date
  /** the page's hostname, or the fake one a test names. */
  hostname?: string
  /** the language in force; absent reads the game's language store. */
  lang?: CountLang
  /** the cookie getter/setter of the website's domain; absent outside a browser. */
  cookie?: ConsentCookie
  document?: {
    addEventListener?: (type: string, fn: (e?: unknown) => void) => void
    visibilityState?: string
    hidden?: boolean
  }
  window?: {
    addEventListener?: (type: string, fn: (e?: unknown) => void) => void
    innerWidth?: number
    innerHeight?: number
    screen?: { width?: number; height?: number }
    matchMedia?: (query: string) => { matches: boolean }
    setInterval?: (fn: () => void, ms: number) => number
    clearInterval?: (id: number) => void
  }
  screen?: { width?: number; height?: number }
  matchMedia?: (query: string) => { matches: boolean }
  /** true while a match is running on the screen; absent is false. */
  matchRunning?: () => boolean
  setInterval?: (fn: () => void, ms: number) => number
  clearInterval?: (id: number) => void
  /** monotonic milliseconds for the activity timer; Date.now by default. */
  clock?: () => number
}

/** a local calendar day, YYYY-MM-DD, never UTC. */
export function localDay(date: Date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** The day's number of calendar days since 1970-01-01, or null for anything but a real YYYY-MM-DD day. */
function dayNumber(day: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day)
  if (!m) return null
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3])
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null
  const t = Date.UTC(y, mo - 1, d)
  const dt = new Date(t)
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null
  return Math.floor(t / 86_400_000)
}

/** The day number of the Monday that starts `n`'s week. */
function mondayOf(n: number): number {
  const weekday = new Date(n * 86_400_000).getUTCDay()
  return n - ((weekday + 6) % 7)
}

function trimDays(days: DayCount[], todayNum: number): DayCount[] {
  const cutoff = todayNum - (MAX_DAYS - 1)
  const kept = days
    .filter((d) => { const n = dayNumber(d.day); return n !== null && n >= cutoff })
    .sort((a, b) => (dayNumber(a.day) ?? 0) - (dayNumber(b.day) ?? 0))
  return kept.length > MAX_DAYS ? kept.slice(kept.length - MAX_DAYS) : kept
}

const STEPS: readonly CountStep[] = ['intro', 'career', 'draft', 'match', 'watch', 'season']
const ACTIONS: readonly Action[] = ['career', 'draft', 'match', 'watch', 'season']
const WINDOWS: readonly Window[] = ['day', 'week', 'month', 'ever']
const BACK_BANDS: readonly BackBand[] = [1, 7, 30]
const BANKS: readonly BankKind[] = ['none', 'official', 'legends', 'serie-b', 'other']

const emptyDay = (day: string): DayCount => ({ day, open: false, new: false, week: false, month: false, careers: 0, seasons: 0 })

const bandOf = (since: number): BackBand | null =>
  since >= 1 && since <= 6 ? 1 : since >= 7 && since <= 29 ? 7 : since >= 30 && since <= 90 ? 30 : null

/** the state after the game opened on `today`. `known` is a device that had already closed the notice before counts. */
export function opened(state: CountState, today: string, known: boolean): CountState {
  if (state.off) return state
  const t = dayNumber(today)
  if (t === null) return state
  const lastNum = state.last !== undefined ? dayNumber(state.last) : null
  if (state.last !== undefined && lastNum !== null) {
    if (lastNum > t) return state   // the clock moved back
    if (lastNum === t) return state
  }
  const hasLast = lastNum !== null
  const isNew = !hasLast && !known
  const week = !hasLast || mondayOf(lastNum) !== mondayOf(t)
  const month = !hasLast || state.last!.slice(0, 7) !== today.slice(0, 7)
  const days = state.days.map((d) => ({ ...d }))
  let entry = days.find((d) => d.day === today)
  if (entry) {
    entry.open = true
    entry.new = entry.new || isNew
    entry.week = entry.week || week
    entry.month = entry.month || month
  } else {
    entry = { ...emptyDay(today), open: true, new: isNew, week, month }
    days.push(entry)
  }
  let first = state.first
  if (isNew && first === undefined) first = today
  let back = state.back
  if (first !== undefined) {
    const firstNum = dayNumber(first)
    if (firstNum !== null) {
      const since = t - firstNum
      const band = bandOf(since)
      if (band !== null && !(back ?? []).includes(band)) {
        back = [...(back ?? []), band]
        const held = entry.back ? [...entry.back] : []
        if (!held.includes(band)) held.push(band)
        entry.back = held
        entry.since = since
      }
    }
  }
  const next: CountState = { ...state, last: today, days: trimDays(days, t) }
  if (first !== undefined) next.first = first
  if (back !== undefined) next.back = back
  return next
}

/** adds one career or season played on `today`, creating the day with open false when it has none; caps and 31 days. */
export function counted(state: CountState, today: string, kind: CountKind): CountState {
  if (state.off) return state
  const t = dayNumber(today)
  if (t === null) return state
  const days = state.days.map((d) => ({ ...d }))
  let entry = days.find((d) => d.day === today)
  if (!entry) {
    entry = emptyDay(today)
    days.push(entry)
  }
  let seasonsEver = state.seasonsEver
  if (kind === 'careers') entry.careers = Math.min(MAX_CAREERS, entry.careers + 1)
  else {
    entry.seasons = Math.min(MAX_SEASONS, entry.seasons + 1)
    const ever = Math.min(MAX_SEASONS_EVER, (seasonsEver ?? 0) + 1)
    seasonsEver = ever
    if (PLAYED_MARKS.includes(ever)) {
      const played = entry.played ? [...entry.played] : []
      if (!played.includes(ever)) played.push(ever)
      entry.played = played
    }
  }
  const next: CountState = { ...state, days: trimDays(days, t) }
  if (seasonsEver !== undefined) next.seasonsEver = seasonsEver
  return next
}

/** marks an action on `today`: its day, plus the week and month when the last mark was in another Monday week or month, and ever
 *  the first time. Does not need `first`, so devices known before also count. */
export function acted(state: CountState, today: string, action: Action): CountState {
  if (state.off) return state
  const t = dayNumber(today)
  if (t === null) return state
  const last = state.did?.[action]
  const lastNum = last !== undefined ? dayNumber(last) : null
  if (lastNum !== null && lastNum >= t) return state
  const absent = last === undefined || lastNum === null
  const windows: Window[] = ['day']
  if (absent || (lastNum !== null && mondayOf(lastNum) !== mondayOf(t))) windows.push('week')
  if (absent || last!.slice(0, 7) !== today.slice(0, 7)) windows.push('month')
  if (absent) windows.push('ever')
  const days = state.days.map((d) => ({ ...d }))
  let entry = days.find((d) => d.day === today)
  if (!entry) {
    entry = emptyDay(today)
    days.push(entry)
  }
  const held = entry.did?.[action] ?? []
  const merged = WINDOWS.filter((w) => held.includes(w) || windows.includes(w))
  entry.did = { ...(entry.did ?? {}), [action]: merged }
  return { ...state, did: { ...(state.did ?? {}), [action]: today }, days: trimDays(days, t) }
}

/** adds a step once per device, only after the device's first day was counted with these fields. The steps before it are added too:
 *  a player who accepts the count after the intro has seen it all the same. A season never adds `watch`, since its matches may all be
 *  simulated. */
export function stepped(state: CountState, today: string, step: CountStep): CountState {
  if (state.off || state.first === undefined) return state
  const t = dayNumber(today)
  if (t === null) return state
  const had = state.steps ?? []
  const added = STEPS.slice(0, STEPS.indexOf(step) + 1).filter((s) => !had.includes(s) && (s !== 'watch' || step === 'watch'))
  if (added.length === 0) return state
  const days = state.days.map((d) => ({ ...d }))
  let entry = days.find((d) => d.day === today)
  if (!entry) {
    entry = emptyDay(today)
    days.push(entry)
  }
  entry.steps = [...(entry.steps ?? []), ...added]
  return { ...state, steps: [...had, ...added], days: trimDays(days, t) }
}

/** adds whole minutes played today, capped at a day. */
export function addedMinutes(state: CountState, today: string, minutes: number): CountState {
  if (state.off || !Number.isInteger(minutes) || minutes <= 0) return state
  const t = dayNumber(today)
  if (t === null) return state
  const days = state.days.map((d) => ({ ...d }))
  let entry = days.find((d) => d.day === today)
  if (!entry) {
    entry = emptyDay(today)
    days.push(entry)
  }
  const next = Math.min(MAX_MINUTES, (entry.minutes ?? 0) + minutes)
  if (next === (entry.minutes ?? 0)) return state
  entry.minutes = next
  return { ...state, days: trimDays(days, t) }
}

/** adds one error today, capped at 50 a day. */
export function addedError(state: CountState, today: string): CountState {
  if (state.off) return state
  const t = dayNumber(today)
  if (t === null) return state
  const days = state.days.map((d) => ({ ...d }))
  let entry = days.find((d) => d.day === today)
  if (!entry) {
    entry = emptyDay(today)
    days.push(entry)
  }
  const next = Math.min(MAX_ERRORS, (entry.errors ?? 0) + 1)
  if (next === (entry.errors ?? 0)) return state
  entry.errors = next
  return { ...state, days: trimDays(days, t) }
}

/** the bank kind of a source; never names an `other` bank. */
export function bankKindOf(kind: string, repo?: string | null): BankKind {
  if (kind === 'official') return 'official'
  if (kind === 'github' && typeof repo === 'string') {
    const r = repo.toLowerCase()
    if (r === BANK_REPOS.legends) return 'legends'
    if ((BANK_REPOS.serieB as readonly string[]).includes(r)) return 'serie-b'
  }
  return 'other'
}

function copyDid(did: Partial<Record<Action, Window[]>> | undefined): Partial<Record<Action, Window[]>> | undefined {
  if (!did) return undefined
  const out: Partial<Record<Action, Window[]>> = {}
  for (const action of ACTIONS) {
    const windows = did[action]
    if (windows && windows.length > 0) out[action] = [...windows]
  }
  return Object.keys(out).length > 0 ? out : undefined
}

function copyDay(d: DayCount): DayCount {
  const out: DayCount = { day: d.day, open: d.open, new: d.new, week: d.week, month: d.month, careers: d.careers, seasons: d.seasons }
  if (d.played && d.played.length > 0) out.played = [...d.played]
  if (d.steps && d.steps.length > 0) out.steps = [...d.steps]
  if (d.back && d.back.length > 0) {
    out.back = [...d.back]
    if (d.since !== undefined) out.since = d.since
  }
  if (d.minutes && d.minutes > 0) out.minutes = Math.min(MAX_MINUTES, d.minutes)
  if (d.errors && d.errors > 0) out.errors = Math.min(MAX_ERRORS, d.errors)
  const did = copyDid(d.did)
  if (did) out.did = did
  return out
}

/** the body sent to the count address, or null when it is off or has no days. */
export function report(state: CountState, app: CountApp, version: string, use?: Partial<CountUse>): CountReport | null {
  if (state.off || state.days.length === 0) return null
  return {
    app, version,
    use: {
      lang: use?.lang ?? getLang(),
      device: use?.device ?? 'computer',
      bank: use?.bank ?? state.bank ?? 'none',
    },
    days: state.days.map(copyDay),
  }
}

const liveOrigin = (): string => {
  try {
    const loc = (globalThis as { location?: { origin?: string } }).location
    return typeof loc?.origin === 'string' ? loc.origin : ''
  } catch {
    return ''
  }
}

const liveEnv = (): CountEnv => ({ origin: liveOrigin(), online: ONLINE, app: APP, file: appFile() })

const envOf = (deps?: CountDeps): CountEnv => (deps?.env ? { ...liveEnv(), ...deps.env } : liveEnv())

export const liveHostname = (): string => {
  try {
    const loc = (globalThis as { location?: { hostname?: string } }).location
    return typeof loc?.hostname === 'string' ? loc.hostname : ''
  } catch {
    return ''
  }
}

const hostnameOf = (deps?: CountDeps): string => deps?.hostname ?? liveHostname()

/** true on the shared domain and its subdomains, where the website and the game share the fr-consent cookie; false when it is ''. */
export function onSharedDomain(hostname: string): boolean {
  const domain = SETTINGS.cookieDomain
  if (domain === '') return false
  const h = hostname.toLowerCase().replace(/\.$/, '')
  return h === domain || h.endsWith(`.${domain}`)
}

const onConsentDomain = (deps?: CountDeps): boolean => onSharedDomain(hostnameOf(deps))

/** the browser's cookies; undefined outside a browser. */
export const cookieOf = (deps?: CountDeps): ConsentCookie | undefined => {
  if (deps?.cookie) return deps.cookie
  try {
    const doc = (globalThis as { document?: { cookie?: string } }).document
    if (!doc) return undefined
    return {
      get: (name) => {
        const raw = doc.cookie ?? ''
        for (const part of raw.split(';')) {
          const i = part.indexOf('=')
          if (i < 0) continue
          if (part.slice(0, i).trim() !== name) continue
          const value = part.slice(i + 1).trim()
          try { return decodeURIComponent(value) } catch { return value }
        }
        return null
      },
      set: (name, value, attrs) => { doc.cookie = `${name}=${encodeURIComponent(value)}; ${attrs}` },
    }
  } catch {
    return undefined
  }
}

const readConsentCookie = (deps?: CountDeps): string | null => {
  try { return cookieOf(deps)?.get(CONSENT_COOKIE) ?? null } catch { return null }
}

const writeConsentCookie = (value: string, deps?: CountDeps): boolean => {
  try {
    const cookie = cookieOf(deps)
    if (!cookie) return false
    cookie.set(CONSENT_COOKIE, value, CONSENT_COOKIE_ATTRS)
    return true
  } catch {
    return false
  }
}

const forgetOldNotice = (deps?: CountDeps): void => {
  try { storageOf(deps)?.removeItem(NOTICE_KEY) } catch { /* storage refused */ }
}

/** the app a report counts as: web, android, or the desktop's windows or linux. */
export function countApp(env?: Partial<CountEnv>): CountApp {
  const e = env ? { ...liveEnv(), ...env } : liveEnv()
  if (e.app && e.origin === DESKTOP_ORIGIN) {
    const file = e.file === undefined ? appFile() : e.file
    return file === 'windows' ? 'windows' : 'linux'
  }
  return e.app ? 'android' : 'web'
}

/** true only in the online web build on the game's own address, the Android app on https://localhost or the desktop app on app://game, when a count address is set. */
export function counting(env?: Partial<CountEnv>): boolean {
  if (COUNT_URL === '') return false
  const e = env ? { ...liveEnv(), ...env } : liveEnv()
  return (e.online && WEB_ORIGIN !== '' && e.origin === WEB_ORIGIN) || (e.app && (e.origin === APP_ORIGIN || e.origin === DESKTOP_ORIGIN))
}

const countsBuild = (deps?: CountDeps): boolean => counting(deps?.env)

/**
 * the player's choice. On the shared domain and its subdomains it is read from the fr-consent cookie each time, so a choice made
 * on the website is seen by an open game at its next check; any other cookie value is no choice. With no cookie an old fr-count off
 * true reads as declined. Everywhere else it is read from localStorage fr-notice; an old fr-count off true reads as declined.
 */
export function consent(deps?: CountDeps): Consent | null {
  if (onConsentDomain(deps)) {
    const raw = readConsentCookie(deps)
    if (raw === 'all') return 'accepted'
    if (raw === 'technical') return 'declined'
    if (raw !== null) return null
    return readState(deps).off ? 'declined' : null
  }
  let raw: string | null
  try {
    const s = storageOf(deps)
    if (!s) return null
    raw = s.getItem(NOTICE_KEY)
  } catch {
    return null
  }
  if (raw === 'accepted') return 'accepted'
  if (raw === 'declined') return 'declined'
  return readState(deps).off ? 'declined' : null
}

/** stores the choice; false when storage or the cookie refuses it. On the website's domain the cookie is the only store. */
export function setConsent(choice: Consent, deps?: CountDeps): boolean {
  if (onConsentDomain(deps)) {
    if (!writeConsentCookie(choice === 'accepted' ? 'all' : 'technical', deps)) return false
    forgetOldNotice(deps)
    return true
  }
  try {
    const s = storageOf(deps)
    if (!s) return false
    s.setItem(NOTICE_KEY, choice)
    return true
  } catch {
    return false
  }
}

/**
 * at start on the website's domain: rewrite a stored choice so its year starts again; with no cookie and an old fr-count off true,
 * write technical; and once a choice is stored, remove the old fr-notice key. An old ok stays until then for accept's known device.
 */
export function startConsent(deps?: CountDeps): void {
  if (!onConsentDomain(deps)) return
  const raw = readConsentCookie(deps)
  if (raw === 'all' || raw === 'technical') {
    if (writeConsentCookie(raw, deps)) forgetOldNotice(deps)
    return
  }
  if (raw === null && readState(deps).off) {
    if (writeConsentCookie('technical', deps)) forgetOldNotice(deps)
  }
}

/**
 * before counting at start and when the page becomes visible, apply a choice changed outside the game: accepted with off removes
 * off and makes this device known (not new); declined with days waiting empties them as decline does and sends nothing. Returns
 * whether the next open is known.
 */
export function reconcileConsent(deps?: CountDeps): boolean {
  const choice = consent(deps)
  if (choice === 'accepted') {
    const state = readState(deps)
    if (!state.off) return false
    const next: CountState = { days: state.days }
    if (state.last !== undefined) next.last = state.last
    writeState(next, deps)
    return true
  }
  if (choice === 'declined') {
    epoch++
    const state = readState(deps)
    const waiting = state.days.length > 0 || state.last !== undefined || state.first !== undefined
      || (state.seasonsEver ?? 0) > 0 || (state.steps?.length ?? 0) > 0 || (state.back?.length ?? 0) > 0
      || state.bank !== undefined || state.hidden !== undefined || state.did !== undefined
    if (waiting) writeState({ off: true, days: [] }, deps)
  }
  return false
}

/** counts and sends only in a build that counts and after the player accepted analytics. */
const mayCount = (deps?: CountDeps): boolean => countsBuild(deps) && consent(deps) === 'accepted'

const readNotice = (deps?: CountDeps): string | null => {
  try {
    return storageOf(deps)?.getItem(NOTICE_KEY) ?? null
  } catch {
    return null
  }
}

const storageOf = (deps?: CountDeps): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | undefined => {
  if (deps?.storage) return deps.storage
  try {
    return globalThis.localStorage
  } catch {
    return undefined
  }
}

const isDay = (v: unknown): v is string => typeof v === 'string' && dayNumber(v) !== null
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0
const isIntBetween = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max
const isPlayedMark = (v: unknown): v is number => typeof v === 'number' && PLAYED_MARKS.includes(v)
const isStep = (v: unknown): v is CountStep => typeof v === 'string' && (STEPS as readonly string[]).includes(v)
const isBand = (v: unknown): v is BackBand => v === 1 || v === 7 || v === 30
const isBank = (v: unknown): v is BankKind => typeof v === 'string' && (BANKS as readonly string[]).includes(v)
const isAction = (v: unknown): v is Action => typeof v === 'string' && (ACTIONS as readonly string[]).includes(v)
const isWindow = (v: unknown): v is Window => typeof v === 'string' && (WINDOWS as readonly string[]).includes(v)

function uniqueList<T>(v: unknown, is: (x: unknown) => x is T): T[] | null {
  if (!Array.isArray(v)) return null
  const out: T[] = []
  const seen = new Set<T>()
  for (const x of v) {
    if (!is(x) || seen.has(x)) return null
    seen.add(x)
    out.push(x)
  }
  return out
}

function readDayDid(v: unknown): Partial<Record<Action, Window[]>> | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const o = v as Record<string, unknown>
  const out: Partial<Record<Action, Window[]>> = {}
  for (const key of Object.keys(o)) {
    if (!isAction(key)) return null
    const list = uniqueList(o[key], isWindow)
    if (!list || !list.includes('day')) return null
    out[key] = WINDOWS.filter((w) => list.includes(w))
  }
  return out
}

function readStateDid(v: unknown): Partial<Record<Action, string>> | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const o = v as Record<string, unknown>
  const out: Partial<Record<Action, string>> = {}
  for (const key of Object.keys(o)) {
    if (!isAction(key) || !isDay(o[key])) return null
    out[key] = o[key] as string
  }
  return out
}

function normalizeDay(v: unknown): DayCount | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const o = v as Record<string, unknown>
  if (!isDay(o.day) || typeof o.open !== 'boolean' || typeof o.new !== 'boolean' || typeof o.week !== 'boolean'
    || typeof o.month !== 'boolean' || !isCount(o.careers) || !isCount(o.seasons)) return null
  const day: DayCount = { day: o.day, open: o.open, new: o.new, week: o.week, month: o.month, careers: o.careers, seasons: o.seasons }
  if (o.played !== undefined) {
    const played = uniqueList(o.played, isPlayedMark)
    if (!played) return null
    if (played.length > 0) day.played = played
  }
  if (o.steps !== undefined) {
    const steps = uniqueList(o.steps, isStep)
    if (!steps) return null
    if (steps.length > 0) day.steps = steps
  }
  if (o.back !== undefined) {
    const back = uniqueList(o.back, isBand)
    if (!back) return null
    if (back.length > 0) {
      if (!isIntBetween(o.since, 1, 90)) return null
      day.back = back
      day.since = o.since
    } else if (o.since !== undefined) return null
  } else if (o.since !== undefined) return null
  if (o.minutes !== undefined) {
    if (!isIntBetween(o.minutes, 0, MAX_MINUTES)) return null
    if (o.minutes > 0) day.minutes = o.minutes
  }
  if (o.errors !== undefined) {
    if (!isIntBetween(o.errors, 0, MAX_ERRORS)) return null
    if (o.errors > 0) day.errors = o.errors
  }
  if (o.did !== undefined) {
    const did = readDayDid(o.did)
    if (!did) return null
    if (Object.keys(did).length > 0) day.did = did
  }
  return day
}

function normalizeState(v: unknown): CountState | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const o = v as Record<string, unknown>
  if (o.off !== undefined && o.off !== true) return null
  if (o.last !== undefined && !isDay(o.last)) return null
  if (!Array.isArray(o.days)) return null
  const days: DayCount[] = []
  for (const d of o.days) {
    const day = normalizeDay(d)
    if (!day) return null
    days.push(day)
  }
  const state: CountState = { days }
  if (o.off === true) state.off = true
  if (typeof o.last === 'string') state.last = o.last
  if (o.first !== undefined) {
    if (!isDay(o.first)) return null
    state.first = o.first
  }
  if (o.seasonsEver !== undefined) {
    if (!isIntBetween(o.seasonsEver, 0, MAX_SEASONS_EVER)) return null
    if (o.seasonsEver > 0) state.seasonsEver = o.seasonsEver
  }
  if (o.steps !== undefined) {
    const steps = uniqueList(o.steps, isStep)
    if (!steps) return null
    if (steps.length > 0) state.steps = steps
  }
  if (o.back !== undefined) {
    const back = uniqueList(o.back, isBand)
    if (!back) return null
    if (back.length > 0) state.back = back
  }
  if (o.bank !== undefined) {
    if (!isBank(o.bank)) return null
    state.bank = o.bank
  }
  if (o.hidden !== undefined) {
    if (!o.hidden || typeof o.hidden !== 'object' || Array.isArray(o.hidden)) return null
    const h = o.hidden as Record<string, unknown>
    if (!isDay(h.day) || !isIntBetween(h.n, 0, MAX_HIDDEN_SENDS)) return null
    state.hidden = { day: h.day, n: h.n }
  }
  if (o.did !== undefined) {
    const did = readStateDid(o.did)
    if (!did) return null
    if (Object.keys(did).length > 0) state.did = did
  }
  return state
}

function parseState(raw: string | null): CountState {
  if (raw === null) return { days: [] }
  try {
    return normalizeState(JSON.parse(raw)) ?? { days: [] }
  } catch {
    return { days: [] }
  }
}

function readState(deps?: CountDeps): CountState {
  try {
    return parseState(storageOf(deps)?.getItem(COUNT_KEY) ?? null)
  } catch {
    return { days: [] }
  }
}

function writeState(state: CountState, deps?: CountDeps): void {
  try {
    storageOf(deps)?.setItem(COUNT_KEY, JSON.stringify(state))
  } catch { /* storage refused */ }
}

const todayOf = (deps?: CountDeps): string => localDay(deps?.now ?? new Date())

let inFlight: Promise<void> | null = null
let epoch = 0
/** the first step ended before the player's choice: held in memory alone, so nothing is stored before Accept. */
let introWaits = false

function subtractDid(
  current: Partial<Record<Action, Window[]>> | undefined,
  sent: Partial<Record<Action, Window[]>> | undefined,
): Partial<Record<Action, Window[]>> | undefined {
  if (!current) return undefined
  const out: Partial<Record<Action, Window[]>> = {}
  for (const action of ACTIONS) {
    const held = current[action]
    if (!held || held.length === 0) continue
    const sentWindows = new Set(sent?.[action] ?? [])
    const kept = held.filter((w) => !sentWindows.has(w))
    if (kept.length > 0) out[action] = kept
  }
  return Object.keys(out).length > 0 ? out : undefined
}

/** Removes from `current` exactly the days and counts that `sent` carried, leaving anything counted meanwhile. */
function subtractSent(current: CountState, sent: DayCount[]): CountState {
  const sentByDay = new Map(sent.map((d) => [d.day, d]))
  const days: DayCount[] = []
  for (const d of current.days) {
    const s = sentByDay.get(d.day)
    if (!s) { days.push(copyDay(d)); continue }
    const careers = Math.max(0, d.careers - s.careers)
    const seasons = Math.max(0, d.seasons - s.seasons)
    const open = s.open ? false : d.open
    const isNew = s.new ? false : d.new
    const week = s.week ? false : d.week
    const month = s.month ? false : d.month
    const sentPlayed = new Set(s.played ?? [])
    const played = (d.played ?? []).filter((x) => !sentPlayed.has(x))
    const sentSteps = new Set(s.steps ?? [])
    const steps = (d.steps ?? []).filter((x) => !sentSteps.has(x))
    const sentBack = new Set(s.back ?? [])
    const back = (d.back ?? []).filter((x) => !sentBack.has(x))
    const minutes = Math.max(0, (d.minutes ?? 0) - (s.minutes ?? 0))
    const errors = Math.max(0, (d.errors ?? 0) - (s.errors ?? 0))
    const did = subtractDid(d.did, s.did)
    if (open || isNew || week || month || careers > 0 || seasons > 0 || played.length > 0 || steps.length > 0 || back.length > 0 || minutes > 0 || errors > 0 || did !== undefined) {
      const out: DayCount = { day: d.day, open, new: isNew, week, month, careers, seasons }
      if (played.length > 0) out.played = played
      if (steps.length > 0) out.steps = steps
      if (back.length > 0) {
        out.back = back
        if (d.since !== undefined) out.since = d.since
      }
      if (minutes > 0) out.minutes = minutes
      if (errors > 0) out.errors = errors
      if (did) out.did = did
      days.push(out)
    }
  }
  return { ...current, days }
}

const winOf = (deps?: CountDeps): CountDeps['window'] | undefined =>
  deps?.window ?? (globalThis as { window?: CountDeps['window'] }).window

const docOf = (deps?: CountDeps): CountDeps['document'] | undefined =>
  deps?.document ?? (globalThis as { document?: CountDeps['document'] }).document

const langOf = (deps?: CountDeps): CountLang => deps?.lang ?? getLang()

/** phone when the smaller screen side is under 600 CSS px, tablet under 1100 with a coarse pointer, else computer. */
export function deviceOf(deps?: CountDeps): DeviceKind {
  const win = winOf(deps)
  const screen = deps?.screen ?? win?.screen ?? (globalThis as { screen?: { width?: number; height?: number } }).screen
  const width = screen?.width ?? win?.innerWidth ?? 0
  const height = screen?.height ?? win?.innerHeight ?? 0
  const small = Math.min(width, height)
  if (small > 0 && small < 600) return 'phone'
  if (small > 0 && small < 1100) {
    const mm = deps?.matchMedia ?? win?.matchMedia ?? (globalThis as { matchMedia?: (q: string) => { matches: boolean } }).matchMedia
    let coarse = false
    try { coarse = mm ? mm.call(win ?? globalThis, '(pointer: coarse)').matches === true : false } catch { /* no matchMedia */ }
    if (coarse) return 'tablet'
  }
  return 'computer'
}

/** the top-level `use` of a report: the language in force, the device kind and the last bank kind. */
export function useOf(state: CountState, deps?: CountDeps): CountUse {
  return { lang: langOf(deps), device: deviceOf(deps), bank: state.bank ?? 'none' }
}

async function doFlush(deps?: CountDeps): Promise<void> {
  const state = readState(deps)
  const env = envOf(deps)
  const body = report(state, countApp(env), GAME_VERSION, useOf(state, deps))
  if (!body) return
  const sent = state.days.map(copyDay)
  const at = epoch
  const init: RequestInit = {
    method: 'POST',
    headers: { 'content-type': 'text/plain' },
    body: JSON.stringify(body),
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
    signal: AbortSignal.timeout(COUNT_TIMEOUT_MS),
    keepalive: true,
  }
  const res = deps?.fetch ? await deps.fetch(COUNT_URL, init) : await fetch(COUNT_URL, init)
  const status = res.status
  const accepted = (status >= 200 && status < 300) || (status >= 400 && status < 500 && status !== 429)
  if (!accepted) return
  if (epoch !== at) return
  const current = readState(deps)
  if (current.off) return
  writeState(subtractSent(current, sent), deps)
}

/** sends what waits on the device, one request at a time; 2xx or 4xx (but 429) removes what was sent, any failure keeps it. */
export function flush(deps?: CountDeps): Promise<void> {
  if (!mayCount(deps)) return Promise.resolve()
  if (inFlight) return inFlight
  const run = doFlush(deps).catch(() => { /* never throws */ }).finally(() => { inFlight = null })
  inFlight = run
  return run
}

async function openWith(known: boolean, deps?: CountDeps): Promise<void> {
  if (!mayCount(deps)) return
  const state = readState(deps)
  const today = todayOf(deps)
  const seen = opened(state, today, known)
  const next = introWaits ? stepped(seen, today, 'intro') : seen
  introWaits = false
  if (next !== state) writeState(next, deps)
  await flush(deps)
}

/** records that the game opened today and sends what waits. */
export async function countOpen(deps?: CountDeps): Promise<void> {
  return openWith(false, deps)
}

async function countKind(kind: CountKind, deps?: CountDeps): Promise<void> {
  if (!mayCount(deps)) return
  const state = readState(deps)
  const next = counted(state, todayOf(deps), kind)
  if (next !== state) writeState(next, deps)
  await flush(deps)
}

/** records one career started today and sends what waits. */
export async function countCareer(deps?: CountDeps): Promise<void> {
  return countKind('careers', deps)
}

/** records one season completed today and sends what waits. */
export async function countSeason(deps?: CountDeps): Promise<void> {
  return countKind('seasons', deps)
}

/** records the bank kind of the last career opened on the device. */
export function countBank(kind: string, repo?: string | null, deps?: CountDeps): void {
  if (!mayCount(deps)) return
  const state = readState(deps)
  if (state.off) return
  const bank = bankKindOf(kind, repo)
  if (state.bank === bank) return
  writeState({ ...state, bank }, deps)
}

/** records one step, once per device, only after the device's first day was counted with these fields; it does not send. Every
 *  step but intro also marks its action's day, week, month and ever windows, even when the step was already counted. */
export async function countStep(step: CountStep, deps?: CountDeps): Promise<void> {
  if (!mayCount(deps)) {
    if (step === 'intro' && countsBuild(deps) && consent(deps) === null) introWaits = true
    return
  }
  const state = readState(deps)
  const today = todayOf(deps)
  let next = stepped(state, today, step)
  if (step !== 'intro') next = acted(next, today, step)
  if (next !== state) writeState(next, deps)
}

/** records one error today, as a number alone; it does not send. */
export function countError(deps?: CountDeps): void {
  if (!mayCount(deps)) return
  const state = readState(deps)
  const next = addedError(state, todayOf(deps))
  if (next !== state) writeState(next, deps)
}

function recordMinute(deps?: CountDeps): void {
  if (!mayCount(deps)) return
  const state = readState(deps)
  const next = addedMinutes(state, todayOf(deps), 1)
  if (next !== state) writeState(next, deps)
}

const pendingMinutes = (state: CountState): number => state.days.reduce((n, d) => n + (d.minutes ?? 0), 0)
const stepWaits = (state: CountState): boolean => state.days.some((d) => (d.steps?.length ?? 0) > 0)

/** a hidden page sends what waits when at least 10 minutes or a step wait, at most 3 such sends a day. */
function hiddenFlush(deps?: CountDeps): void {
  if (!mayCount(deps) || inFlight) return
  const state = readState(deps)
  if (state.off) return
  if (pendingMinutes(state) < HIDDEN_MINUTES && !stepWaits(state)) return
  const today = todayOf(deps)
  if (dayNumber(today) === null) return
  const n = state.hidden?.day === today ? state.hidden.n : 0
  if (n >= MAX_HIDDEN_SENDS) return
  writeState({ ...state, hidden: { day: today, n: n + 1 } }, deps)
  void flush(deps)
}

const RESIZE_OBSERVER_LOOP = /ResizeObserver loop/i

function otherOrigin(filename: string, origin: string): boolean {
  if (filename === '' || origin === '') return false
  try {
    return new URL(filename, origin).origin !== origin
  } catch {
    return false
  }
}

function errorInfo(value: unknown): { message: string; filename: string } {
  if (typeof value === 'string') return { message: value, filename: '' }
  if (value && typeof value === 'object') {
    const o = value as { message?: unknown; fileName?: unknown; filename?: unknown; stack?: unknown }
    const message = typeof o.message === 'string' ? o.message : ''
    let filename = typeof o.fileName === 'string' ? o.fileName : typeof o.filename === 'string' ? o.filename : ''
    if (filename === '' && typeof o.stack === 'string') {
      const m = /(https?:\/\/[^\s)]+)/.exec(o.stack)
      if (m) filename = m[1]
    }
    return { message, filename }
  }
  return { message: value === undefined || value === null ? '' : String(value), filename: '' }
}

function ignoredError(message: string, filename: string, origin: string): boolean {
  return RESIZE_OBSERVER_LOOP.test(message) || otherOrigin(filename, origin)
}

function errorEventCounts(event: unknown, origin: string): boolean {
  const e = (event ?? {}) as { message?: unknown; filename?: unknown; error?: unknown }
  const info = errorInfo(e.error)
  const message = typeof e.message === 'string' && e.message !== '' ? e.message : info.message
  const filename = typeof e.filename === 'string' && e.filename !== '' ? e.filename : info.filename
  return !ignoredError(message, filename, origin)
}

function rejectionEventCounts(event: unknown, origin: string): boolean {
  const e = (event ?? {}) as { reason?: unknown }
  const info = errorInfo(e.reason)
  return !ignoredError(info.message, info.filename, origin)
}

const originOf = (deps?: CountDeps): string => envOf(deps).origin || liveOrigin()

type IntervalFn = (fn: () => void, ms: number) => number

const intervalOf = (deps?: CountDeps): IntervalFn => {
  if (deps?.setInterval) return deps.setInterval
  const win = winOf(deps)
  if (win?.setInterval) return win.setInterval.bind(win)
  return (fn, ms) => {
    const raw = globalThis.setInterval(fn, ms) as unknown
    if (raw && typeof raw === 'object' && 'unref' in raw && typeof (raw as { unref?: unknown }).unref === 'function') {
      (raw as { unref(): void }).unref()
    }
    return raw as number
  }
}

const INPUT_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'touchstart', 'touchmove', 'wheel', 'input'] as const

/**
 * accepts analytics: stores the choice, removes off, counts today's open at once and sends it. The device is known (not new) when
 * it had the old OK or had declined before; otherwise opened's last day decides. Storage refusing keeps no choice and counts
 * nothing.
 */
export async function accept(deps?: CountDeps): Promise<void> {
  const before = consent(deps)
  const known = readNotice(deps) === 'ok' || before === 'declined'
  if (!setConsent('accepted', deps)) return
  const state = readState(deps)
  if (state.off) {
    const next: CountState = { days: state.days }
    if (state.last !== undefined) next.last = state.last
    writeState(next, deps)
  }
  if (countsBuild(deps)) await openWith(known, deps)
}

/** declines analytics: stores the choice and empties the count as the old switch did. Storage refusing keeps no choice. */
export function decline(deps?: CountDeps): void {
  if (!setConsent('declined', deps)) return
  introWaits = false
  epoch++
  writeState({ off: true, days: [] }, deps)
}

/**
 * counts the open now, again when the page becomes visible, flushes when the network comes back, counts errors and whole minutes
 * of active play, and sends on hiding when a step or 10 minutes wait. The listeners are installed before a choice, and each checks
 * it when it fires; start and visibility reconcile an external choice first.
 */
export function startCounting(deps?: CountDeps): void {
  // read before startConsent removes it: a device with the old OK that accepted on www is known, not new
  const hadOldOk = readNotice(deps) === 'ok'
  startConsent(deps)
  if (!countsBuild(deps)) return
  const known = reconcileConsent(deps) || hadOldOk
  const clock = deps?.clock ?? (() => Date.now())
  let lastInput = 0
  const hidden = (): boolean => {
    const doc = docOf(deps)
    return doc?.hidden === true || doc?.visibilityState === 'hidden'
  }
  try {
    const doc = docOf(deps)
    doc?.addEventListener?.('visibilitychange', () => {
      if (hidden()) { hiddenFlush(deps); return }
      if (doc.visibilityState !== 'visible') return
      const knownNow = reconcileConsent(deps)
      if (mayCount(deps)) void openWith(knownNow, deps)
    })
    const win = winOf(deps)
    win?.addEventListener?.('online', () => { void flush(deps) })
    win?.addEventListener?.('error', (e) => { if (errorEventCounts(e, originOf(deps))) countError(deps) })
    win?.addEventListener?.('unhandledrejection', (e) => { if (rejectionEventCounts(e, originOf(deps))) countError(deps) })
    for (const type of INPUT_EVENTS) win?.addEventListener?.(type, () => { lastInput = clock() })
  } catch { /* no DOM */ }
  try {
    intervalOf(deps)(() => {
      try {
        if (hidden() || !mayCount(deps)) return
        const active = lastInput > 0 && clock() - lastInput <= (deps?.matchRunning?.() ? MATCH_ACTIVE_MS : ACTIVE_MS)
        if (active) recordMinute(deps)
      } catch { /* a timer tick never throws */ }
    }, MINUTE_MS)
  } catch { /* no timer */ }
  if (mayCount(deps)) void openWith(known, deps)
}
