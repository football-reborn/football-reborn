// The label of a season and the season of a supercup. Pure and free of imports.

const ALWAYS: [number, number] = [0, 9999]
const SOVIET: [number, number] = [0, 1991]
const YUGOSLAV: [number, number] = [1950, 1951]

// The years each country's top league ran inside one calendar year, by ISO 3166 code of the club's
// country, or its QID where it has none. A year outside these runs autumn to spring, which is also the
// rule for a country not listed. Checked against the season labels of the Wikipedia tables.
export const CALENDAR_YEARS: Record<string, [number, number][]> = {
  AGO: [[0, 2018]],
  ARG: [[0, 1984], [2014, 2015], [2021, 9999]],
  ARM: [[0, 2011]],
  AUS: [[0, 1988]],
  AZE: [SOVIET],
  BLR: [ALWAYS],
  BGR: [[1949, 1958]],
  BOL: [ALWAYS],
  BRA: [ALWAYS],
  CAN: [ALWAYS],
  CHL: [[0, 2012], [2017, 9999]],
  CHN: [ALWAYS],
  COL: [[0, 1994], [1997, 9999]],
  CZE: [[1949, 1956]],
  DNK: [[0, 1990]],
  ECU: [ALWAYS],
  EST: [ALWAYS],
  FIN: [ALWAYS],
  FRO: [ALWAYS],
  GEO: [SOVIET, [2017, 9999]],
  GHA: [[0, 1960], [1966, 1987], [1999, 2005], [2015, 2018]],
  HRV: [YUGOSLAV],
  HUN: [[1950, 1956], [1963, 1969]],
  IND: [[2014, 2016]],
  IRL: [[2003, 9999]],
  ISL: [ALWAYS],
  JPN: [[0, 1984], [1992, 9999]],
  KAZ: [ALWAYS],
  KGZ: [ALWAYS],
  KOR: [ALWAYS],
  LTU: [ALWAYS],
  LVA: [ALWAYS],
  MDA: [SOVIET, [2017, 2019]],
  NGA: [[0, 2006], [2012, 2018]],
  NOR: [[1961, 9999]],
  NZL: [[0, 2004]],
  PER: [ALWAYS],
  PRK: [ALWAYS],
  POL: [[0, 1961]],
  PRY: [ALWAYS],
  Q36704: [YUGOSLAV],
  ROU: [[1950, 1956]],
  RUS: [[0, 2010]],
  SGP: [[0, 2023]],
  SRB: [YUGOSLAV],
  SUN: [ALWAYS],
  SVK: [[1949, 1956]],
  SWE: [[1959, 9999]],
  THA: [[2009, 9999]],
  TJK: [ALWAYS],
  TKM: [ALWAYS],
  UKR: [SOVIET],
  URY: [[0, 2004], [2016, 9999]],
  USA: [ALWAYS],
  UZB: [ALWAYS],
  VNM: [[0, 1980], [1984, 1987], [1989, 1992], [1995, 1998], [2003, 2022]],
}

// Years a league ran inside one calendar year between two autumn-to-spring seasons, a short league that closed a
// calendar run before an autumn-to-spring season opened that same year, or a country's only season of its kind. A
// one-year label stands here though the calendar table above does not list it.
const YEAR_LABELS: Record<string, [number, number][]> = {
  ARG: [[1985, 1985], [2016, 2016], [2020, 2020]],
  CHL: [[2013, 2013]],
  CIV: [[1998, 2012]],
  CMR: [[1994, 1996], [2012, 2013]],
  COL: [[1995, 1995]],
  DNK: [[1991, 1991]],
  GEO: [[2016, 2016]],
  GHA: [[2019, 2019]],
  HRV: [[1992, 1992]],
  HUN: [[1957, 1957], [1970, 1970]],
  ITA: [[1944, 1944]],
  MNE: [[1950, 1951]],
  NGA: [[2007, 2007], [2019, 2019]],
  SRB: [[1952, 1952]],
  UKR: [[1992, 1992]],
  URY: [[2005, 2005]],
  VNM: [[2023, 2023]],
  VEN: [[2015, 2016]],
  ZAF: [[1971, 1976]],
}

// The tables above are keyed by ISO 3166, and the content pack gives these countries another code.
const ISO_OF_PACK: Record<string, string> = { ANG: 'AGO', BUL: 'BGR', CHI: 'CHL', CRO: 'HRV', DEN: 'DNK', LAT: 'LVA', NGR: 'NGA', PAR: 'PRY', RSA: 'ZAF', URU: 'URY' }

