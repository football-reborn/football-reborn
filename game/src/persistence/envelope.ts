// A career's save (runtime-design §13.1, §13.6; DEC-15): the envelope of the world, its journal and what the career was started
// with, gzip of its JSON. Opening one checks it in order, each step refusing with its reason: the size of the bytes, the gunzip
// under a cap on the bytes it gives (T2's decompression bomb), the JSON, the format, the migration to this build's version and the
// world's checks (decodeWorld).
import {
  ENGINE_VERSION, WM91, decodeWorld, encodeWorld, matchdayOf,
  type CloneName, type Command, type GeneratedPart, type KeptReport, type PackIndex, type Session, type World, type WorldError, type WorldJson,
} from '@football-reborn/engine'

import type { SAVE_ERROR_REASONS } from '../worker/protocol.ts'
import { gunzipCapped, gzip } from './gzip.ts'
import { CURRENT_SAVE_VERSION, migrateToCurrent } from './migrations/index.ts'

export const SAVE_FORMAT = 'football-reborn-save'
export { CURRENT_SAVE_VERSION }

/**
 * createCareer's options without clubs.json, which the worker loads again: what replay starts the journal from (§8.4).
 * WM-248…WM-252: a smaller world's size, and the players, coaches and clubs generated for it with their seed, which the worker adds
 * to the almanac again on opening the save, so the career reopens on the pack it was played on.
 */
export interface CareerStart {
  seed: string; userClubId: number; coach: number; firstName?: string; league?: number; redraws?: number[]
  size?: { areas: number[]; secunda: boolean }
  generated?: GeneratedPart
}
/**
 * What the start screen lists without opening the save: the club, the user's manager by name, the season, `matchday` the league
 * matchdays played in it, the phase and its window day, or the cup date on the cup day, null otherwise, from which the game's date
 * follows, and when it was saved.
 */
export interface SaveMeta {
  clubId: number | null; clubName: string | null; coach: CloneName | null
  season: number; matchday: number; phase: string; day: number | null; savedAt: string
}

export interface SaveEnvelope {
  format: typeof SAVE_FORMAT
  saveVersion: number
  engineVersion: string                  // diagnostics only
  pack: { runtimeVersion: number; sourceGeneratedAt: string; fingerprint: string }
  career: CareerStart
  meta: SaveMeta
  world: WorldJson
  journal: Command[]
  reports?: KeptReport[]                 // the user's club's match reports of the season, gzipped JSON as base64; absent when none
}
/** An opened save: its envelope and the world decoded from it. */
export interface OpenedSave { envelope: Omit<SaveEnvelope, 'world'>; world: World }

/** Why a save cannot be opened: the protocol's list, so each reason has its copy in the UI (game/src/i18n/en.ts). */
export type SaveErrorReason = (typeof SAVE_ERROR_REASONS)[number]
export interface SaveError { error: SaveErrorReason; detail?: string; worldErrors?: WorldError[] }
export const isSaveError = (x: object): x is SaveError => 'error' in x

/**
 * The caps on a save's bytes and on what they decompress to (§13.6): over six times the four-league world's season-30 budget of
 * §19.8 (5 MB), and four times that world's measured season-30 JSON, so a long career never outgrows them.
 */
export interface SaveCaps { compressed: number; decompressed: number }
export const SAVE_CAPS: SaveCaps = { compressed: 32 * 1024 * 1024, decompressed: 128 * 1024 * 1024 }

/** The meta fields the world gives, without the club's name (which comes from the pack). */
function worldMeta(world: World, savedAt: string): Omit<SaveMeta, 'clubName'> {
  const p = world.phase, clubId = world.userClubId
  const last = 2 * (world.divisions[0].clubIds.length - 1)
  const matchday = p.kind === 'matchday' ? p.next - 1 : p.kind === 'cup-day' ? matchdayOf(p) ?? 0 : p.kind === 'winter-window' ? WM91.winterAfterMatchday : p.kind === 'season-end' ? last : 0
  return {
    clubId, coach: world.userManager ? { ...world.userManager.name } : null, season: world.season, matchday, phase: p.kind,
    day: p.kind === 'summer-window' || p.kind === 'winter-window' ? p.day : p.kind === 'cup-day' ? p.date : null, savedAt,
  }
}
/** The list's view of the career at this point; `savedAt` from the worker's clock (HostDeps.now). */
export function saveMeta(session: Session, savedAt: string): SaveMeta {
  const { world } = session, clubId = world.userClubId
  return { ...worldMeta(world, savedAt), clubName: clubId === null ? null : session.pack.clubById.get(clubId)?.name ?? null }
}

