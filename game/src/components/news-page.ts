// Page 100's news rows (DEC-61): the Home's teletext built from the newspaper view, one fact a row on the 40-column grid. The
// latest issue's masthead and lead come first (headline and standfirst from the catalogue's templates, §12.9), then the user's last
// result, the kick-off news of the next match, the matchday's other results, the table round the user's club, the market and the
// injuries, then the issue's sections those rows do not cover: growth, retirements, records and the legend. A section with nothing
// to say is left out. issueRows writes a whole issue, for the archive's read-only screen. A loan and a loan return have their own
// deal and answer lines, with no terms row.
import { bar, compRow, fact, gap, keyed, line, lineRoom, story, wrap, type Ink, type Person, type TtRow } from './terminal.ts'
import { cupTag, friendlyTag, leagueTag, type CompetitionTag } from './competition-tag.ts'
import { cupName, divisionText } from './competition-names.ts'
import { momentHeadline, momentKey, momentLine, momentTone } from '../app/moments.ts'
import { waitsParams } from '../app/offer.ts'
import { minuteLabel } from './match/clock.ts'
import { cloneNameText } from '../i18n/names.ts'
import { en, type Key } from '../i18n/en.ts'
import { formatCredits, formatDate, formatDecimal, formatOrdinal, formatStars, matchdayDate, summerDayDate, t, upper, winterDayDate } from '../i18n/t.ts'
import { carriedClubText, clubText, itemPeople, itemText, listText, type TextContext } from '../news/templates.ts'
import { seasonK, wageText } from './wage.ts'
import { pickVariant } from '../news/variant.ts'
import type {
  AnswerView, CloneNameView, MatchReportView, Moment, NewsIssueView, NewsItemView, NewsMissingView, NewsResultView, NewspaperView, RumourView, TransferItemView,
} from '../worker/protocol.ts'
import { leagueArea } from '../app/world-shape.ts'
import { reasonsText } from './board-text.ts'

export type PageContext = TextContext

const clubOf = (c: PageContext, id: number | null) => (id === null ? null : c.clubs.find((k) => k.clubId === id) ?? null)
const long = (c: PageContext, id: number | null): string => {
  const k = clubOf(c, id)
  return k ? (c.mode === 'dna' && k.realName ? k.realName : k.name) : ''
}
/** a deal's club by its name, or by the name the deal carries when the club has left the world since. */
const dealClub = (c: PageContext, id: number | null, carried: string | null): string => long(c, id) || carried || ''
const nameText = (c: PageContext, n: CloneNameView | null): string => (n ? cloneNameText(n, c.mode, 'first-code') : t('news.own-goal'))
/** the person list for one clone named on the teletext, or none when his id or his name is null. */
const personOf = (id: number | null, name: CloneNameView | null, text: string): { person: Person; text: string }[] =>
  (id === null || name === null || text === '' ? [] : [{ person: { kind: 'clone', id }, text }])
const ink = (c: PageContext, ...ids: (number | null)[]) => (c.userClubId !== null && ids.includes(c.userClubId) ? 'own' as const : 'text' as const)

/** `text` wrapped as an answer's lines: its first row holds `right`, the rest indented two spaces, each keyed. */
function wrapped(text: string, right: string, ink: Ink, key?: string): TtRow[] {
  const [first, ...rest] = wrap(text, lineRoom(right))
  const more = rest.length ? wrap(rest.join(' '), 36).map((l) => `  ${l}`) : []
  return [line(first, right, ink, key), ...more.map((l, i) => line(l, '', ink, key ? `${key}:${i + 1}` : undefined))]
}

/** a competition label as rows of the page. */
const compLine = (tag: CompetitionTag, key?: string): TtRow[] => compRow(tag.kind, tag.name, tag.round, key)
/** the label of the user's division on `matchday`; none without a club. */
const leagueLabel = (c: PageContext, matchday: number, key: string): TtRow[] => {
  const own = clubOf(c, c.userClubId)
  return own ? compLine(leagueTag(own.division, matchday), key) : []
}

/** a result's score line with both clubs' whole names, wrapped when it is longer than its row. */
function score(c: PageContext, r: NewsResultView, key: string): TtRow[] {
  return wrapped(`${long(c, r.homeId)} ${r.homeGoals}–${r.awayGoals} ${long(c, r.awayId)}`, '', ink(c, r.homeId, r.awayId), key)
}

/**
 * one line of a match report: the minute, what happened, its mark (a penalty, a card's colour) and the club it happened to on the
 * right, its whole name. When the minute, the text and the mark do not fit beside the club, they take the first row with no right
 * text and the club takes a second row keyed `${key}:club`.
 */
function minuteLine(c: PageContext, clubId: number, minute: number, plus: number, what: string, mark: string, key: string): TtRow[] {
  const club = long(c, clubId), head = `${minuteLabel(minute, plus)} `, tint = ink(c, clubId)
  if ([...head].length + [...what].length + [...mark].length <= lineRoom(club)) return [line(`${head}${what}${mark}`, club, tint, key)]
  // the text wraps with nothing cut, the mark kept as one unit; the club takes its own last row
  const unit = mark ? (mark.startsWith(' ') ? ` ${mark.slice(1).replaceAll(' ', '\u00a0')}` : mark.replaceAll(' ', '\u00a0')) : ''
  const [first, ...rest] = wrap(`${head}${what}${unit}`, 38)
  const more = rest.length ? wrap(rest.join(' '), 36).map((l) => `  ${l}`) : []
  const textRows = [first, ...more].map((l, i) => line(l.replaceAll('\u00a0', ' '), '', tint, i === 0 ? key : `${key}:${i}`))
  return [...textRows, line('', club, tint, `${key}:club`)]
}