const listed = (table: Record<string, [number, number][]>, country: string | null | undefined, year: number) =>
  (table[ISO_OF_PACK[country ?? ''] ?? country ?? ''] ?? []).some(([from, to]) => year >= from && year <= to)

export const isCalendarYear = (country: string | null | undefined, year: number): boolean => listed(CALENDAR_YEARS, country, year)

/** A one-year label is right for a calendar-year league and for a short league between two calendars. */
export const yearLabelHolds = (country: string | null | undefined, year: number): boolean => isCalendarYear(country, year) || listed(YEAR_LABELS, country, year)

export function seasonLabel(start: number, calendar: boolean): string {
  return calendar ? String(start) : `${start}/${String((start + 1) % 100).padStart(2, '0')}`
}

export const seasonStart = (label: string) => Number(label.slice(0, 4))

const isOneYear = (label: string) => !label.includes('/')
const bySeason = <T extends { season: string }>(rows: T[]) => [...rows].sort((a, b) => seasonStart(a.season) - seasonStart(b.season))

export interface SeasonRow { season: string; club?: number; clubName?: string; apps?: number; goals?: number; conceded?: number; source: string }
export type Half = 'spring' | 'autumn'
/** What a Wikipedia table says of a one-year row: the half of the season its months cover, or the season it states. */
export interface SeasonEvidence { half?: Half; season?: string }
/** `calendar`: a row with no figures, or filled from Sonar, read as the year its calendar-year league ran. */
export type SeasonMoveReason = 'months' | 'label' | 'no-season-before' | 'club-holds-before' | 'club-holds-after' | 'stay-starts' | 'closes-the-season' | 'calendar'
/** `twin`: the row repeated its club's season with the same figures, so the season was counted once (DEC-43). */
export interface SeasonMove { from: string; to: string; club: number; how: SeasonMoveReason; merged: boolean; twin: boolean }

// A row with no figures carries only its label, and a Sonar row takes the label of the period row it filled, so both read
// as their league ran. A table row states its season together with its figures and keeps it.
const LABELLED_BY_RULE = new Set(['period', 'sonar'])

/** A season row the rule labels as a year: no figures, or Sonar's, in a year its league ran inside the calendar. */
const readsAsYear = (row: SeasonRow, country: string | null | undefined): boolean =>
  !isOneYear(row.season) && LABELLED_BY_RULE.has(row.source) && isCalendarYear(country, seasonStart(row.season))

/**
 * A linked row labelled by one year in an autumn-to-spring league, or a period or Sonar row labelled by season in a
 * calendar-year league. A row the owner corrected by hand is his.
 */
export const breaksSeasonRule = (row: SeasonRow, country: string | null | undefined): boolean =>
  row.club !== undefined && row.source !== 'editor' && (isOneYear(row.season) ? !yearLabelHolds(country, seasonStart(row.season)) : readsAsYear(row, country))

/** The season the evidence names. In the first autumn-to-spring year no season closes, so the row opens the next one. */
export function seasonOfEvidence(year: number, { half, season }: SeasonEvidence, country: string | null | undefined): string | undefined {
  if (season) return season
  if (!half) return undefined
  return seasonLabel(half === 'spring' && !isCalendarYear(country, year - 1) ? year - 1 : year, false)
}

const FIGURES = ['apps', 'goals', 'conceded'] as const

const sameFigures = (a: SeasonRow, b: SeasonRow) => FIGURES.every((figure) => a[figure] === b[figure])

/** Two halves of a season add up; two rows with the same figures are one season that two sources both listed. */
function withFigures<R extends SeasonRow>(held: R, row: R): R {
  const sum = { ...held, source: held.source === 'period' ? row.source : held.source }
  if (sameFigures(held, row)) return sum
  for (const figure of FIGURES) if (row[figure] !== undefined) sum[figure] = (held[figure] ?? 0) + row[figure]
  return sum
}

/**
 * Every row that breaks the rule gets its label. A period or Sonar row of a calendar-year league reads as the year its
 * season started. A one-year row gets a season: the table's evidence first, then the rows around it, in career order so
 * that a row decided counts for the next one. A row landing on a season its club holds adds its figures to that row, unless
 * the two hold the same figures; rows that repeated a season before any label moved stay apart, and rows corrected by hand
 * neither move nor take a merge.
 */