/** a coach's name is at most 40 characters; an imported file's clubName at most 80. */
const COACH_NAME_MAX = 40, CLUB_NAME_MAX = 80
const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/
/**
 * what is wrong with an imported file's meta against its world, or null. Used only for `check-import`; opening a stored save keeps
 * its checks as they were. The world gives the club, the season and the phase (through worldMeta, as saveMeta builds them); the
 * bounds and the ISO date guard what an imported file may carry.
 */
export function metaProblem(meta: SaveMeta, world: World): string | null {
  const expected = worldMeta(world, meta.savedAt)
  if (meta.clubId !== expected.clubId) return 'meta.clubId'
  if (meta.season !== expected.season) return 'meta.season'
  if (meta.phase !== expected.phase) return 'meta.phase'
  if (meta.clubName !== null && [...meta.clubName].length > CLUB_NAME_MAX) return 'meta.clubName'
  if (meta.coach !== null) {
    if ([...meta.coach.firstName].length > COACH_NAME_MAX) return 'meta.coach.firstName'
    if ([...meta.coach.dnaCode].length > COACH_NAME_MAX) return 'meta.coach.dnaCode'
  }
  if (!ISO_DATE.test(meta.savedAt) || !Number.isFinite(Date.parse(meta.savedAt))) return 'meta.savedAt'
  return null
}

export function envelopeOf(session: Session, meta: SaveMeta, career: CareerStart): SaveEnvelope {
  const { pack, fingerprint } = session.pack, reports = session.reports
  return {
    format: SAVE_FORMAT, saveVersion: CURRENT_SAVE_VERSION, engineVersion: ENGINE_VERSION,
    pack: { runtimeVersion: pack.runtimeVersion, sourceGeneratedAt: pack.sourceGeneratedAt, fingerprint },
    career, meta, world: encodeWorld(session.world), journal: session.journal,
    ...(reports && reports.length ? { reports } : {}),
  }
}

/**
 * The envelope's JSON text, taken at once: the world may change as soon as this returns. It is the one part of a save that holds
 * the worker without a pause, because the encoded world shares the live world's objects.
 */
export const envelopeText = (session: Session, meta: SaveMeta, career: CareerStart): string => JSON.stringify(envelopeOf(session, meta, career))

/** The envelope's JSON as UTF-8, taken at once. */
export const envelopeJson = (session: Session, meta: SaveMeta, career: CareerStart): Uint8Array =>
  new TextEncoder().encode(envelopeText(session, meta, career))