const byMinute = <T extends { minute: number; plus: number }>(rows: readonly T[]): T[] => [...rows].sort((a, b) => a.minute - b.minute || a.plus - b.plus)

/**
 * the user's match as its report: the two clubs with their goals, each goal in the order scored with its minute and scorer, a
 * penalty marked, then the sendings-off and the injuries with their minutes, each list under its head when the match had one. The
 * yellow cards and the changes are the results page's. `at` names the rows for the page's reader.
 */
export function reportRows(c: PageContext, r: MatchReportView, at: string): TtRow[] {
  const sideId = (s: 'home' | 'away') => (s === 'home' ? r.homeId : r.awayId)
  const named = (n: MatchReportView['cards'][number]['name']) => (n ? cloneNameText(n, c.mode, 'first-code') : '')
  const rows: TtRow[] = [
    line(long(c, r.homeId), formatDecimal(r.homeGoals), ink(c, r.homeId), `${at}:home`),
    line(long(c, r.awayId), formatDecimal(r.awayGoals), ink(c, r.awayId), `${at}:away`),
  ]
  if (!r.scorers.length) rows.push(line(t('news.no-goals'), '', 'muted', `${at}:no-goals`))
  r.scorers.forEach((g, i) => {
    const own = g.ownBy !== null && g.ownName ? g.ownName : null
    const text = own ? cloneNameText(own, c.mode, 'first-code') : g.name ? cloneNameText(g.name, c.mode, 'first-code') : t('result.own-goal')
    const mark = own ? ` ${t('news.og')}` : g.penalty ? ` ${t('news.pen')}` : ''
    rows.push(...keyed(
      minuteLine(c, sideId(g.side), g.minute, g.plus, text, mark, `${at}:goal:${i}`), personOf(own ? g.ownBy : g.cloneId, own ?? g.name, text),
    ))
  })
  const off = byMinute(r.cards.filter((k) => k.kind !== 'yellow'))
  if (off.length) {
    rows.push(line(t('news.sent-off'), '', 'muted', `${at}:sent-off`))
    off.forEach((k, i) => {
      const text = named(k.name)
      rows.push(...keyed(
        minuteLine(c, sideId(k.side), k.minute, k.plus, text, ` · ${t(`news.card.${k.kind}` as Key)}`, `${at}:card:${i}`), personOf(k.cloneId, k.name, text),
      ))
    })
  }
  if (r.injuries.length) {
    rows.push(line(t('result.injuries'), '', 'muted', `${at}:injuries`))
    byMinute(r.injuries).forEach((k, i) => {
      const text = named(k.name)
      rows.push(...keyed(minuteLine(c, sideId(k.side), k.minute, k.plus, text, '', `${at}:injury:${i}`), personOf(k.cloneId, k.name, text)))
    })
  }
  return rows
}

/** a club's last results in words: one match's word alone, else the counts of won, drawn and lost with zeros left out. */
function formText(last: string[]): string {
  const word = (r: string): Key => (r === 'W' ? 'news.result-word.won' : r === 'D' ? 'news.result-word.drawn' : 'news.result-word.lost')
  if (last.length === 1) return t(word(last[0]))
  const counts: [number, Key][] = [
    [last.filter((r) => r === 'W').length, 'news.result-word.won'],
    [last.filter((r) => r === 'D').length, 'news.result-word.drawn'],
    [last.filter((r) => r === 'L').length, 'news.result-word.lost'],
  ]
  return counts.filter(([n]) => n > 0).map(([n, k]) => `${n} ${t(k)}`).join(', ')
}

/** a clone out of the next match, in words, its name a key to his card. */
function missingRows(c: PageContext, m: NewsMissingView, key: string): TtRow[] {
  const name = nameText(c, m.name)
  const text = m.injuredFor > 0
    ? t('news.missing.injured', { name, count: m.injuredFor })
    : t('news.missing.banned', { name, count: Math.max(1, m.suspendedFor) })
  return keyed(wrapped(text, '', 'ochre', key), personOf(m.cloneId, m.name, name))
}

function kickoffRows(c: PageContext, k: NonNullable<NewspaperView['kickoff']>, listed = false): TtRow[] {
  const opp = k.opponent.clubId
  const rows: TtRow[] = [
    bar(k.cup ? t('news.kickoff-cup') : t('news.kickoff', { matchday: k.matchday })),
    // a cup match names its competition and round on a label row, as the other matches of the page do
    ...(k.cup ? compLine(cupTag(k.cup.cup, k.cup.stage), 'kickoff-label') : []),
    // the kick-off block names the match only while Next games does not.
    ...(listed ? [] : [line(long(c, opp), t(k.cup?.neutral ? 'news.venue.neutral' : k.home ? 'news.venue.home' : 'news.venue.away'))]),
  ]
  // the places mean something once a match is played, and on the cup day only when both clubs are in the same division, because the
  // line names no division
  const ownClub = clubOf(c, k.own.clubId), oppClub = clubOf(c, opp)
  const sameDivision = !k.cup || (ownClub !== null && oppClub !== null && ownClub.division === oppClub.division)
  if (k.own.played > 0 && sameDivision) {
    rows.push(...wrapped(t('news.place', { club: long(c, k.own.clubId), position: formatOrdinal(k.own.position), count: k.own.points }), '', 'own', 'kickoff:own'))
    if (k.own.last.length) rows.push(...wrapped(t('news.form', { count: k.own.last.length, results: formText(k.own.last) }), '', 'muted', 'kickoff:own-form'))
    rows.push(...wrapped(t('news.place', { club: long(c, opp), position: formatOrdinal(k.opponent.position), count: k.opponent.points }), '', 'text', 'kickoff:opp'))
    if (k.opponent.last.length) rows.push(...wrapped(t('news.form', { count: k.opponent.last.length, results: formText(k.opponent.last) }), '', 'muted', 'kickoff:opp-form'))
  }
  if (k.ownMissing.length === 0) rows.push(line(t('news.out-none'), '', 'text', 'kickoff:out-none'))
  for (const m of k.ownMissing) rows.push(...missingRows(c, m, `kickoff:out:${m.cloneId}`))
  if (k.opponentMissing.length) rows.push(...wrapped(t('news.they-miss', { club: long(c, opp), count: k.opponentMissing.length }), '', 'muted', 'kickoff:they-miss'))
  return rows
}

