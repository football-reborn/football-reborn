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
import { APP, ONLINE } from '../worker/release.ts'

export const COUNT_URL = SETTINGS.countUrl
export const COUNT_KEY = 'fr-count'

const WEB_ORIGIN = PLAY_ORIGIN
const APP_ORIGIN = 'https://localhost'
const COUNT_TIMEOUT_MS = 5000
const MAX_DAYS = 31
const MAX_CAREERS = 50
const MAX_SEASONS = 200

export interface DayCount {
  day: string
  open: boolean
  new: boolean
  week: boolean
  month: boolean
  careers: number
  seasons: number
}

export interface CountState {
  off?: true
  last?: string
  days: DayCount[]
}

export type CountKind = 'careers' | 'seasons'
export type CountApp = 'web' | 'android'
/** the player's choice on this device. */
export type Consent = 'accepted' | 'declined'

export interface CountReport {
  app: CountApp
  version: string
  days: DayCount[]
}

export interface CountEnv {
  origin: string
  online: boolean
  app: boolean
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
  /** the cookie getter/setter of the website's domain; absent outside a browser. */
  cookie?: ConsentCookie
  document?: { addEventListener?: (type: string, fn: () => void) => void; visibilityState?: string }
  window?: { addEventListener?: (type: string, fn: () => void) => void }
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
  const entry = days.find((d) => d.day === today)
  if (entry) {
    entry.open = true
    entry.new = entry.new || isNew
    entry.week = entry.week || week
    entry.month = entry.month || month
  } else {
    days.push({ day: today, open: true, new: isNew, week, month, careers: 0, seasons: 0 })
  }
  return { ...state, last: today, days: trimDays(days, t) }
}

/** adds one career or season played on `today`, creating the day with open false when it has none; caps and 31 days. */
export function counted(state: CountState, today: string, kind: CountKind): CountState {
  if (state.off) return state
  const t = dayNumber(today)
  if (t === null) return state
  const days = state.days.map((d) => ({ ...d }))
  let entry = days.find((d) => d.day === today)
  if (!entry) {
    entry = { day: today, open: false, new: false, week: false, month: false, careers: 0, seasons: 0 }
    days.push(entry)
  }
  if (kind === 'careers') entry.careers = Math.min(MAX_CAREERS, entry.careers + 1)
  else entry.seasons = Math.min(MAX_SEASONS, entry.seasons + 1)
  return { ...state, days: trimDays(days, t) }
}

/** the body sent to the count address, or null when it is off or has no days. */
export function report(state: CountState, app: CountApp, version: string): CountReport | null {
  if (state.off || state.days.length === 0) return null
  return { app, version, days: state.days.map((d) => ({ ...d })) }
}

const liveOrigin = (): string => {
  try {
    const loc = (globalThis as { location?: { origin?: string } }).location
    return typeof loc?.origin === 'string' ? loc.origin : ''
  } catch {
    return ''
  }
}

const liveEnv = (): CountEnv => ({ origin: liveOrigin(), online: ONLINE, app: APP })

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

/** true only in the online web build on the game's own address or the app build on https://localhost, when a count address is set. */
export function counting(env?: Partial<CountEnv>): boolean {
  if (COUNT_URL === '') return false
  const e = env ? { ...liveEnv(), ...env } : liveEnv()
  return (e.online && WEB_ORIGIN !== '' && e.origin === WEB_ORIGIN) || (e.app && e.origin === APP_ORIGIN)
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
    if (readState(deps).days.length > 0) writeState({ off: true, days: [] }, deps)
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

function normalizeDay(v: unknown): DayCount | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const o = v as Record<string, unknown>
  if (!isDay(o.day) || typeof o.open !== 'boolean' || typeof o.new !== 'boolean' || typeof o.week !== 'boolean'
    || typeof o.month !== 'boolean' || !isCount(o.careers) || !isCount(o.seasons)) return null
  return { day: o.day, open: o.open, new: o.new, week: o.week, month: o.month, careers: o.careers, seasons: o.seasons }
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

/** Removes from `current` exactly the days and counts that `sent` carried, leaving anything counted meanwhile. */
function subtractSent(current: CountState, sent: DayCount[]): CountState {
  const sentByDay = new Map(sent.map((d) => [d.day, d]))
  const days: DayCount[] = []
  for (const d of current.days) {
    const s = sentByDay.get(d.day)
    if (!s) { days.push({ ...d }); continue }
    const careers = Math.max(0, d.careers - s.careers)
    const seasons = Math.max(0, d.seasons - s.seasons)
    const open = s.open ? false : d.open
    const isNew = s.new ? false : d.new
    const week = s.week ? false : d.week
    const month = s.month ? false : d.month
    if (open || isNew || week || month || careers > 0 || seasons > 0) {
      days.push({ day: d.day, open, new: isNew, week, month, careers, seasons })
    }
  }
  return { ...current, days }
}

async function doFlush(deps?: CountDeps): Promise<void> {
  const state = readState(deps)
  const env = envOf(deps)
  const body = report(state, env.app ? 'android' : 'web', GAME_VERSION)
  if (!body) return
  const sent = state.days.map((d) => ({ ...d }))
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
  const next = opened(state, todayOf(deps), known)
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
  epoch++
  writeState({ off: true, days: [] }, deps)
}

/** counts the open now, again when the page becomes visible, and flushes when the network comes back. The listeners are installed
 *  before a choice, and each check it when it fires; start and visibility reconcile an external choice first. */
export function startCounting(deps?: CountDeps): void {
  // read before startConsent removes it: a device with the old OK that accepted on www is known, not new
  const hadOldOk = readNotice(deps) === 'ok'
  startConsent(deps)
  if (!countsBuild(deps)) return
  const known = reconcileConsent(deps) || hadOldOk
  try {
    const doc = deps?.document ?? (globalThis as { document?: CountDeps['document'] }).document
    doc?.addEventListener?.('visibilitychange', () => {
      if (doc.visibilityState !== 'visible') return
      const knownNow = reconcileConsent(deps)
      if (mayCount(deps)) void openWith(knownNow, deps)
    })
    const win = deps?.window ?? (globalThis as { window?: CountDeps['window'] }).window
    win?.addEventListener?.('online', () => { void flush(deps) })
  } catch { /* no DOM */ }
  if (mayCount(deps)) void openWith(known, deps)
}
