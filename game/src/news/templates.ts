// The text of a news item (runtime-design §12.9): the catalogue's templates news.<kind>[.<case>].<n> and the lead's
// news.<kind>[.<case>].standfirst.<n>, the variant chosen by pickVariant, the placeholders filled from the item. A clone is named
// in the name switch's mode and otherwise called "the clone"; money and stars go through their formatters.
import { en, type Key } from '../i18n/en.ts'
import { cloneNameText, type NameMode } from '../i18n/names.ts'
import { capital, contractEnd, formatCredits, t, type Params } from '../i18n/t.ts'
import type { ClubRowView, CloneNameView, NewsClubNameView, NewsIssueView, NewsItemView } from '../worker/protocol.ts'
import { wageText } from '../components/wage.ts'
import { sponsorName } from '../sponsors/store.ts'
import { pickVariant } from './variant.ts'
import { divisionLeague, divisionTier, leagueArea } from '../app/world-shape.ts'
import type { Person } from '../components/terminal.ts'
import { reasonsText } from '../components/board-text.ts'

export interface TextContext { clubs: ClubRowView[]; mode: NameMode; userClubId: number | null }

/** The number of variants of each template base, read once from the catalogue. */
const COUNTS = new Map<string, number>()
for (const k of Object.keys(en)) {
  const m = /^(news\..+)\.(\d+)$/.exec(k)
  if (m) COUNTS.set(m[1], Math.max(COUNTS.get(m[1]) ?? 0, Number(m[2])))
}

/** A club's name as the switch shows it: the Latin name under Clones, the real club under Legends (DEC-55). */
export function clubText(c: TextContext, id: number | null, form: 'long' | 'short' = 'long'): string {
  const k = id === null ? undefined : c.clubs.find((x) => x.clubId === id)
  if (!k) return ''
  if (c.mode === 'dna' && k.realName) return k.realName
  return form === 'short' ? k.shortName : k.name
}
/** the names an item carries for a club that may have left the world, as the switch shows them. */
export function carriedClubText(c: TextContext, club: NewsClubNameView | null, form: 'long' | 'short' = 'long'): string {
  if (!club) return ''
  if (c.mode === 'dna' && club.realName) return club.realName
  return form === 'short' ? club.shortName : club.name
}
export const nameText = (c: TextContext, n: CloneNameView | null): string => (n ? cloneNameText(n, c.mode, 'first-code') : t('news.the-clone'))

/** `a, b and c`. */
export function listText(items: string[]): string {
  if (items.length <= 1) return items[0] ?? ''
  return t('news.and', { a: items.slice(0, -1).join(', '), b: items[items.length - 1] })
}
const count = (key: string, n: number): string => t(key as Key, { count: n })

/** The placeholders of an item's templates. */
export function itemParams(c: TextContext, item: NewsItemView): Params {
  switch (item.kind) {
    case 'user-match': {
      const home = c.userClubId === null || item.homeId === c.userClubId
      const own = home ? item.homeGoals : item.awayGoals, other = home ? item.awayGoals : item.homeGoals
      return {
        club: clubText(c, home ? item.homeId : item.awayId), opponent: clubText(c, home ? item.awayId : item.homeId), score: `${own}–${other}`,
        venue: t(home ? 'news.venue-at.home' : 'news.venue-at.away'), matchday: 0,
      }
    }
    case 'title': return { club: clubText(c, item.clubId), points: item.points, remaining: count('news.n-matchdays', item.matchdaysLeft) }
    case 'draft-open': return { count: item.count }
    case 'window-open': return { count: count('news.n-days', item.count) }
    case 'window-close': return { deals: count('news.n-deals', item.count) }
    case 'contracts-ending': return { names: listText(item.clones.map((x) => nameText(c, x.name))), end: contractEnd(item.untilSeason), season: item.untilSeason }
    case 'transfer': {
      const d = item.item
      return {
        name: nameText(c, d.name), from: clubText(c, d.fromClubId), to: clubText(c, d.toClubId), club: clubText(c, d.toClubId ?? d.fromClubId),
        fee: formatCredits(d.feeK), wage: wageText(d.wageK), years: count('news.n-years', d.years),
        // WM-245: when a pre-agreement's clone joins: in January for the winter window, in the summer for the summer one; next
        // season for a clone who moved this season
        when: d.nextSeason ? t('news.when.next') : d.joins ? t(d.joins.window === 'winter' ? 'news.when.winter' : 'news.when.summer') : '',
      }
    }
    case 'injury': return { name: nameText(c, item.name), club: clubText(c, item.clubId), duration: count('news.n-matchdays', item.matchdays) }
    case 'stars': {
      const moved = item.changes.filter((ch) => (item.case === 'up' ? ch.to > ch.from : ch.to < ch.from))
      return { name: nameText(c, item.name), age: item.age, categories: listText(moved.map((ch) => t(`cat.${ch.category}` as Key))) }
    }
    case 'youth-pick': return { name: nameText(c, item.name), club: clubText(c, item.clubId), pick: t('news.pick-of', { pick: item.pick + 1, round: item.round + 1 }) }
    case 'retired':
      return {
        name: nameText(c, item.name), age: item.age, clubs: listText(item.clubs.map((id) => clubText(c, id)).filter(Boolean)),
        seasons: count('news.n-seasons', item.seasons), starts: count('news.n-starts', item.starts), goals: count('news.n-goals', item.goals),
        trophies: count('news.n-trophies', item.trophies),
      }
    case 'record':
      return {
        name: nameText(c, item.name), club: clubText(c, item.clubId), value: item.value, fee: formatCredits(item.value),
        previous: item.previousValue ?? 0, season: item.previousSeason ?? 0,
      }
    case 'legend':
      return { name: nameText(c, item.name), competition: item.competition ?? '', times: count('news.n-times', item.count ?? 1), born: item.birthYear ?? '' }
    case 'champion': return { club: clubText(c, item.clubId), points: item.points }
    case 'job-offer':
      return { club: carriedClubText(c, item.club), division: item.division === null ? '' : t(`division.${divisionTier(item.division)}` as Key, { league: t(`league.genitive.${leagueArea(divisionLeague(item.division))}` as Key) }) }
    // WM-282, WM-286: the user's sacking carries its matchday and the board's reasons; a club's sacking and the board's worry
    case 'user-sacked': {
      const division = item.clubId === null ? 0 : c.clubs.find((x) => x.clubId === item.clubId)?.division ?? 0
      const clubs = c.clubs.filter((x) => x.division === division).length || 20
      return {
        club: carriedClubText(c, item.club), matchday: item.matchday ?? 0,
        reasons: item.reasons ? reasonsText(item.reasons, division, clubs) : '',
      }
    }
    case 'manager-sacked':
      return { club: carriedClubText(c, item.club), coach: nameText(c, item.coach), matchday: item.matchday ?? 0 }
    case 'board-worried': return { club: carriedClubText(c, item.club) }
    case 'manager-retired':
      return {
        name: nameText(c, item.name), club: carriedClubText(c, item.club), age: item.age, seasons: count('news.n-seasons', item.seasons),
        trophies: count('news.n-trophies', item.trophies),
      }
    case 'sponsor': return { sponsor: sponsorName(item.brand), club: clubText(c, item.clubId), fee: formatCredits(item.feeK), season: item.until }
    case 'sale-order':   // WM-241
      return {
        club: clubText(c, item.clubId), matchdays: count('news.n-matchdays', item.matchdays), name: nameText(c, item.name),
        buyer: clubText(c, item.buyerId), fee: formatCredits(item.feeK),
      }
    default: return {}
  }
}