/**
 * a sale of the user's clone whose fee was agreed and that ended without the move, in one sentence: the buyer, the clone and why;
 * when he refused, his main reason.
 */
function fellThroughText(c: PageContext, d: TransferItemView, name: string): string {
  // WM-97: a refusal names the clone's main reason
  const why = d.end === 'refused' && d.refusal ? `news.fell-through.refused.${d.refusal}` : `news.fell-through.${d.end ?? ''}`
  // a sale that waited for the user's replacement names the role, its minimum (WM-41) and the last day
  const reason = d.end === 'no-replacement' && d.waits ? t('news.fell-through.no-replacement-role', waitsParams(d.waits))
    : why in en ? t(why as Key) : t('news.fell-through.other')
  return t('news.deal.fell-through', { to: dealClub(c, d.toClubId, d.toName), name, reason })
}

export function dealText(c: PageContext, d: TransferItemView): [string, string] {
  const name = d.name ? cloneNameText(d.name, c.mode, 'first-code') : ''
  if (d.kind === 'fell-through') return [fellThroughText(c, d, name), '']
  // WM-245: a pre-agreement names the month the clone joins, January for the winter window; WM-253: a pre-contract's move at the
  // rollover is a free agent's signing that names the club he leaves
  const key = d.kind === 'pre-agreement' ? `news.deal.pre-agreement.${d.nextSeason ? 'next' : d.joins?.window ?? 'summer'}`
    : d.kind === 'free-agent' && d.fromClubId !== null ? 'news.deal.free-agent-from' : `news.deal.${d.kind}`
  // a loan's line says on loan, so its right column, a fee's place, stays empty as a loan return's does. WM-245: a free agent's
  // pre-agreement has no seller club, so its right column reads free, as a signing's does
  const right = d.kind === 'purchase' || d.kind === 'taken-over' || d.kind === 'chose-other' || (d.kind === 'pre-agreement' && d.fromClubId !== null) ? formatCredits(d.feeK)
      : d.kind === 'free-agent' || d.kind === 'pre-contract' || d.kind === 'pre-agreement' ? t('news.free') : ''
  // the club by its name as Tables prints it (`clubNameText`), not its three-letter short name, which no screen explains; whole,
  // the deal's line wrapping between words when it is longer than its row
  const [to, from] = [dealClub(c, d.toClubId, d.toName), dealClub(c, d.fromClubId, d.fromName)]
  return [t(key as 'news.deal.purchase', { name, to, from }), right]
}

/**
 * A deal's rows: who went where with the fee on the right; a pre-agreement's longer line wraps under it, so the month the clone
 * joins in stays on the page; every deal's line wraps the same way, so no club's name is cut.
 */
export function dealLines(c: PageContext, d: TransferItemView, key?: string): TtRow[] {
  const [text, right] = dealText(c, d)
  const tint = ink(c, d.fromClubId, d.toClubId)
  // clubs by their whole names wrap more deals, so the rows after the first are indented two columns, as a rumour's, and each
  // deal's start shows
  const [first, ...rest] = wrap(text, lineRoom(right))
  const more = rest.length ? wrap(rest.join(' '), 36).map((l) => `  ${l}`) : []
  const rows = [line(first, right, tint, key), ...more.map((l, i) => line(l, '', tint, key ? `${key}:${i + 1}` : undefined))]
  const name = d.name ? cloneNameText(d.name, c.mode, 'first-code') : ''
  return keyed(rows, personOf(d.cloneId, d.name, name))
}

/** a deal's own name among page 100's rows, its kind and clone first. */
// two sales of one clone may fall through on one day, so a fell-through's key names its buyer. WM-97: two clubs' personal-terms
// talks for one clone may end on one day for the same club he chose, so the key names the club whose talks ended
const dealKey = (d: TransferItemView) => `${d.kind}-${d.cloneId}-${d.window}-${d.day}${d.kind === 'fell-through' || d.kind === 'taken-over' ? `-${d.toClubId}` : d.kind === 'chose-other' ? `-${d.fromClubId}` : ''}`

/** the rumour templates' count, read once from the catalogue. */
const RUMOUR_VARIANTS = Object.keys(en).filter((k) => /^news\.rumour\.\d+$/.test(k)).length

/**
 * WM-246: a rumour's rows, wrapped, the rows after its first indented two columns so each rumour's start shows: the template chosen
 * by the hash of the season and the pair, so a report of talks and a link read alike; the clubs by the names Tables prints and the
 * clone through the name switch (DEC-25).
 */
export function rumourLines(c: PageContext, season: number, r: RumourView): TtRow[] {
  const pair = `${r.cloneId}-${r.buyerId}`, key = `rumour:${pair}`
  const n = pickVariant(season, 'rumour', pair, RUMOUR_VARIANTS) + 1
  const name = r.name ? cloneNameText(r.name, c.mode, 'first-code') : t('news.the-clone')
  const text = t(`news.rumour.${n}` as Key, { buyer: long(c, r.buyerId), seller: long(c, r.sellerId), name })
  const tint = ink(c, r.buyerId, r.sellerId)
  const [first, ...rest] = wrap(text, 38)
  const more = rest.length ? wrap(rest.join(' '), 36).map((l) => `  ${l}`) : []
  const rows = [first, ...more].map((l, i) => line(l, '', tint, i === 0 ? key : `${key}:${i}`))
  return keyed(rows, personOf(r.cloneId, r.name, name))
}