export function settleSeasons<R extends SeasonRow>(
  rows: R[],
  stays: { club?: number; from?: number }[],
  country: (row: R) => string | null | undefined,
  evidence: (row: R) => SeasonEvidence | undefined = () => undefined,
): { rows: R[]; moves: SeasonMove[] } {
  const breaking = rows.filter((row) => breaksSeasonRule(row, country(row)))
  if (!breaking.length) return { rows, moves: [] }

  const labels = new Map<R, string>(rows.map((row) => [row, row.season]))
  const reasons = new Map<R, SeasonMoveReason>()
  const place = (row: R, season: string, how: SeasonMoveReason) => { labels.set(row, season); reasons.set(row, how) }

  for (const row of breaking.filter((r) => !isOneYear(r.season))) place(row, String(seasonStart(row.season)), 'calendar')

  for (const row of breaking.filter((r) => !reasons.has(r))) {
    const stated = evidence(row)
    const season = stated && seasonOfEvidence(seasonStart(row.season), stated, country(row))
    if (season) place(row, season, stated.season ? 'label' : 'months')
  }

  for (const row of breaking.filter((r) => !reasons.has(r))) {
    const year = seasonStart(row.season)
    const closes = seasonLabel(year - 1, false), opens = seasonLabel(year, false)
    const holders = (season: string) => rows.filter((other) => other !== row && labels.get(other) === season)
    const clubHolds = (season: string) => holders(season).some((other) => other.club === row.club)
    if (isCalendarYear(country(row), year - 1)) place(row, opens, 'no-season-before')
    else if (clubHolds(closes)) place(row, opens, 'club-holds-before')
    else if (clubHolds(opens)) place(row, closes, 'club-holds-after')
    else if (holders(closes).length && holders(opens).length && stays.some((stay) => stay.club === row.club && stay.from === year)) place(row, opens, 'stay-starts')
    else place(row, closes, 'closes-the-season')
  }

  const settled = new Map<R, R>(rows.filter((row) => !reasons.has(row)).map((row) => [row, row]))
  const moves: SeasonMove[] = []
  for (const row of breaking) {
    const to = labels.get(row)!
    const holder = [...settled].find(([, held]) => held.season === to && held.club === row.club && held.source !== 'editor')
    if (holder) settled.set(holder[0], withFigures(holder[1], row))
    else settled.set(row, { ...row, season: to })
    moves.push({ from: row.season, to, club: row.club!, how: reasons.get(row)!, merged: holder !== undefined, twin: holder !== undefined && sameFigures(holder[1], row) })
  }
  return { rows: bySeason(rows.filter((row) => settled.has(row)).map((row) => settled.get(row)!)), moves }
}

/** The names each supercup goes by in the dated honours. */
export const SUPERCUP_NAMES: Record<string, string[]> = {
  'UEFA Super Cup': ['European Super Cup', 'European/UEFA Super Cup', 'European Super Cup/UEFA Super Cup', 'European Supercup', 'UEFA Supercup'],
  'Supercoppa Italiana': ['Italian Supercup', 'Italian Super Cup'],
  'Supercopa de España': ['Spanish Supercup', 'Spanish Super Cup'],
  'DFL-Supercup': ['DFB-Supercup', 'DFL/Franz Beckenbauer Supercup', 'DFL-/Franz Beckenbauer Supercup', 'Franz Beckenbauer Supercup', 'German Supercup'],
  'Community Shield': ['FA Charity Shield', 'FA Community Shield', 'FA Charity/Community Shield', 'FA Charity / Community Shield', 'FA Charity Shield/FA Community Shield', 'Charity Shield'],
}

const foldName = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** Drops a footnote, a leading count and a trailing "winner", so `1 La Liga` and `Serie A Winners` read as their competition. */
export function honourKey(name: string): string {
  return foldName(name.replace(/\[\d+\]/g, ' ').replace(/\(\s*\)/g, ' ').replace(/^\d+\s+(?!Summer)/, ''))
    .replace(/( (winners?|champions?|titles?))+$/, '')
}

// Each table of names is read into its map on the first lookup, so a bundle that never looks a name up leaves the
// table out (the game's worker reaches this file for `seasonStart` alone, and a name of a supercup may be a person's).
let supercupKeys: Map<string, string> | undefined

export const supercupOf = (name: string): string | null =>
  (supercupKeys ??= new Map(Object.entries(SUPERCUP_NAMES).flatMap(([competition, names]) => [competition, ...names].map((name): [string, string] => [honourKey(name), competition]))))
    .get(honourKey(name)) ?? null

// The last Spanish edition played in August was in 2018 and the next in January 2020, so none was played in 2019.
const SUPERCOPA_CLOSES_FROM = 2019

