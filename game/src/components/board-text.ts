// WM-280…WM-286: the board's words in the game, shared by the Board page, page 100, the sacking sheet, Season complete and the
// news. An objective names the lowest place that meets it, and a Liga Secunda's levels 1 and 3 read in its own words; a world
// without a Liga Secunda gives places only. Each term reads by the sign of its value, never by the number (P7). The confidence
// reads as a number out of 100, and an objective naming a place reads "top N".
import { divisionTier } from '../app/world-shape.ts'
import type { Key } from '../i18n/en.ts'
import { t } from '../i18n/t.ts'
import { listText } from '../news/templates.ts'
import { para } from './news-page.ts'
import { bar, gap, type TtRow } from './terminal.ts'
import type { BoardTerms, CupObjective, ObjectiveLevel, SackReason, UserBoardView } from '../worker/protocol.ts'

/** WM-280: the key suffix of an objective's words in `division`'s tier. */
function tierSuffix(level: ObjectiveLevel, division: number): string {
  const secunda = divisionTier(division) === 1
  if (secunda && (level === 1 || level === 3)) return '.secunda'
  if (!secunda && level === 3) return '.none'
  return ''
}

/** WM-280: a league objective in words, `place` the lowest place that meets it. */
export function objectiveText(level: ObjectiveLevel, place: number, division: number): string {
  return t(`board.objective.${level}${tierSuffix(level, division)}` as Key, { place })
}

/** WM-280: a league objective's short form, for Home's Board row and the reasons of a sacking. */
export function objectiveShort(level: ObjectiveLevel, place: number, division: number): string {
  return t(`board.objective-short.${level}${tierSuffix(level, division)}` as Key, { place })
}

/** Home's Season objectives row: the league objective and the cup objective in short words on one line. */
export function seasonObjectivesText(board: Pick<UserBoardView, 'league' | 'place' | 'cup'>, division: number): string {
  const league = t('board.row.league', { objective: objectiveShort(board.league, board.place, division) })
  return board.cup === null ? league : `${league} · ${t('board.row.cup', { cup: t(`board.cup-short.${board.cup}` as Key) })}`
}

/** WM-281: the board's confidence as the number out of 100 and its spoken label. */
export function confidenceText(outOf100: number): { text: string; label: string } {
  const text = t('board.confidence-value', { value: outOf100 })
  return { text, label: `${text}, ${t('board.confidence-aria', { value: outOf100 })}` }
}

/** WM-280: the cup objective, or none. */
export function cupObjectiveText(cup: CupObjective | null): string {
  return cup === null ? t('board.cup.none') : t(`board.cup.${cup}` as Key)
}

/** WM-281: a term's sign: positive, level or negative. */
export function termSign(points: number): 'up' | 'level' | 'down' {
  return points > 0 ? 'up' : points < 0 ? 'down' : 'level'
}

/** WM-281: what a board term says, by its sign alone. */
export function termText(kind: keyof BoardTerms, points: number): string {
  return t(`board.term.${kind}.${termSign(points)}` as Key)
}

/** WM-282, WM-283, WM-286: one reason a board weighed, in its record's order. */
export function reasonText(r: SackReason, division: number, clubs: number): string {
  switch (r.kind) {
    case 'results': case 'place': case 'fans': case 'money': return t(`board.reason.${r.kind}` as Key)
    case 'league-objective': {
      const place = [1, 3, clubs / 2, clubs - 3][r.objective]
      return t('board.reason.league-objective', { objective: objectiveShort(r.objective, place, division) })
    }
    case 'relegated': return t('board.reason.relegated')
    case 'cup-objective': return t('board.reason.cup-objective', { cup: t(`board.reason.cup.${r.objective}` as Key) })
    case 'budget': case 'wages': return t(`board.reason.${r.kind}` as Key)
  }
}

/** WM-282, WM-283, WM-286: a sacking's reasons as one list. */
export function reasonsText(reasons: SackReason[], division: number, clubs: number): string {
  return listText(reasons.map((r) => reasonText(r, division, clubs)))
}

/** WM-280: page 100's Board band in the summer window: the league, cup and money objectives in words. */
export function boardObjectiveRows(board: UserBoardView, division: number): TtRow[] {
  const row = (text: string, key: string): TtRow[] => para(text, 'text', key)
  return [
    gap(),
    bar(t('board.band')),
    ...row(t('board.row.league', { objective: objectiveShort(board.league, board.place, division) }), 'board-objective-league'),
    ...row(t('board.row.cup', { cup: cupObjectiveText(board.cup) }), 'board-objective-cup'),
    ...row(t('board.row.money'), 'board-objective-money'),
  ]
}