/** The save's bytes: gzip of the envelope's JSON. */
export async function encodeEnvelope(session: Session, meta: SaveMeta, career: CareerStart): Promise<Uint8Array> {
  return gzip(envelopeJson(session, meta, career))
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isInt = (v: unknown): v is number => Number.isInteger(v)

/** a size of WM-248, 2 to 4 of the areas 0–3 in ascending order and whether the leagues keep their Liga Secunda. */
const sizeOk = (v: unknown): boolean => isObj(v) && typeof v.secunda === 'boolean' && Array.isArray(v.areas) && v.areas.length >= 2
  && v.areas.length <= 4 && v.areas.every((a, i, xs) => isInt(a) && a >= 0 && a <= 3 && (i === 0 || a > (xs[i - 1] as number)))
/**
 * the fingerprint of an almanac's pack with what a smaller world lacked generated from `seed`: the almanac's, the size's areas and
 * Liga Secunda, and the seed, so a save names the pack it was played on.
 */
export const sizedFingerprint = (fingerprint: string, size: { areas: readonly number[]; secunda: boolean }, seed: string): string =>
  `${fingerprint}+${size.areas.join('')}${size.secunda ? 's' : ''}:${seed}`

/** the generated part's outline; the worker checks its records before adding them to the almanac (generatedPartProblem). */
const generatedOk = (v: unknown): boolean => isObj(v) && typeof v.seed === 'string'
  && (['people', 'players', 'coaches', 'clubs', 'fictionalClubs'] as const).every((k) => Array.isArray(v[k]) && (v[k] as unknown[]).every(isObj))
  && isObj(v.legends) && Object.values(v.legends).every((x) => Array.isArray(x) && x.every(isInt))

/** What is wrong with an envelope's fields other than its world, or null. */
function envelopeProblem(e: Record<string, unknown>): string | null {
  const p = e.pack, c = e.career, m = e.meta
  if (typeof e.engineVersion !== 'string') return 'engineVersion'
  if (!isObj(p) || !isInt(p.runtimeVersion) || typeof p.sourceGeneratedAt !== 'string' || typeof p.fingerprint !== 'string') return 'pack'
  if (!isObj(c) || typeof c.seed !== 'string' || !isInt(c.userClubId) || !isInt(c.coach)) return 'career'
  if (c.size !== undefined && !sizeOk(c.size)) return 'career.size'
  if (c.generated !== undefined && (c.size === undefined || !generatedOk(c.generated))) return 'career.generated'
  const coach = (x: unknown) => x === null || (isObj(x) && typeof x.firstName === 'string' && typeof x.dnaCode === 'string' && isInt(x.generation))
  if (!isObj(m) || !(m.clubId === null || isInt(m.clubId)) || !(m.clubName === null || typeof m.clubName === 'string') || !coach(m.coach)
    || !isInt(m.season) || !isInt(m.matchday) || typeof m.phase !== 'string' || !(m.day === null || isInt(m.day)) || typeof m.savedAt !== 'string') return 'meta'
  if (!Array.isArray(e.journal) || !e.journal.every((x) => isObj(x) && typeof x.type === 'string')) return 'journal'
  return null
}

/** a kept report's base64 text, at most 100,000 characters (about 75 KB of compressed JSON, well over a match's ~11.5 KB). */
const REPORT_DATA_MAX = 100_000
const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/
/** the reports a save may keep: valid entries of the world's season, no duplicate competition and fixture, the first 120; any other
 *  is dropped. */
function cleanReports(raw: unknown, season: number): KeptReport[] {
  if (!Array.isArray(raw)) return []
  const out: KeptReport[] = [], seen = new Set<string>()
  for (const x of raw) {
    if (out.length >= 120) break
    if (!isObj(x)) continue
    const keys = Object.keys(x)
    if (keys.length !== 4 || !['season', 'competition', 'fixture', 'data'].every((k) => keys.includes(k))) continue
    const { season: s, competition: c, fixture: f, data } = x
    if (!isInt(s) || s < 0 || !isInt(c) || c < 0 || !isInt(f) || f < 0 || typeof data !== 'string' || data.length > REPORT_DATA_MAX || !BASE64.test(data)) continue
    if (s !== season) continue
    const key = `${c}:${f}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ season: s, competition: c, fixture: f, data })
  }
  return out
}

/** The save `bytes` hold, checked in the order of §13.6, or the reason it is refused. */
export async function decodeEnvelope(bytes: Uint8Array, caps: SaveCaps = SAVE_CAPS): Promise<OpenedSave | SaveError> {
  if (bytes.length > caps.compressed) return { error: 'oversized', detail: `${bytes.length} bytes, at most ${caps.compressed}` }
  const raw = await gunzipCapped(bytes, caps.decompressed)
  if (raw === 'too-large') return { error: 'too-large', detail: `more than ${caps.decompressed} bytes decompressed` }
  if (raw === 'garbled') return { error: 'garbled', detail: 'not a gzip stream, or one that ends early' }
  let parsed: unknown
  try {
    parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw))
  } catch {
    return { error: 'garbled', detail: 'not JSON' }
  }
  if (!isObj(parsed) || parsed.format !== SAVE_FORMAT) return { error: 'format', detail: 'not a Football Reborn save' }
  if (!isInt(parsed.saveVersion) || parsed.saveVersion < 1) return { error: 'format', detail: 'saveVersion' }
  const migrated = migrateToCurrent(parsed as { saveVersion: number })
  if ('error' in migrated) return { error: migrated.error, detail: `saveVersion ${parsed.saveVersion}, this build reads ${CURRENT_SAVE_VERSION}` }
  const envelope = migrated.envelope as Record<string, unknown>
  const problem = envelopeProblem(envelope)
  if (problem) return { error: 'format', detail: problem }
  const decoded = decodeWorld(envelope.world)
  if ('errors' in decoded) return { error: 'invalid-world', detail: `${decoded.errors[0].code} at ${decoded.errors[0].path}`, worldErrors: decoded.errors }
  const { world: _, reports: rawReports, ...rest } = envelope as unknown as SaveEnvelope
  // `reports` never refuses a save; malformed, stale, duplicate and extra entries are dropped (a version-3 save has none).
  const reports = cleanReports(rawReports, decoded.world.season)
  // the world's almanac names the DNA bank the career opens on (§13.7), and the session's pack is rebuilt from it (with the size
  // and the generated part). A save that an early resume wrote on the official bank for a career of another one names that bank in
  // its world and the official one in its pack; it opens, on the world's bank.
  return { envelope: { ...rest, ...(reports.length ? { reports } : {}) }, world: decoded.world }
}

/** Whether a save made on `fingerprint`'s pack replays on `pack` (§13.7: intakes read the pack's DNA bank). */
export const samePack = (envelope: Pick<SaveEnvelope, 'pack'>, pack: PackIndex): boolean => envelope.pack.fingerprint === pack.fingerprint
