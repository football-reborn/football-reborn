// The names of leagues, divisions and cups. Plain TypeScript, so the node tests that read the news page load it.
import { divisionLeague, divisionTier, leagueArea, leagueOwnName } from '../app/world-shape.ts'
import type { Key } from '../i18n/en.ts'
import { t } from '../i18n/t.ts'
import type { CupId, ClubRowView } from '../worker/protocol.ts'

/** A league's name: the almanac's own name for its area, else the area's name. */
export const leagueName = (league: number): string => leagueOwnName(league) ?? t(`league.${leagueArea(league)}` as Key)

/** A league's name in a phrase, the almanac's own name unchanged. */
export const leagueGenitive = (league: number): string => leagueOwnName(league) ?? t(`league.genitive.${leagueArea(league)}` as Key)

/** The name of a league's division by its tier: Liga Prima (0) or Liga Secunda (1) of the league. */
export const divisionName = (league: number, tier: number): string =>
  t(`division.${tier}` as Key, { league: leagueGenitive(league) })

/** divisionName from the division's id. */
export const divisionText = (division: number): string => divisionName(divisionLeague(division), divisionTier(division))

/** A cup's name: a league's own cup by its league, or Calix Victorum or Calix Bellatorum. */
export const cupName = (cup: CupId): string =>
  cup.kind === 'league' ? t('news.cup.league', { league: leagueGenitive(cup.league) }) : t(`news.cup.continental-${cup.cup}` as Key)

/** WM-131: the first cup competition, a league's own cup; the two continental cups follow the four league cups. */
export const FIRST_CUP = 8

/** The cup of a competition from FIRST_CUP on. */
export const cupOf = (competition: number): CupId => competition < FIRST_CUP + 4
  ? { kind: 'league', league: competition - FIRST_CUP }
  : { kind: 'continental', cup: (competition - FIRST_CUP - 4) as 0 | 1 }

/** WM-148's competition: a division 0–7 by its league and tier, read from the club list, or a cup 8–13. */
export function competitionText(clubs: readonly ClubRowView[], competition: number): string {
  if (competition >= FIRST_CUP) return cupName(cupOf(competition))
  const club = clubs.find((c) => c.division === competition)
  if (!club) return t('almanac.league-title')
  const tiers = [...new Set(clubs.filter((c) => c.league === club.league).map((c) => c.division))].sort((a, b) => a - b)
  return divisionName(club.league, tiers.indexOf(competition))
}

/** A division after its league's name ("Europe, Liga Prima Europa"); an own area's division already says the area's name. */
export const leagueDivision = (league: number, tier: number): string =>
  leagueOwnName(league) === null ? `${leagueName(league)}, ${divisionName(league, tier)}` : divisionName(league, tier)
