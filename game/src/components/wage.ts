// Wages on screen (DEC-89): the engine keeps a wage in k a matchday (WM-83); every screen shows it a season, and the personal-terms
// sheet turns the wage a season the user types into the k a matchday a command carries (WM-99).
import { formatCredits, t } from '../i18n/t.ts'
import { MATCHDAYS, WAGE_K, lengthAsk, type NegotiationView } from '../worker/protocol.ts'

/** A wage of `wageK` k a matchday, in k a season. */
export const seasonK = (wageK: number): number => wageK * MATCHDAYS

/** The k a matchday a command carries for a wage of `season` k a season: rounded, and inside WM-99's range. */
export const matchdayK = (season: number): number =>
  Math.min(WAGE_K.max, Math.max(WAGE_K.min, Math.round((Number.isFinite(season) ? season : 0) / MATCHDAYS)))

/** A wage of `wageK` k a matchday as text: `₵2.9M a season`. */
export const wageText = (wageK: number): string => `${formatCredits(seasonK(wageK))} ${t('money.a-season')}`

/** WM-97: the step of the sheet's − and + buttons, in k a season, from the demand in k a matchday: max(1, round(2% of the demand)) k a matchday × 38. */
export const wageStep = (demandK: number): number => Math.max(1, Math.round(demandK * 0.02)) * MATCHDAYS

type Terms = Pick<NonNullable<NegotiationView['terms']>, 'offerWageK' | 'askWageK'> | null

/** WM-97: the ask follows the length chosen until the user offers, or he asks a wage of his own (`asks`: his counter, or the deadline day's). */
export const followsLength = (terms: Terms, asks: boolean): boolean => terms?.offerWageK == null && !asks

/** The wage the sheet's field opens at, in k a matchday: his own ask, else his ask for the length, else (his answer awaited) his demand. */
export const openingWageK = (terms: Terms, asks: boolean, demandK: number, years: number, preferred: number): number =>
  asks && terms ? terms.askWageK : followsLength(terms, asks) ? lengthAsk(demandK, years, preferred) : demandK
