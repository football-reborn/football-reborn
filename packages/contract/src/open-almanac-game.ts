// an Open Football Almanac's built file (`build/almanac.json`) as the game's data, by the contract's checks: the reader
// (readOpenAlmanac), validateContentPack, the runtime pack and its header check, and each player's Almanac entry by the block rule.
// The build script reads the official almanac through it at build time, the game's worker reads a community almanac through it
// once downloaded, so both meet the same refusals:
// - `format`: no built almanac of format 1.x, or no fingerprint;
// a league of fewer than 20 clubs is no refusal: New Career's world size generates the clubs, players and coaches a world lacks
// (WM-250…WM-252);
// - `invalid`: any other check fails; the message is the first problem's.
import { ALMANAC_BLOCK_SIZE, validateAlmanacBlock, type AlmanacError, type AlmanacLegend } from './almanac.ts'
import { almanacClubs, type AlmanacClubs } from './almanac-clubs.ts'
import { checkRuntimePack } from './header.ts'
import { readOpenAlmanac, type OpenAlmanacRead } from './open-almanac.ts'
import { buildRuntimePack } from './runtime.ts'
import type { ContractError, RuntimePack } from './schema.ts'
import { validateContentPack } from './validate.ts'

/** A built file's fingerprint: SHA-256 over its folder's files (format decision 4), written `sha256:<64 hex>`. */
export const FINGERPRINT_PATTERN = /^sha256:[0-9a-f]{64}$/

export type OpenAlmanacRefusal = 'format' | 'invalid'

/** What the game plays from an almanac: the runtime pack, each legend's pack clubs (WM-144) and each player's Almanac entry. */
export interface OpenAlmanacGame {
  name: string
  fingerprint: string
  /** The manifest's year: the Almanac's "today". */
  year: number
  runtime: RuntimePack
  clubs: AlmanacClubs
  legends: ReadonlyMap<number, AlmanacLegend>
  read: OpenAlmanacRead
}

export type OpenAlmanacGameResult =
  | { ok: true; game: OpenAlmanacGame }
  | { ok: false; reason: OpenAlmanacRefusal; message: string; problems: (ContractError | AlmanacError)[] }

const refuse = (reason: OpenAlmanacRefusal, message: string, problems: (ContractError | AlmanacError)[] = []): OpenAlmanacGameResult => ({ ok: false, reason, message, problems })

/** The game's data of a built almanac, or the refusal with its reason and the first problem's message. */
export function openAlmanacGame(built: unknown): OpenAlmanacGameResult {
  let read: OpenAlmanacRead
  try {
    read = readOpenAlmanac(built)
  } catch (e) {
    return refuse('format', (e as Error).message)
  }
  const doc = built as { fingerprint?: unknown; manifest: { name?: unknown } }
  if (typeof doc.fingerprint !== 'string' || !FINGERPRINT_PATTERN.test(doc.fingerprint)) return refuse('format', 'the build carries no fingerprint (sha256:<64 hex>)')
  const errors = validateContentPack(read.pack)
  const others = errors.filter((e) => e.code !== 'league')
  if (others.length) return refuse('invalid', others[0].message, others)
  const clubIds = new Set<number>(read.pack.clubs.map((c) => c.id as number))
  const legends = [...read.almanac.legends.values()].sort((a, b) => a.id - b.id)
  const blockErrors: AlmanacError[] = []
  for (let i = 0; i < legends.length && !blockErrors.length; i += ALMANAC_BLOCK_SIZE) {
    blockErrors.push(...validateAlmanacBlock({ almanacVersion: 1, block: '000', legends: legends.slice(i, i + ALMANAC_BLOCK_SIZE) }, clubIds))
  }
  if (blockErrors.length) return refuse('invalid', blockErrors[0].message, blockErrors)
  const runtime = buildRuntimePack(read.pack, read.almanac)
  const header = checkRuntimePack(runtime).filter((e) => e.code !== 'league')
  if (header.length) return refuse('invalid', header[0].message, header)
  return {
    ok: true,
    game: {
      name: typeof doc.manifest.name === 'string' ? doc.manifest.name : '', fingerprint: doc.fingerprint, year: read.almanac.today,
      runtime, clubs: almanacClubs(legends, read.pack.generatedAt), legends: read.almanac.legends, read,
    },
  }
}
