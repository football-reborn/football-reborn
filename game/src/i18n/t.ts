// t(), the money and star formats and the display calendar (runtime-design §12.4, §12.9, DEC-8). The calendar is flavour only:
// season s runs in the football year 7862+s/7863+s, matchday 1 falls on the last Sunday of August, matchdays follow weekly
// with two weeks off after matchday 19, and the 21 summer window days spread over the 11 weeks before matchday 1 (WM-91).
import { en, type Key } from './en.ts'
import { getLang, getTexts, type Lang } from './lang.ts'
import { LOCAL_EN } from './local-almanac.ts'

export type Params = Record<string, string | number>

/** The English catalogue: en.ts and the local almanac's copy in every build but the one that goes online. */
const EN_TABLE: Record<string, string> = { ...en, ...LOCAL_EN }

/** True when the English catalogue holds `key`, the local almanac's copy included where the build bundles it. */
export const hasCopy = (key: string): boolean => key in EN_TABLE

interface NumberFormat {
  decimal: string
  thousands: string
  ordinal: (n: number) => string
}

/** the English ordinal, `1st`, `2nd`, `3rd`, `4th`, `11th`, `12th`, `13th`, `21st`, `22nd`, `23rd`, `101st`, `111th`. */
function englishOrdinal(n: number): string {
  const rem100 = Math.abs(n) % 100, rem10 = Math.abs(n) % 10
  const suffix = rem100 >= 11 && rem100 <= 13 ? 'th' : rem10 === 1 ? 'st' : rem10 === 2 ? 'nd' : rem10 === 3 ? 'rd' : 'th'
  return `${n}${suffix}`
}

/** the decimal mark, the thousands mark and the ordinal of each language. */
const NUMBER_FORMATS: Record<Lang, NumberFormat> = {
  en: { decimal: '.', thousands: ',', ordinal: englishOrdinal },
  it: { decimal: ',', thousands: '.', ordinal: (n) => `${n}º` },
  es: { decimal: ',', thousands: '.', ordinal: (n) => `${n}.º` },
  pt: { decimal: ',', thousands: '.', ordinal: (n) => `${n}º` },
  fr: { decimal: ',', thousands: '\u00a0', ordinal: (n) => `${n}${n === 1 ? 'er' : 'e'}` },
  de: { decimal: ',', thousands: '.', ordinal: (n) => `${n}.` },
  tr: { decimal: ',', thousands: '.', ordinal: (n) => `${n}.` },
  pl: { decimal: ',', thousands: '\u00a0', ordinal: (n) => `${n}.` },
  nl: { decimal: ',', thousands: '.', ordinal: (n) => `${n}e` },
}

const numberFormat = (): NumberFormat => NUMBER_FORMATS[getLang()]

/** the decimal mark of the language in force. */
export const decimalMark = (): string => numberFormat().decimal

/** a number with `digits` decimals, written with the language's decimal mark. */
export const formatFixed = (n: number, digits: number): string => n.toFixed(digits).replace('.', decimalMark())

/** a number as String gives it, written with the language's decimal mark. */
export const formatDecimal = (n: number): string => String(n).replace('.', decimalMark())

/** the Turkish case, whose dotted and dotless i differ from the plain one. */
const trCase = (): boolean => getLang() === 'tr'
/** `s` in upper case, with Turkish's rules when Turkish is in force. */
export const upper = (s: string): string => (trCase() ? s.toLocaleUpperCase('tr') : s.toUpperCase())
/** `s` in lower case, with Turkish's rules when Turkish is in force. */
export const lower = (s: string): string => (trCase() ? s.toLocaleLowerCase('tr') : s.toLowerCase())
/** `s` with its first letter in upper case and the rest as it is. */
export const capital = (s: string): string => (s ? upper(s.charAt(0)) + s.slice(1) : s)
/** `s` in lower case for a noun, German keeping its capital. */
export const lowerNoun = (s: string): string => (getLang() === 'de' ? s : lower(s))

