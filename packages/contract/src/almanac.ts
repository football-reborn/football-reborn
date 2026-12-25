// The Almanac files (DEC-29): each legend's career in <block>.json of the bank's almanac folder, outside the
// content pack and the runtime pack, so a legend's page reads one small file and start-up reads none.
// Only career numbers live here; every key is listed below, so a game rating cannot enter (P3). This file imports nothing.

export interface AlmanacError { code: 'almanac'; message: string }

export const ALMANAC_VERSION = 1
export const ALMANAC_BLOCK_SIZE = 100

/** `table` a Wikipedia season table, `sonar` a value kept by the sum check, `period` the club known by period only, `editor` a row changed or added by hand. */
export type AlmanacSource = 'table' | 'sonar' | 'period' | 'editor'

/** Exactly one of `club`, an id in the pack's clubs, and `clubName`, a club outside the pack. */
interface ClubRef { club?: number; clubName?: string }
export interface AlmanacSeason extends ClubRef {
  /** `1995/96`, or `1995` in a league played in the calendar year. */
  season: string
  apps?: number
  goals?: number
  conceded?: number
  source: AlmanacSource
  /** Played after the professional career ended, past a gap of three seasons or more: a one-off or a comeback. */
  comeback?: true
}
/** A club stay as Wikidata states it; `apps` and `goals` are the stay's total, never spread over its seasons. */
export interface AlmanacStay extends ClubRef {
  from?: number
  to?: number
  apps?: number
  goals?: number
  /** Repeated at another club with the same years and numbers: the numbers stay out until a source settles it. */
  review?: true
}
export interface AlmanacNationalYear { year: number; apps?: number; goals?: number; conceded?: number; source: 'table' | 'period' | 'editor' }
export interface AlmanacNationalTeam { team: string; from?: number; to?: number; apps?: number; goals?: number; years: AlmanacNationalYear[] }
export interface AlmanacAward { name: string; season: string; team?: string; source: 'wikipedia' | 'wikidata' | 'editor' | 'sonar' }
export interface AlmanacLegend { id: number; seasons: AlmanacSeason[]; stays: AlmanacStay[]; national: AlmanacNationalTeam[]; awards: AlmanacAward[] }
export interface AlmanacBlock { almanacVersion: typeof ALMANAC_VERSION; block: string; legends: AlmanacLegend[] }
export interface AlmanacIndexEntry { block: string; first: number; last: number }
export interface AlmanacIndex { almanacVersion: typeof ALMANAC_VERSION; sourceGeneratedAt: string; legends: number; blocks: AlmanacIndexEntry[] }

type Doc = Record<string, unknown>
const isDoc = (v: unknown): v is Doc => typeof v === 'object' && v !== null && !Array.isArray(v)
const isCount = (v: unknown) => Number.isInteger(v) && (v as number) >= 0
const SEASON_LABEL = /^\d{4}(\/\d{2})?$/
const BLOCK_NAME = /^\d{3,}$/
const FIGURES = ['apps', 'goals', 'conceded'] as const

const KEYS = {
  season: ['season', 'club', 'clubName', 'apps', 'goals', 'conceded', 'source', 'comeback'],
  stay: ['club', 'clubName', 'from', 'to', 'apps', 'goals', 'review'],
  team: ['team', 'from', 'to', 'apps', 'goals', 'years'],
  year: ['year', 'apps', 'goals', 'conceded', 'source'],
  award: ['name', 'season', 'team', 'source'],
  legend: ['id', 'seasons', 'stays', 'national', 'awards'],
}