/** A supercup opens the season of its year, but the Spanish one moved to January and sits inside the season running. */
export function supercupSeason(competition: string, label: string): string {
  if (!isOneYear(label)) return label
  const year = Number(label)
  return seasonLabel(competition === 'Supercopa de España' && year >= SUPERCOPA_CLOSES_FROM ? year - 1 : year, false)
}

// The national supercups outside `honourOptions` (DEC-43), by the country whose league decides their season, with the
// other names each goes by in the honours. The league's rule of that year applies: a calendar year keeps the year, and
// any other year, a short league's included, gives the season the supercup opens. Continental and bilateral supercups,
// competitions named "Super" or "Shield" that are not supercups, state supercups and other sports stay out.
export const NATIONAL_SUPERCUPS: Record<string, { country: string; names?: string[] }> = {
  'Supertaça Cândido de Oliveira': { country: 'PRT', names: ['Portuguese Supercup', 'Supertaça Cândido de Oliveira winner () with Porto'] },
  'Trophée des Champions': { country: 'FRA', names: ['French Supercup', 'Challenge des Champions'] },
  'Russian Super Cup': { country: 'RUS', names: ['Russian Super Cup winner (, ) with Lokomotiv Moscow', 'Russian Super Cup winner in'] },
  'Turkish Super Cup': { country: 'TUR', names: ['Süper Kupa', 'Presidential Cup', 'President Cup'] },
  'Johan Cruyff Shield': {
    country: 'NLD',
    names: [
      'Johan Cruijff Shield', 'Dutch Supercup', 'Dutch Super Cup', 'Dutch Super Cup (in 1996 rebranded as Johan Cruyff Shield)', 'Dutch Super Cup (later renamed Johan Cruyff Shield)',
      'Dutch Super Cup (in 1996 renamed to Johan Cruyff Shield)', 'Dutch Super Cup (in 1996 renamed as Johan Cruijff Shield)', 'Dutch Super Cup (later renamed Johan Cruijff Shield)',
    ],
  },
  'Belgian Super Cup': { country: 'BEL', names: ['Belgian Supercup'] },
  'Egyptian Super Cup': { country: 'EGY' },
  'Ukrainian Super Cup': { country: 'UKR', names: ['Ukrainian Supercup'] },
  'Supercupa României': { country: 'ROU', names: ['Romanian Supercup'] },
  'Bulgarian Supercup': { country: 'BGR', names: ['Bulgarian Super Cup', 'Bulgarian Supercup (1)'] },
  'Greek Super Cup': { country: 'GRC' },
  'Croatian Super Cup': { country: 'HRV', names: ['Croatian Supercup', 'Croatian Football Super Cup'] },
  'Polish Super Cup': { country: 'POL' },
  'Austrian Supercup': { country: 'AUT', names: ['Austrian Super Cup'] },
  'Czech Supercup': { country: 'CZE', names: ['Czech Republic Football Supercup', 'Czech-Slovak Supercup', 'Czechoslovak Supercup'] },
  'Hungarian Super Cup': { country: 'HUN', names: ['Szuperkupa'] },
  'Swiss Super Cup': { country: 'CHE' },
  'Danish Super Cup': { country: 'DNK' },
  'Slovak Super Cup': { country: 'SVK' },
  'Slovenian Supercup': { country: 'SVN' },
  'Bosnian Supercup': { country: 'BIH' },
  'Moldovan Super Cup': { country: 'MDA', names: ['Moldovan Supercup', 'Moldovan Super Cup (1)'] },
  'Georgian Super Cup': { country: 'GEO' },
  'Armenian Supercup': { country: 'ARM' },
  'Israel Super Cup': { country: 'ISR', names: ['Israeli Super Cup'] },
  'Cypriot Super Cup': { country: 'CYP', names: ['Cyprus Super Cup', 'Cypriot Supercup', 'Cypriot Super Cup winner at APOEL in', 'Cyprus FA Shield'] },
  'Maltese Super Cup': { country: 'MLT' },
  'Copa Eva Duarte': { country: 'ESP', names: ['Copa de Oro Argentina/Copa Eva Duarte'] },
  'Supercoppa Primavera': { country: 'ITA' },
  'DFV-Supercup': { country: 'DDR' },
  'Yugoslav Super Cup': { country: 'Q36704' },
  'Saudi Super Cup': { country: 'SAU' },
  'UAE Super Cup': { country: 'ARE', names: ['Arabian Gulf Super Cup'] },
  'Qatar Super Cup': { country: 'QAT', names: ['Qatari Super Cup'] },
  'Kuwait Super Cup': { country: 'KWT' },
  'Iranian Super Cup': { country: 'IRN' },
  'Libyan Super Cup': { country: 'LBY' },
  'Tunisian Super Cup': { country: 'TUN' },
  'Campeón de Campeones': { country: 'MEX' },
  'Supercopa MX': { country: 'MEX' },
  'Supercopa de la Liga MX': { country: 'MEX' },
  'Supercopa Argentina': { country: 'ARG' },
  'Trofeo de Campeones': { country: 'ARG', names: ['Trofeo de Campeones de la Liga Profesional', 'Trofeo de Campeones de la Superliga Argentina'] },
  'Supercopa Internacional': { country: 'ARG' },
  'Supercopa de Chile': { country: 'CHL' },
  'Ghana Super Cup': { country: 'GHA' },
  'Nigerian Super Cup': { country: 'NGA' },
  'DR Congo Super Cup': { country: 'COD' },
  'Supertaça de Angola': { country: 'AGO' },
  'Hong Kong Community Shield': { country: 'HKG' },
  'Singapore Community Shield': { country: 'SGP' },
  'Vietnamese Super Cup': { country: 'VNM' },
  'Japanese Super Cup': { country: 'JPN', names: ['Xerox Super Cup'] },
  'Korean Super Cup': { country: 'KOR', names: ['K League Super Cup'] },
  'Chinese FA Super Cup': { country: 'CHN', names: ['Chinese Super Cup'] },
  'Supercopa do Brasil': { country: 'BRA' },
  'Superliga Colombiana': { country: 'COL' },
  'Supercopa Uruguaya': { country: 'URY' },
  'Supercopa Paraguay': { country: 'PRY' },
  'Supercopa Ecuador': { country: 'ECU' },
  'Svenska Supercupen': { country: 'SWE', names: ['Swedish Super Cup', 'Supercupen'] },
  'Mesterfinalen': { country: 'NOR', names: ['Superfinalen', 'Superfinalen / Mesterfinalen', 'Norwegian Superfinal'] },
  'Belarusian Super Cup': { country: 'BLR' },
  'Kazakhstan Super Cup': { country: 'KAZ' },
  'Uzbekistan Super Cup': { country: 'UZB' },
  'Tajik Supercup': { country: 'TJK' },
  'Lithuanian Supercup': { country: 'LTU', names: ['Lithuanian Super Cup'] },
  'Soviet Super Cup': { country: 'SUN', names: ['USSR Super Cup'] },
  "President of Ireland's Cup": { country: 'IRL' },
}