/** The copy of `key` in the language in force, else in English (a key a language lacks falls back to English). */
const lookup = (key: string): string | undefined => {
  const own = getTexts().table[key]
  return own !== undefined ? own : EN_TABLE[key]
}

/** the Polish few form, a whole number ending 2 to 4 but not 12 to 14. */
const isFew = (n: number): boolean => Number.isInteger(n) && Math.abs(n) % 10 >= 2 && Math.abs(n) % 10 <= 4 && !(Math.abs(n) % 100 >= 12 && Math.abs(n) % 100 <= 14)

/** the plural form of `count` in `lang`, French counting 0 as one and Polish having a few form. */
function pluralForm(lang: Lang, count: unknown): 'one' | 'few' | 'other' {
  if (lang === 'fr' && (count === 0 || count === 1)) return 'one'
  if (lang === 'pl' && typeof count === 'number' && isFew(count)) return 'few'
  return count === 1 ? 'one' : 'other'
}

/** The copy of `key` with each `{name}` replaced; a key with `.one`/`.other` forms picks by `params.count`. */
export function t(key: Key | PluralBase, params: Params = {}): string {
  let text = lookup(key)
  if (text === undefined) {
    let form = pluralForm(getLang(), params.count)
    if (form === 'few' && lookup(`${key}.few`) === undefined) form = 'other'
    text = lookup(`${key}.${form}`)
  }
  if (text === undefined) throw new Error(`i18n: no copy for ${key}`)
  return text.replace(/\{(\w+)\}/g, (_, name: string) => {
    if (!(name in params)) return `{${name}}`
    const value = params[name]
    return typeof value === 'number' ? formatDecimal(value) : String(value)
  })
}

/** the code of a position or slot in the language in force; an id the catalogue lacks is returned as it is. */
export function positionCode(id: string): string {
  const key = `position.${id}` as Key
  return hasCopy(key) ? t(key) : id
}

/** the full name of a position or slot in the language in force; an id the catalogue lacks is returned as it is. */
export function positionName(id: string): string {
  const key = `position-name.${id}` as Key
  return hasCopy(key) ? t(key) : id
}

/** an almanac description: the official pin's English text in the language in force, any other description as it is. */
export function almanacDescription(description: string): string {
  return description === en['almanacs.official-description'] ? t('almanacs.official-description') : description
}

/** The keys that exist only as `.one`/`.other` pairs, named without the form. */
type PluralBase = { [K in Key]: K extends `${infer B}.one` ? B : never }[Key]

/** WM-43: an amount in thousands as `4.2M`, or `850k` under a million; Money draws the credits glyph beside it. */
export function formatMoney(k: number): string {
  // a negative amount leads with the minus sign (U+2212), which `Money` sets before the credits glyph: "−₵5.0M"
  const sign = k < 0 ? '−' : '', a = Math.abs(k)
  if (a >= 1000) return sign + t('money.millions', { value: formatFixed(a / 1000, 1) })
  return sign + t('money.thousands', { value: formatDecimal(Math.round(a)) })
}

/** an amount in thousands as text with the credits sign, `₵4.2M`, or `−₵5.0M` for a negative. */
export function formatCredits(k: number): string {
  const sign = k < 0 ? '−' : ''
  return `${sign}₵${formatMoney(Math.abs(k))}`
}

/** two amounts of one line as text; two that differ and would read the same take two decimals, `₵5.70M` and `₵5.74M`. */
export function formatCreditsPair(a: number, b: number): [string, string] {
  const pair: [string, string] = [formatCredits(a), formatCredits(b)]
  if (a === b || pair[0] !== pair[1]) return pair
  const fine = (k: number) => `${k < 0 ? '−' : ''}₵${t('money.millions', { value: formatFixed(Math.abs(k) / 1000, 2) })}`
  return [fine(a), fine(b)]
}

/** a count with the language's thousands separator. */
export const formatCount = (n: number): string => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, numberFormat().thousands)

/** an ordinal in the language in force. */
export function formatOrdinal(n: number): string {
  return numberFormat().ordinal(n)
}