/**
 * WM-113: an answer to the user's own purchase or signing talks in one sentence, the selling club by the name Tables prints with a
 * singular verb and the clone through the name switch (DEC-25); the fee on the right of a bid's answer and of a completed deal.
 */
export function answerText(c: PageContext, a: AnswerView): [string, string] {
  const name = a.name ? cloneNameText(a.name, c.mode, 'first-code') : t('news.the-clone')
  const seller = long(c, a.sellerId)
  const fee = a.kind === 'purchase' && a.feeK > 0 ? formatCredits(a.feeK) : ''
  if (a.answer === 'fee-agreed') return [t('news.answer.fee-agreed', { seller, name }), fee]
  // the role the seller must sign, its minimum (WM-41) and the last day; a full buyer's squad waits for a free place
  if (a.answer === 'waiting') {
    if (a.waits?.place) return [t('news.answer.waiting-place', { name, ...waitsParams(a.waits) }), '']
    return [a.waits ? t('news.answer.waiting-role', { seller, name, ...waitsParams(a.waits) }) : t('news.answer.waiting', { seller, name }), '']
  }
  if (a.answer === 'completed') {
    if (a.kind === 'loan') return [t('news.answer.completed.loan', { seller, name }), a.share == null ? '' : t('loan.percent', { share: a.share })]
    // WM-245: a free agent's signing agreed on a matchday names the window he joins in
    if (a.kind === 'free-agent') return [t(a.joins ? (`news.answer.completed.free-agent.${a.joins.window}` as Key) : 'news.answer.completed.free-agent', { name }), t('news.free')]
    if (a.kind === 'pre-contract') return [t('news.answer.completed.pre-contract', { seller, name }), t('news.free')]
    if (a.joins) return [t(`news.answer.completed.pre-agreement.${a.nextSeason ? 'next' : a.joins.window}`, { seller, name }), fee]
    return [t('news.answer.completed.purchase', { seller, name }), fee]
  }
  if (a.end === 'rejected') return a.kind === 'loan' ? [t('news.answer.rejected-loan', { seller, name }), fee] : [t('news.answer.rejected', { seller, name }), fee]
  if (a.end === 'outbid') return [t('news.answer.outbid', { seller, name }), '']
  if (a.end === 'taken-over') return [t('news.answer.taken-over', { seller, name }), '']
  if (a.end === 'terms') return [t('news.answer.terms', { name }), '']
  if (a.end === 'refused') {
    const why = `news.answer.refused.${a.refusal ?? ''}`
    return [why in en ? t('news.answer.refused-why', { name, reason: t(why as Key, { seller }) }) : t('news.answer.refused', { name }), '']
  }
  if (a.end === 'no-replacement' && a.waits) return [t('news.answer.end-why', { name, reason: t('news.answer.end.no-replacement-role', { seller, ...waitsParams(a.waits) }) }), '']
  const why = `news.answer.end.${a.end ?? ''}`
  return [why in en ? t('news.answer.end-why', { name, reason: t(why as Key, { seller }) }) : t('news.answer.end', { name }), '']
}

/** an answer's rows, wrapped like a rumour, the fee on its first row; inked as the user's club. */
export function answerLines(c: PageContext, a: AnswerView): TtRow[] {
  const [text, right] = answerText(c, a)
  const key = `answer:${a.negotiationId}-${a.answer}`
  const [first, ...rest] = wrap(text, 37 - right.length)
  const more = rest.length ? wrap(rest.join(' '), 36).map((l) => `  ${l}`) : []
  const rows = [line(first, right, 'own', key), ...more.map((l, i) => line(l, '', 'own', `${key}:${i + 1}`))]
  const name = a.name ? cloneNameText(a.name, c.mode, 'first-code') : t('news.the-clone')
  // an answer may write his name more than once ("… would be under a role's minimum without …"): each is a key
  return keyed(rows, text.split(name).slice(1).flatMap(() => personOf(a.cloneId, a.name, name)))
}