/**
 * the people an item names, each with the text itemParams gives him, so the teletext's rows can make their names keys. A clone with
 * no id or no name, and any other item, names none.
 */
export function itemPeople(c: TextContext, item: NewsItemView): { person: Person; text: string }[] {
  const clone = (id: number | null, name: CloneNameView | null): { person: Person; text: string }[] =>
    id === null || name === null ? [] : [{ person: { kind: 'clone', id }, text: nameText(c, name) }]
  switch (item.kind) {
    case 'transfer': return clone(item.item.cloneId, item.item.name)
    case 'injury': return clone(item.cloneId, item.name)
    case 'stars': return clone(item.cloneId, item.name)
    case 'youth-pick': return clone(item.cloneId, item.name)
    case 'retired': return clone(item.cloneId, item.name)
    case 'record': return clone(item.cloneId, item.name)
    case 'legend': return clone(item.cloneId, item.name)
    case 'sale-order': return clone(item.cloneId, item.name)
    case 'contracts-ending': return item.clones.flatMap((x) => clone(x.cloneId, x.name))
    case 'manager-retired': return item.name ? [{ person: { kind: 'manager', name: item.name }, text: nameText(c, item.name) }] : []
    default: return []
  }
}

/** The template base of an item, or null for a kind written as data (round, table, scorers, season, more). */
export function templateBase(item: NewsItemView): string | null {
  switch (item.kind) {
    case 'round': case 'table': case 'scorers': case 'season': case 'more': case 'other-division': case 'other-league': case 'cup-match': case 'move': return null
    // WM-245: a free agent's pre-agreement, from no club, reads as a pre-signing
    case 'transfer':
      return item.case === 'pre-agreement' && item.item.fromClubId === null ? 'news.transfer.pre-signing' : `news.transfer.${item.case}`
    case 'user-match': case 'injury': case 'stars': case 'retired': case 'record': case 'legend': case 'sponsor': case 'sale-order': case 'manager-retired':
      return `news.${item.kind}.${item.case}`
    // WM-286: a sacking at a matchday or at the review, and the user's own by the board
    case 'manager-sacked': return item.matchday === null ? 'news.manager-sacked.review' : 'news.manager-sacked.matchday'
    case 'board-worried': return 'news.board-worried'
    case 'user-sacked':
      if (item.reasons === undefined) return 'news.user-sacked'
      return item.matchday != null ? 'news.user-sacked.board' : 'news.user-sacked.review'
    default: return `news.${item.kind}`
  }
}

/** The item's text in the issue: its headline, or with `standfirst` its standfirst; null when the catalogue has none. */
export function itemText(c: TextContext, issue: Pick<NewsIssueView, 'season' | 'tag' | 'matchday' | 'window' | 'issue'>, item: NewsItemView, part: 'headline' | 'standfirst' = 'headline'): string | null {
  const root = templateBase(item)
  if (!root) return null
  const base = part === 'standfirst' ? `${root}.standfirst` : root
  const n = COUNTS.get(base) ?? 0
  if (!n) return null
  const params = itemParams(c, item)
  if (item.kind === 'user-match') params.matchday = issue.matchday ?? 0
  // a window notice names its window: the issue's, or the winter one that matchday 19's issue opens
  if (item.kind === 'window-open' || item.kind === 'window-close') params.window = t(`news.window.${issue.window ?? (issue.issue === 'matchday' ? 'winter' : 'summer')}` as Key)
  const text = t(`${base}.${pickVariant(issue.season, issue.tag, item.key, n) + 1}` as Key, params)
  // a sponsor's name stays as the company writes it ("lowcase.example") at the start of a line
  return item.kind === 'sponsor' && text.startsWith(String(params.sponsor)) ? text : capital(text)
}