/** P7: a star value 0.5…7.0 as seven glyphs (★ lit, ⯪ half, ☆ empty) and its accessible label. */
export function formatStars(s: number): { text: string; label: string } {
  const whole = Math.floor(s), half = s - whole >= 0.5 ? 1 : 0
  const text = '★'.repeat(whole) + (half ? '⯪' : '') + '☆'.repeat(Math.max(0, 7 - whole - half))
  return { text, label: t('stars.label', { stars: formatDecimal(s) }) }
}

const DAY_MS = 86_400_000
/** Matchday 1 of `season`: the last Sunday of August of the football year's first calendar year. */
function matchdayOne(season: number): number {
  const year = 7862 + season
  const end = Date.UTC(year, 7, 31)
  return end - new Date(end).getUTCDay() * DAY_MS
}
/** The display date of a summer window day (1…21) of `season`. */
export const summerDayDate = (season: number, day: number): Date =>
  new Date(matchdayOne(season) - 77 * DAY_MS + Math.round(((day - 1) * 77) / 21) * DAY_MS)
/** The display date of matchday `n` of `season`. */
export const matchdayDate = (season: number, n: number): Date => new Date(matchdayOne(season) + ((n - 1) * 7 + (n >= 20 ? 14 : 0)) * DAY_MS)
/** A cup date's display date: the Wednesday after its league matchday's Sunday; date 39, the Sunday of the continental finals (WM-136, WM-264). */
export const cupDate = (season: number, date: number): Date =>
  date === 39 ? matchdayDate(season, 39) : new Date(matchdayDate(season, date).getTime() + 3 * DAY_MS)
/** The display date of a winter window day (1…10), the days after matchday 19 spread over the two weeks off. */
export const winterDayDate = (season: number, day: number): Date =>
  new Date(matchdayDate(season, 19).getTime() + Math.round((day * 14) / 11) * DAY_MS)

/** the day of the month; French and Portuguese write the first as an ordinal, `1er août`, `1º de agosto`. */
const monthDay = (d: Date): string => {
  const n = d.getUTCDate()
  return n === 1 && (getLang() === 'fr' || getLang() === 'pt') ? formatOrdinal(n) : String(n)
}
const weekday = (d: Date) => t(`weekday.${d.getUTCDay()}` as Key)
const month = (d: Date) => t(`month.${d.getUTCMonth()}` as Key)
/** `30 August`. */
export const formatDayMonth = (d: Date): string => t('date.day-month', { day: monthDay(d), month: month(d) })
/** `Sunday 30 August 7863`. */
export const formatDate = (d: Date): string => t('date.line', { weekday: weekday(d), day: monthDay(d), month: month(d), year: d.getUTCFullYear() })
/** a contract's last season s ends on 30 June of the year 7863 + s, written `30 June 7865 · season 2`; `expiring` for the season when it is `now`, the one under way. */
export function contractEnd(season: number, now?: number): string {
  return t(season === now ? 'contract.end-now' : 'contract.end', { day: 30, month: t('contract.end-month'), year: 7863 + season, season })
}
/** the end of a loan, 30 June of the season under way: `June 7865 · loan ends`. */
export const loanEnd = (season: number): string => t('contract.end-loan', { month: t('contract.end-month'), year: 7863 + season })
/** a month's three letters for the stamp; French's juillet takes four, since its first three are juin's. */
const monthStamp = (m: string): string => (m === 'juillet' ? 'juil' : m.slice(0, 3))
/** a weekday's three letters for the stamp; Turkish shortens two, whose first three letters are another day's. */
const weekdayStamp = (w: string): string => (w === 'Pazartesi' ? 'Pzt' : w === 'Cumartesi' ? 'Cmt' : w.slice(0, 3))
/** The terminal's header stamp, `SUN 30 AUG 7863`. */
export const formatStamp = (d: Date): string =>
  upper(t('date.stamp', { weekday: weekdayStamp(weekday(d)), day: d.getUTCDate(), month: monthStamp(month(d)), year: d.getUTCFullYear() }))