/** Page 100's rows after the header and the title: the news of the view. */
export function newsRows(c: PageContext, v: NewspaperView, intro: string, kickoffListed = false): TtRow[] {
  const rows: TtRow[] = [...story(intro)]
  if (v.result && v.played !== null) rows.push(gap(), { ...bar(t('news.result', { matchday: v.played })), key: 'result' }, ...leagueLabel(c, v.played, 'result-label'), ...reportRows(c, v.result, 'result'))
  if (v.kickoff) rows.push(gap(), ...kickoffRows(c, v.kickoff, kickoffListed))
  if (v.round.length && v.played !== null) {
    rows.push(gap(), bar(t('news.round', { matchday: v.played })), ...v.round.flatMap((r, i) => score(c, r, `round-${i}`)))
  }
  if (v.table.length > 0) {
    const finalSeason = v.tableSeason !== null && v.tableSeason !== v.season ? v.tableSeason : null
    if (finalSeason !== null) rows.push(gap(), bar(t('news.table-final', { season: finalSeason })))
    else if (v.played !== null) rows.push(gap(), bar(t('news.table', { matchday: v.played })))
    v.table.forEach((r, i) => {
      if (i > 0 && r.position !== v.table[i - 1].position + 1) rows.push(line('…', '', 'muted'))
      rows.push(line(`${String(r.position).padStart(2)} ${long(c, r.clubId)}`, formatDecimal(r.points), ink(c, r.clubId)))
    })
  }
  // WM-218: the last friendly day: the user's friendly as its report, then at most four others (his next league opponent's, then
  // his division's clubs' by last season's table), then the line naming the key that lists all the day's friendlies
  const f = v.friendlies
  if (f && (f.own || f.results.length)) {
    rows.push(gap(), { ...bar(t('news.friendlies', { day: f.day })), key: 'friendlies' }, ...(f.own ? [...compLine(friendlyTag(f.day), 'friendly-label'), ...reportRows(c, f.own, 'friendly')] : []))
    if (f.results.length) rows.push(...(f.own ? [gap()] : []), ...f.results.flatMap((r) => score(c, r, `friendly:${r.homeId}-${r.awayId}`)))
    rows.push(line(t('news.friendlies-all', { count: f.count }), '', 'muted', 'friendlies-all'))
  }
  // the answers to the user's own offers, before the day's other market news
  if (v.answers.length) {
    rows.push(gap(), bar(t('news.answers')))
    for (const a of v.answers) rows.push(...answerLines(c, a))
  }
  // the deadline day's deals, the biggest fee first
  if (v.deadlineDay && v.deadlineDay.deals.length) {
    rows.push(gap(), bar(t('news.deadline-day', { deals: t('news.n-deals', { count: v.deadlineDay.count }) })))
    for (const d of v.deadlineDay.deals) rows.push(...dealLines(c, d, `day:${dealKey(d)}`))
  }
  if (v.deals.length) {
    rows.push(gap(), bar(t('news.market')))
    for (const d of v.deals) rows.push(...dealLines(c, d, `deal:${dealKey(d)}`))
  }
  // WM-246: on a window day, the day's rumours under a band of their own, apart from the deals done
  if (v.rumours.length) {
    rows.push(gap(), bar(t('news.rumours')))
    for (const r of v.rumours) rows.push(...rumourLines(c, v.season, r))
  }
  if (v.injuries.length) {
    rows.push(gap(), bar(t('news.injuries')))
    for (const m of v.injuries) rows.push(...missingRows(c, m, `injury:${m.cloneId}`))
  }
  return rows
}

/**
 * the season's moments of the user's club, kept on page 100 under their band once each has played full screen: the headline and
 * when it was decided, a fall in muted ink.
 */
export function momentRows(moments: readonly Moment[]): TtRow[] {
  if (!moments.length) return []
  return [gap(), { ...bar(t('moment.news-band')), key: 'moments' }, ...moments.flatMap((m) => para(
    t('moment.news', { moment: momentHeadline(m), when: momentLine(m) }), momentTone(m) === 'relegated' ? 'muted' : 'accent', `moment:${momentKey(m)}`,
  ))]
}

// ---- the stored issues (§12.9) ----

/** Every row of `text` wrapped at 39 columns, with no cap on their number; `key` names the rows for the page's reader. */
export function para(text: string, ink: Ink = 'text', key?: string): TtRow[] {
  return wrap(text, 38).map((l, i) => ({ ...line(l, '', ink), kind: 'story' as const, key: key ? `${key}:${i}` : undefined }))
}

/** The issue's date line (§12.9): its matchday or window day, the display date and the season. */
export function datelineText(issue: NewsIssueView): string {
  const s = issue.season
  switch (issue.issue) {
    case 'matchday': return t('news.dateline.matchday', { matchday: issue.matchday ?? 0, date: formatDate(matchdayDate(s, issue.matchday ?? 1)), season: s })
    case 'window': return issue.window === 'winter'
      ? t('news.dateline.winter', { day: issue.day ?? 0, date: formatDate(winterDayDate(s, issue.day ?? 1)), season: s })
      : t('news.dateline.summer', { day: issue.day ?? 0, date: formatDate(summerDayDate(s, issue.day ?? 1)), season: s })
    case 'draft': return t('news.dateline.draft', { date: formatDate(summerDayDate(s, 1)) })
    case 'review': return t('news.dateline.review', { month: `${t('month.5')} ${7863 + s}`, season: s })
  }
}

/**
 * The masthead: the league's name with the issue number on a band, then the issue's date line. Home's page 100 passes `dated`
 * false, because its header already carries the game's date, and issues come out on odd window days only (press.ts), so on an even
 * day the latest issue's date line named the day before under the header's date; the archive's page 141 keeps it.
 */
export function mastheadRows(league: string, issue: NewsIssueView, dated = true, numbered = true): TtRow[] {
  // the paper's name reads alike on every masthead; page 141, whose screen title names the issue, gives it alone
  const plain = t('news.masthead.plain', { league })
  const text = !numbered ? plain : issue.issue === 'review' ? `${plain} · ${t('issue.title.review')}` : t('news.masthead', { league, number: issue.number })
  const band = { ...bar(text), key: 'masthead' }
  return dated ? [band, ...para(datelineText(issue), 'muted', 'dateline')] : [band]
}

/** The lead: its headline in accent and its standfirst, each from the item's templates; with `data` also its data (the score of a match). */
export function leadRows(c: PageContext, issue: NewsIssueView, data = true): TtRow[] {
  const lead = issue.lead
  if (!lead) return []
  const head = itemText(c, issue, lead)
  const stand = itemText(c, issue, lead, 'standfirst')
  const people = itemPeople(c, lead)
  return [
    ...(head ? keyed(para(head, 'accent', `hl:lead:${lead.key}`), people) : []),
    ...(stand ? keyed(para(stand, 'text', `sf:lead:${lead.key}`), people) : []),
    ...(data ? itemData(c, issue, lead) : []),
  ]
}

