// The competition label's words: each match's kind (a league's division, a national cup, an international cup, a friendly), the
// competition's name and the round, for the label component (CompetitionLabel) and the news page's label rows. Plain TypeScript, so
// the node tests that read the news page load it.
import type { Key } from '../i18n/en.ts'
import { t } from '../i18n/t.ts'
import { CUP_DATES, FRIENDLY_COMPETITION, type CupId, type CupStageName } from '../worker/protocol.ts'
import { cupSteps } from './cup-steps.ts'
import { FIRST_CUP, cupName, cupOf, divisionText } from './competition-names.ts'

export type CompetitionKind = 'league' | 'national' | 'international' | 'friendly'

/** A match's competition as its label shows it: the kind, the competition's name and the round. */
export interface CompetitionTag { kind: CompetitionKind; name: string; round: string }

/** A league match of `division` on matchday `matchday`. */
export const leagueTag = (division: number, matchday: number): CompetitionTag => ({
  kind: 'league', name: divisionText(division), round: t('comp.matchday', { matchday }),
})

/** A cup's kind: a league cup is national, Calix Victorum and Calix Bellatorum international. */
export const cupKind = (cup: CupId): CompetitionKind => (cup.kind === 'league' ? 'national' : 'international')

/** A cup match at `stage`; a group match names its group date when known. */
export const cupTag = (cup: CupId, stage: CupStageName, groupDate?: number): CompetitionTag => ({
  kind: cupKind(cup), name: cupName(cup),
  round: stage === 'group' && groupDate ? t('comp.group-date', { n: groupDate }) : t(`comp.stage.${stage}` as Key),
})

/** A friendly of the summer window, on window day `day` when given. */
export const friendlyTag = (day?: number | null): CompetitionTag => ({ kind: 'friendly', name: t('comp.friendly'), round: day ? t('comp.window-day', { day }) : '' })

/**
 * A played match's label from its competition (§5.3: a division, a league cup from 8, the continental cups 12 and 13, the friendly
 * 14) and its round: a cup match's stage is the cup's step on that date.
 */
export function competitionTag(competition: number, round: { kind: 'league'; matchday: number } | { kind: 'cup'; date: number } | { kind: 'friendly'; day: number }): CompetitionTag {
  if (round.kind === 'friendly' || competition === FRIENDLY_COMPETITION) return friendlyTag(round.kind === 'friendly' ? round.day : undefined)
  const date = round.kind === 'league' ? round.matchday : round.date
  if (competition < FIRST_CUP) return leagueTag(competition, date)
  const cup = cupOf(competition)
  const groups: readonly number[] = CUP_DATES.groups
  if (cup.kind === 'league') {
    const step = cupSteps(cup).find((x) => x.date === date)
    return cupTag(cup, step?.stage ?? 'final')
  }
  const group = groups.indexOf(date)
  if (group >= 0) return cupTag(cup, 'group', group + 1)
  return cupTag(cup, date === CUP_DATES.semiFinals ? 'semi-final' : 'final')
}