let nationalKeys: Map<string, string> | undefined

export const nationalSupercupOf = (name: string): string | null =>
  (nationalKeys ??= new Map(Object.entries(NATIONAL_SUPERCUPS).flatMap(([competition, { names = [] }]) => [competition, ...names].map((name): [string, string] => [honourKey(name), competition]))))
    .get(honourKey(name)) ?? null

/** The label an honour reads as: a supercup's season by its rule, any other honour's label as it stands. */
export function awardSeason(name: string, label: string): string {
  const cup = supercupOf(name)
  if (cup) return supercupSeason(cup, label)
  const national = nationalSupercupOf(name)
  if (!national) return label
  const year = seasonStart(label), calendar = isCalendarYear(NATIONAL_SUPERCUPS[national].country, year)
  return isOneYear(label) || calendar ? seasonLabel(year, calendar) : label
}

export interface SeasonAward { name: string; season: string; source: string }
export interface AwardMove { name: string; from: string; to: string; dropped: boolean }

/** Every supercup in its season, one row per name and season. A row the owner corrected by hand stays as it is. */
export function settleAwards<A extends SeasonAward>(awards: A[]): { awards: A[]; moves: AwardMove[] } {
  const seasonOf = (award: A) => (award.source === 'editor' ? award.season : awardSeason(award.name, award.season))
  const key = (name: string, season: string) => `${name}|${season}`
  const held = new Set(awards.filter((award) => seasonOf(award) === award.season).map((award) => key(award.name, award.season)))
  const moves: AwardMove[] = []
  const settled = awards.flatMap((award) => {
    const to = seasonOf(award)
    if (to === award.season) return [award]
    const dropped = held.has(key(award.name, to))
    held.add(key(award.name, to))
    moves.push({ name: award.name, from: award.season, to, dropped })
    return dropped ? [] : [{ ...award, season: to }]
  })
  return moves.length ? { awards: bySeason(settled), moves } : { awards, moves }
}