/** Every reason the block cannot reach a legend's page; `clubIds` also checks each club reference. */
export function validateAlmanacBlock(input: unknown, clubIds?: ReadonlySet<number>): AlmanacError[] {
  const errors: AlmanacError[] = []
  const fail = (message: string) => errors.push({ code: 'almanac', message })
  if (!isDoc(input)) return [{ code: 'almanac', message: 'almanac block is not an object' }]
  if (input.almanacVersion !== ALMANAC_VERSION) fail(`almanacVersion ${String(input.almanacVersion)}, expected ${ALMANAC_VERSION}`)
  if (typeof input.block !== 'string' || !BLOCK_NAME.test(input.block) || !Array.isArray(input.legends)) {
    fail('almanac block needs a block name and a legends array')
    return errors
  }
  if (input.legends.length > ALMANAC_BLOCK_SIZE) fail(`block ${input.block} holds ${input.legends.length} legends, the limit is ${ALMANAC_BLOCK_SIZE}`)

  const onlyKeys = (doc: Doc, keys: string[], who: string) => {
    for (const key of Object.keys(doc)) if (!keys.includes(key)) fail(`${who} carries the unknown key ${key}`)
  }
  const wholeNumbers = (doc: Doc, keys: readonly string[], who: string) => {
    for (const key of keys) if (doc[key] !== undefined && !isCount(doc[key])) fail(`${who} ${key} is not a whole number: ${String(doc[key])}`)
  }
  const clubRef = (doc: Doc, who: string) => {
    if (doc.club === undefined && doc.clubName === undefined) fail(`${who} needs a club`)
    if (doc.club !== undefined && doc.clubName !== undefined) fail(`${who} names one club, not two: keep club or clubName`)
    if (doc.club !== undefined && clubIds && !clubIds.has(doc.club as number)) fail(`${who} names missing club ${String(doc.club)}`)
    if (doc.clubName !== undefined && (typeof doc.clubName !== 'string' || !doc.clubName)) fail(`${who} has an empty club name`)
  }
  const sourcedFigures = (doc: Doc, sources: readonly string[], who: string) => {
    const figures = FIGURES.filter((f) => doc[f] !== undefined)
    if (!sources.includes(doc.source as string)) fail(`${who} has the source ${String(doc.source)}`)
    else if (doc.source === 'period' && figures.length) fail(`${who} is a period row and carries ${figures.join(', ')}`)
    else if (doc.source !== 'period' && doc.source !== 'editor' && figures.length === 0) fail(`${who} needs a number for the source ${String(doc.source)}`)
    wholeNumbers(doc, FIGURES, who)
  }

  let previous = -Infinity
  for (const legend of input.legends) {
    if (!isDoc(legend) || !isCount(legend.id)) { fail('a legend needs an id'); continue }
    const who = `legend ${String(legend.id)}`
    onlyKeys(legend, KEYS.legend, who)
    if ((legend.id as number) <= previous) fail(`${who} is not in id order`)
    previous = legend.id as number
    const lists = [legend.seasons, legend.stays, legend.national, legend.awards]
    if (!lists.every((l) => Array.isArray(l) && l.every(isDoc))) { fail(`${who} needs seasons, stays, national and awards arrays of objects`); continue }
    const [seasons, stays, national, awards] = lists as Doc[][]
    for (const row of seasons) {
      const rowWho = `${who} season ${String(row.season)}`
      onlyKeys(row, KEYS.season, rowWho)
      if (typeof row.season !== 'string' || !SEASON_LABEL.test(row.season)) fail(`${who} has the season label ${String(row.season)}: write 1995/96, or 1995 for a league played in the calendar year`)
      clubRef(row, rowWho)
      sourcedFigures(row, ['table', 'sonar', 'period', 'editor'], rowWho)
      if (row.comeback !== undefined && row.comeback !== true) fail(`${rowWho} has comeback ${String(row.comeback)}: write true or leave it out`)
    }
    for (const stay of stays) {
      const stayWho = `${who} stay ${String(stay.club ?? stay.clubName)}`
      onlyKeys(stay, KEYS.stay, stayWho)
      clubRef(stay, stayWho)
      wholeNumbers(stay, ['from', 'to', 'apps', 'goals'], stayWho)
      if (stay.review === true && (stay.apps !== undefined || stay.goals !== undefined)) fail(`${stayWho} is on the review list and carries numbers`)
    }
    for (const team of national) {
      const teamWho = `${who} national team ${String(team.team)}`
      onlyKeys(team, KEYS.team, teamWho)
      wholeNumbers(team, ['from', 'to', 'apps', 'goals'], teamWho)
      if (typeof team.team !== 'string' || !team.team || !Array.isArray(team.years) || !team.years.every(isDoc)) { fail(`${teamWho} needs a name and years`); continue }
      for (const year of team.years as Doc[]) {
        onlyKeys(year, KEYS.year, teamWho)
        if (!isCount(year.year)) fail(`${teamWho} has the year ${String(year.year)}`)
        sourcedFigures(year, ['table', 'period', 'editor'], `${teamWho} ${String(year.year)}`)
      }
    }
    for (const award of awards) {
      onlyKeys(award, KEYS.award, who)
      if (typeof award.name !== 'string' || !award.name || typeof award.season !== 'string' || !SEASON_LABEL.test(award.season)) fail(`${who} has the honour ${String(award.name)} ${String(award.season)}: it needs a name and a season such as 1995/96 or 1995`)
      if (!['wikipedia', 'wikidata', 'editor', 'sonar'].includes(award.source as string)) fail(`${who} award ${String(award.name)} has the source ${String(award.source)}`)
    }
  }
  return errors
}

export function validateAlmanacIndex(input: unknown): AlmanacError[] {
  const errors: AlmanacError[] = []
  const fail = (message: string) => errors.push({ code: 'almanac', message })
  if (!isDoc(input)) return [{ code: 'almanac', message: 'almanac index is not an object' }]
  if (input.almanacVersion !== ALMANAC_VERSION) fail(`almanacVersion ${String(input.almanacVersion)}, expected ${ALMANAC_VERSION}`)
  if (!Array.isArray(input.blocks) || !input.blocks.every(isDoc)) { fail('almanac index needs a blocks array'); return errors }
  let previous = -Infinity
  for (const entry of input.blocks as Doc[]) {
    if (typeof entry.block !== 'string' || !BLOCK_NAME.test(entry.block) || !isCount(entry.first) || !isCount(entry.last) || (entry.first as number) > (entry.last as number)) {
      fail(`block ${String(entry.block)} needs a name and an id range`)
      continue
    }
    if ((entry.first as number) <= previous) fail(`block ${entry.block} and the block before it overlap`)
    previous = entry.last as number
  }
  return errors
}

/** The file holding a legend's block, by binary search of the index; null when no block covers the id. */
export function almanacBlockFile(index: AlmanacIndex, legendId: number): string | null {
  let low = 0, high = index.blocks.length - 1
  while (low <= high) {
    const middle = (low + high) >> 1
    const entry = index.blocks[middle]
    if (legendId < entry.first) high = middle - 1
    else if (legendId > entry.last) low = middle + 1
    else return `${entry.block}.json`
  }
  return null
}
