// a person's and a club's sources, one typed list: a type, a reference and an optional note
// (specs/contract-sources.tsv).

export const SOURCE_TYPES = ['wikidata', 'wikipedia', 'transfermarkt', 'other'] as const
export type SourceType = (typeof SOURCE_TYPES)[number]
export interface Source { type: SourceType; reference: string; note?: string }

/** A Wikidata QID: Q and its digits, with no leading zero. */
export const QID_PATTERN = /^Q[1-9][0-9]*$/

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const hostOf = (reference: string): string | null => {
  try {
    const url = new URL(reference)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    return url.pathname.length > 1 ? url.hostname.toLowerCase() : null
  } catch {
    return null
  }
}
const isWikipediaLink = (reference: string) => /\.wikipedia\.org$/.test(hostOf(reference) ?? '')
const isTransfermarktLink = (reference: string) => /(^|\.)transfermarkt(\.[a-z]{2,3}){1,2}$/.test(hostOf(reference) ?? '')

/** Why one row cannot ship, or null: a type off the list, a reference its type does not take, or a note that is no text. */
export function sourceError(row: unknown): string | null {
  if (typeof row !== 'object' || row === null || Array.isArray(row)) return 'is not an object'
  const { type, reference, note } = row as Record<string, unknown>
  if (!SOURCE_TYPES.includes(type as SourceType)) return `type ${String(type)} is not one of ${SOURCE_TYPES.join(', ')}`
  const ref = text(reference)
  if (!ref) return `${String(type)} has no reference`
  if (type === 'wikidata' && !QID_PATTERN.test(ref)) return `${ref} is not a Wikidata QID`
  if (type === 'wikipedia' && !isWikipediaLink(ref)) return `${ref} is not a link to a Wikipedia page`
  if (type === 'transfermarkt' && !isTransfermarktLink(ref)) return `${ref} is not a link to a Transfermarkt page`
  if (note !== undefined && note !== null && typeof note !== 'string') return 'has a note that is not text'
  return null
}

/**
 * The Wikidata QID a person or a club holds, read from its sources; null when it holds none. A pack before v13 held it as a
 * person's `provenance.wikidataQid` or a club's `wikidataQid`, and the scripts read that shape too, until the committed pack
 * is v13.
 */
export function qidOf(holder: unknown): string | null {
  if (!holder || typeof holder !== 'object') return null
  const h = holder as Record<string, any>
  if (Array.isArray(h.sources)) return text(h.sources.find((row: any) => row?.type === 'wikidata')?.reference) || null
  return text(h.provenance?.wikidataQid ?? h.wikidataQid) || null
}