/**
 * on the cup day the latest issue is the one before Sunday's match, so page 100 leads with the match of the day: a headline naming
 * the clubs and the ground, and a standfirst naming the cup, its round and that the match is played today.
 */
export function cupDayLeadRows(c: PageContext, k: NonNullable<NewspaperView['kickoff']>): TtRow[] {
  if (!k.cup) return []
  const club = long(c, k.own.clubId), opponent = long(c, k.opponent.clubId)
  const head = t(k.cup.neutral ? 'news.cup-day.head.neutral' : k.home ? 'news.cup-day.head.home' : 'news.cup-day.head.away', { club, opponent })
  const stand = t('news.cup-day.stand', { cup: cupName(k.cup.cup), stage: t(`cups.match.${k.cup.stage}` as Key) })
  return [...para(head, 'accent', 'hl:lead:cup-day'), ...para(stand, 'text', 'sf:lead:cup-day')]
}

const cats = (k: string) => t(`cat.${k}` as Key)

/** The data under an item's headline: a deal's terms, a clone's new stars, a record's previous mark, the legend's origin. */
function itemData(c: PageContext, issue: NewsIssueView, item: NewsItemView): TtRow[] {
  switch (item.kind) {
    case 'user-match': {
      const goals = item.scorers.map((g) => {
        const own = g.ownBy !== null && g.ownName ? g.ownName : null
        const base = own ? cloneNameText(own, c.mode, 'first-code') : nameText(c, g.name)
        return own ? `${base} ${t('news.og')}` : base
      })
      const people = item.scorers.flatMap((g, i) => {
        const own = g.ownBy !== null && g.ownName ? g.ownName : null
        return own ? personOf(g.ownBy, own, cloneNameText(own, c.mode, 'first-code')) : personOf(g.cloneId, g.name, goals[i] ?? '')
      })
      const goalRows = story(goals.length ? t('news.goals', { names: goals.join(', ') }) : t('news.no-goals'))
      return [
        line(clubText(c, item.homeId), formatDecimal(item.homeGoals), ink(c, item.homeId)),
        line(clubText(c, item.awayId), formatDecimal(item.awayGoals), ink(c, item.awayId)),
        ...keyed(goalRows, people),
      ]
    }
    case 'transfer': {
      const d = item.item
      const terms = d.kind === 'purchase' || d.kind === 'pre-agreement' || d.kind === 'pre-contract' || d.kind === 'free-agent' || d.kind === 'renewal'
        ? [termsRow(d, `terms:${item.key}`)] : []
      // a purchase that drew bids from two or more clubs says how many
      if (d.bidders === null || d.bidders < 2) return terms
      const name = d.name ? cloneNameText(d.name, c.mode) : ''
      const rows = para(t('news.transfer.bidders', { count: d.bidders, name }), 'text', `bidders:${item.key}`)
      return [...terms, ...keyed(rows, personOf(d.cloneId, d.name, name))]
    }
    case 'stars': return item.changes.map((ch) => fact(upper(cats(ch.category)).slice(0, 12), formatStars(ch.to).text, 14))
    case 'retired': return [fact(t('news.fact.returns'), t('news.fact.returns-text', { season: item.returnsSeason }), 12)]
    case 'record':
      return item.previousValue !== null && item.previousSeason !== null && (item.case === 'record-fee' || item.case === 'biggest-win')
        ? [fact(t('news.fact.before'), t('news.fact.before-text', { value: item.case === 'record-fee' ? formatCredits(item.previousValue) : item.previousValue, season: item.previousSeason }), 12)]
        : []
    case 'legend':
      if (item.case === 'origin') {
        return [
          ...(item.nationality ? [fact(t('news.fact.nation'), item.nationality, 12)] : []),
          ...(item.primeYear ? [fact(t('news.fact.prime'), formatDecimal(item.primeYear), 12)] : []),
        ]
      }
      return []
    // WM-286: the reasons a board weighed
    case 'manager-sacked': {
      const division = clubOf(c, item.clubId)?.division ?? 0
      const clubs = c.clubs.filter((x) => x.division === division).length || 20
      return para(t('news.board.reasons', { reasons: reasonsText(item.reasons, division, clubs) }), 'muted', `reasons:${item.key}`)
    }
    default: return []
  }
}

/** A deal's wage a season and length on one row; its fee is in the headline above it, or on the right of the deal's row on Transfers. */
export function termsRow(d: TransferItemView, key?: string): TtRow {
  return { ...line(`${t('news.fact.wage')} ${wageText(d.wageK)}  ${t('news.fact.length')} ${t('transfers.length', { count: d.years })}`, '', 'muted'), key }
}

