// Wages on screen (DEC-89): the engine keeps a wage in k a matchday (WM-83); every screen shows it a season, and the personal-terms
// sheet turns the wage a season the user types into the k a matchday a command carries (WM-99).
import { formatCredits, t } from '../i18n/t.ts'
import { MATCHDAYS, WAGE_K } from '../worker/protocol.ts'

/** A wage of `wageK` k a matchday, in k a season. */
export const seasonK = (wageK: number): number => wageK * MATCHDAYS

/** The k a matchday a command carries for a wage of `season` k a season: rounded, and inside WM-99's range. */
export const matchdayK = (season: number): number =>
  Math.min(WAGE_K.max, Math.max(WAGE_K.min, Math.round((Number.isFinite(season) ? season : 0) / MATCHDAYS)))

/** A wage of `wageK` k a matchday as text: `₵2.9M a season`. */
export const wageText = (wageK: number): string => `${formatCredits(seasonK(wageK))} ${t('money.a-season')}`

/** The step of the sheet's − and + buttons: 5% of the demand a season, rounded to 10k, at least 10k. */
export const wageStep = (demandSeasonK: number): number => Math.max(10, Math.round(demandSeasonK / 20 / 10) * 10)