/** One item of a section: its headline from the templates and its data, or the data alone for a kind written as data. */
function itemRows(c: PageContext, issue: NewsIssueView, item: NewsItemView): TtRow[] {
  switch (item.kind) {
    case 'round': return item.results.flatMap((r, i) => score(c, r, `round-${i}`))
    case 'table': {
      const rows: TtRow[] = []
      item.rows.forEach((r, i) => {
        if (i > 0 && r.position !== item.rows[i - 1].position + 1) rows.push(line('…', '', 'muted'))
        rows.push(line(`${String(r.position).padStart(2)} ${long(c, r.clubId)}`, formatDecimal(r.points), ink(c, r.clubId)))
      })
      return rows
    }
    case 'scorers': return item.rows.flatMap((r) => {
      const text = nameText(c, r.name)
      return keyed(wrapped(`${text} · ${long(c, r.clubId)}`, formatDecimal(r.goals), ink(c, r.clubId)), personOf(r.cloneId, r.name, text))
    })
    case 'season': return story(item.position !== null ? t('news.season.finish', { position: item.position }) : t('news.season.none'))
    case 'more': return [{ ...line(t('news.more', { count: item.count }), '', 'muted'), key: `more:${item.section}` }]
    case 'other-division': {
      const rows: TtRow[] = [line(divisionText(item.division), '', 'muted', `od:${item.division}`)]
      item.rows.forEach((r, i) => {
        if (i > 0 && r.position !== item.rows[i - 1].position + 1) rows.push(line('…', '', 'muted'))
        const mark = r.mark ? `${t(`news.mark.${r.mark}` as Key)} ` : ''
        rows.push(line(`${String(r.position).padStart(2)} ${long(c, r.clubId)}`, `${mark}${formatDecimal(r.points)}`, r.former ? 'ochre' : 'text', `od:${item.division}:${r.position}`))
      })
      if (item.rows.some((r) => r.former)) rows.push(line(t('news.former'), '', 'ochre'))
      return rows
    }
    case 'other-league': {
      const rows: TtRow[] = [line(t(`league.${leagueArea(item.league)}` as Key), '', 'muted', `ol:${item.league}`)]
      if (item.leader) rows.push(line(`${t('news.leader')} ${long(c, item.leader.clubId)}`, formatDecimal(item.leader.points), 'text', `ol:${item.league}:leader`))
      if (item.win) rows.push(...wrapped(`${long(c, item.win.homeId)} ${item.win.homeGoals}–${item.win.awayGoals} ${long(c, item.win.awayId)}`, t('news.biggest-win'), 'text', `ol:${item.league}:win`))
      return rows
    }
    case 'cup-match': {
      const cup = item.cup.kind === 'league' ? t('news.cup.league', { league: t(`league.genitive.${leagueArea(item.cup.league)}` as Key) }) : t(`news.cup.continental-${item.cup.cup}` as Key)
      const extra = item.penaltiesWinner !== null ? ` · ${t('news.cup.penalties', { club: long(c, item.penaltiesWinner) })}` : item.extraTime ? ` · ${t('news.cup.extra-time')}` : ''
      // the cup and its round on the label of its kind
      const kind = item.cup.kind === 'league' ? 'national' : 'international'
      return [
        ...wrapped(`${long(c, item.homeId)} ${item.homeGoals}–${item.awayGoals} ${long(c, item.awayId)}${extra}`, '', item.case === 'user' ? 'own' : 'text', item.key),
        ...compRow(kind, cup, t(`news.stage.${item.stage}` as Key), `cup-label:${item.key}`),
      ]
    }
    case 'move': return [line(carriedClubText(c, item.club), t(`news.mark.${item.case === 'promoted' ? 'promotion' : item.case === 'relegated' ? 'relegation' : 'exit'}` as Key), 'text', item.key)]
    default: {
      const head = itemText(c, issue, item)
      const headRows = head ? para(head, 'text', `hl:${item.key}`) : []
      return [...keyed(headRows, itemPeople(c, item)), ...itemData(c, issue, item)]
    }
  }
}

/** the moves section, league by league, one row per kind of move naming its clubs. */
function movesRows(c: PageContext, items: NewsItemView[]): TtRow[] {
  const rows: TtRow[] = []
  const moves = items.filter((i): i is Extract<NewsItemView, { kind: 'move' }> => i.kind === 'move')
  for (const league of [...new Set(moves.map((m) => m.league))]) {
    rows.push(line(t(`league.${leagueArea(league)}` as Key), '', 'muted', `moves:${league}`))
    for (const kind of ['promoted', 'relegated', 'left', 'entered'] as const) {
      const clubs = moves.filter((m) => m.league === league && m.case === kind).map((m) => carriedClubText(c, m.club))
      if (clubs.length) rows.push(...para(t(`news.move.${kind}` as Key, { clubs: listText(clubs) }), ink(c, ...moves.filter((m) => m.league === league && m.case === kind).map((m) => m.clubId)), `moves:${league}:${kind}`))
    }
  }
  return rows
}

/** One section's rows under its band. */
function sectionRows(c: PageContext, issue: NewsIssueView, s: NewsIssueView['sections'][number]): TtRow[] {
  if (s.id === 'moves') return movesRows(c, s.items)
  const spaced = s.id === 'retirements' || s.id === 'market' || s.id === 'other-leagues'
  return s.items.flatMap((i, n) => [...(n > 0 && spaced ? [gap()] : []), ...itemRows(c, issue, i)])
}

/** The kinds the first part's rows already show on page 100, and the sections they cover; the World sections after the user's own. */
const HOME_SECTIONS = new Set(['growth', 'retirements', 'records', 'boards', 'cups', 'other-division', 'other-leagues', 'moves', 'offers', 'legend'])
// the sponsor's contract. The contracts ending are not among them; Home's Contracts ending block names those clones once, each
// opening his card, and the archive's issue keeps the line
const NOTICES = new Set(['window-open', 'window-close', 'title', 'sponsor'])

/** Page 100's rows from the latest issue that the first part's rows do not show: the notices, then growth, retirements, records, legend. */
export function homeIssueRows(c: PageContext, issue: NewsIssueView): TtRow[] {
  const rows: TtRow[] = []
  const notices = issue.sections.flatMap((s) => s.items).filter((i) => NOTICES.has(i.kind))
  if (notices.length) rows.push(gap(), ...notices.flatMap((i) => itemRows(c, issue, i)))
  for (const s of issue.sections) {
    if (!HOME_SECTIONS.has(s.id)) continue
    rows.push(gap(), bar(t(`news.section.${s.id}` as Key)), ...sectionRows(c, issue, s))
  }
  return rows
}

/** A whole issue as the archive shows it: masthead, lead, then every section in the §12.9 order. */
export function issueRows(c: PageContext, league: string, issue: NewsIssueView): TtRow[] {
  const rows: TtRow[] = [...mastheadRows(league, issue, true, false), ...leadRows(c, issue)]
  for (const s of issue.sections) {
    // the user's match and the round under the label of his division and the matchday
    const label = (s.id === 'match' || s.id === 'round') && issue.matchday !== null ? leagueLabel(c, issue.matchday, `${s.id}-label`) : []
    rows.push(gap(), bar(t(`news.section.${s.id}` as Key)), ...label, ...sectionRows(c, issue, s))
  }
  return rows
}

/** The headlines of an issue, lead first, in the order its page shows them. */
export function headlines(c: PageContext, issue: NewsIssueView): string[] {
  const items = [...(issue.lead ? [issue.lead] : []), ...issue.sections.flatMap((s) => s.items)]
  return items.flatMap((i) => { const h = itemText(c, issue, i); return h ? [h] : [] })
}

/** A deal on the Transfers page: who went where with its fee on the right, then its wage a season and length. */
export function dealRows(c: PageContext, d: TransferItemView, key: string): TtRow[] {
  const terms = d.kind === 'purchase' || d.kind === 'pre-agreement' || d.kind === 'pre-contract' || d.kind === 'free-agent' || d.kind === 'renewal' || d.kind === 'upkeep'
  return [...dealLines(c, d, `deal:${key}`), ...(terms ? [dealTermsRow(d, `terms:${key}`)] : [])]
}

/** a deal's wage a season and its years on Transfers, under the deal's row; the page's head names only the fee (`transfersHead`). */
// indented two columns under its deal, as the deal's wrapped rows, so each deal's first row shows where it starts
function dealTermsRow(d: TransferItemView, key: string): TtRow {
  return { ...line(`  ${t('transfers.terms', { wage: formatCredits(seasonK(d.wageK)), years: t('transfers.years', { count: d.years }) })}`, '', 'muted'), key }
}

/** Transfers' head line, naming the fee on the right of every deal; no left text names the wage and the years. */
export const transfersHead = (): TtRow => line('', t('transfers.head-fee'), 'muted', 'terms-head')

/**
 * The deals each window of Transfers writes before the reader asks for more, and how many each tap of More adds to each (P6). 25,
 * since the deals agreed on matchdays fill the "During the season" band (`transfers-page.test.ts` holds the rows the first open and
 * the first More write).
 */
export const TRANSFERS_PAGE = 25

/** The season's items grouped by window, the latest window first and the newest item first inside each; `keep` leaves items out. */
export function byWindow(items: TransferItemView[], keep: (d: TransferItemView) => boolean = () => true): { window: TransferItemView['window']; items: { d: TransferItemView; index: number }[] }[] {
  const groups: { window: TransferItemView['window']; items: { d: TransferItemView; index: number }[] }[] = []
  for (let i = items.length - 1; i >= 0; i--) {
    const d = items[i]
    if (!keep(d)) continue
    let g = groups.find((x) => x.window === d.window)
    if (!g) groups.push(g = { window: d.window, items: [] })
    g.items.push({ d, index: i })
  }
  return groups
}

/** a deal in which the user's club is a party, as seller, buyer or the club that renews, releases or keeps the clone. */
const ownDeal = (c: PageContext, d: TransferItemView): boolean => c.userClubId !== null && (d.fromClubId === c.userClubId || d.toClubId === c.userClubId)

/** a deal's fee, the sum on the right of its row; 0 for a deal with none (a free transfer, a renewal, a release). */
const feeOf = (d: TransferItemView): number => (d.kind === 'purchase' || d.kind === 'pre-agreement' || d.kind === 'taken-over' || d.kind === 'chose-other' ? d.feeK : 0)
/**
 * the deals with a fee first, the highest fee first; the deals with none after them, the highest wage first; equal sums the latest
 * deal first.
 */
export const byFee = (a: { d: TransferItemView; index: number }, b: { d: TransferItemView; index: number }): number =>
  Number(feeOf(b.d) > 0) - Number(feeOf(a.d) > 0) || feeOf(b.d) - feeOf(a.d) || (feeOf(a.d) > 0 ? 0 : b.d.wageK - a.d.wageK) || b.index - a.index

/**
 * Transfers' deals: each window's bar and its first `shown` deals, the latest window first, so the expired contracts of the
 * rollover never hide the summer's first deals; `more` the deals the next tap of More writes and `left` the deals not written. The
 * deals of the user's club come first, under their own heading, and under no window's bar. Each heading's deals in `byFee`'s order,
 * so its first page holds its biggest deals and each More the next ones.
 */
export function transferRows(c: PageContext, items: TransferItemView[], shown: number): { rows: TtRow[]; more: number; left: number } {
  const rows: TtRow[] = []
  let more = 0
  let left = 0
  const own = items.flatMap((d, index) => (ownDeal(c, d) ? [{ d, index }] : [])).sort(byFee)
  const groups = [
    ...(own.length ? [{ head: { ...bar(t('transfers.own')), key: 'own-head' }, items: own }] : []),
    ...byWindow(items, (d) => !ownDeal(c, d)).map((g) => ({ head: { ...bar(t(`transfers.window.${g.window}` as Key)), key: `window:${g.window}` }, items: g.items.sort(byFee) })),
  ]
  for (const g of groups) {
    rows.push(gap(), g.head)
    for (const { d, index } of g.items.slice(0, shown)) rows.push(...dealRows(c, d, `${index}-${d.cloneId}`))
    left += Math.max(0, g.items.length - shown)
    more += Math.min(TRANSFERS_PAGE, Math.max(0, g.items.length - shown))
  }
  return { rows, more, left }
}
