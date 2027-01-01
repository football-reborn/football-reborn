// MatchReport: a played match in four tabs, Summary first: the summary (MatchSummary: the score, each goal with its minute and
// assist, the attendance, the cards, changes and injuries of both sides); the ratings of both line-ups; the statistics the match
// page's Stats panel shows at full time; the commentary from kick-off to the end, as the match page tells it. The statistics and
// the commentary come from the match's record (the engine's match-record), read once one of their tabs opens or the Summary needs
// its assists.
import { useRef, useState, type ReactNode } from 'react'

import { useNav } from '../app/screens.ts'
import type { Key } from '../i18n/en.ts'
import { formatCount, t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { useKept } from '../stores/kept.ts'
import { useNames } from '../stores/names.ts'
import type { ResultFixtureView } from '../worker/protocol.ts'
import { ChangeMark } from './ChangeMark.tsx'
import { minuteLabel } from './match/clock.ts'
import { appsOf } from './match/record.ts'
import { ratingLines, reportLines, reportRows, reportStats, type RatingLine, type ReportLine, type StatValue } from './match/report.ts'
import { MatchSummary } from './MatchSummary.tsx'
import { NameKey } from './NameKey.tsx'
import { PositionCode } from './PositionCode.tsx'
import { RatingBadge } from './RatingBadge.tsx'
import { Spinner } from './Spinner.tsx'
import { useMatchRecord } from './useMatchRecord.ts'
import { useWholeNames } from './useWholeNames.ts'
import { useWide } from './useWide.ts'
import { VersionCache } from './version-cache.ts'

export const REPORT_TABS = ['summary', 'ratings', 'stats', 'commentary'] as const
export type ReportTab = (typeof REPORT_TABS)[number]

/** What the report's last two tabs read: the commentary's lines and each side's appearances' clone ids and names, the statistics. */
interface Built { lines: ReportLine[]; names: { cloneId: number; c: string; l: string }[][]; stats: StatValue[] }

/** What was built from each record read, so a tab opened again or a report reopened builds nothing; the career's current version's only. */
const built = new VersionCache<Built>()

/** The record of match (`competition`, `fixture`) read and built once `wanted`; null while it is read, 'gone' when the engine holds none. */
function useRecord(competition: number, fixture: number, wanted: boolean): Built | 'gone' | null {
  const season = useCareer((s) => s.career?.season ?? 0)
  const { key, record: v } = useMatchRecord(competition, fixture, wanted)
  if (v === null) return null
  if (v === 'gone') return 'gone'
  let b = built.get(key)
  if (!b) {
    b = {
      lines: reportLines(reportRows(v, season)),
      // each appearance's clone id, in the order of appsOf (the sheet's apps), so a name token opens its card
      names: appsOf(v).map((side, s) => side.map((a, k) => ({ cloneId: v.sheet[s].apps[k].cloneId, c: a.c, l: a.l }))),
      stats: reportStats(v),
    }
    built.set(key, b)
  }
  return b
}

/** A line's text with its name tokens (⟦side:index⟧ a clone, ⟦c0⟧ and ⟦c1⟧ the clubs) in the names mode on screen, as the page writes them. */
function lineText(text: string, names: Built['names'], clubs: [string, string], dna: boolean): ReactNode {
  const out: ReactNode[] = []
  const re = /⟦(\d):(\d+)⟧|⟦c(\d)⟧/g
  let last = 0
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) out.push(text.slice(last, m.index))
    if (m[3] !== undefined) out.push(clubs[Number(m[3])] ?? '')
    else {
      const a = names[Number(m[1])]?.[Number(m[2])]
      // a clone's token is a key to his card, its name the string the mode shows
      if (a) out.push(<NameKey key={m.index} cloneId={a.cloneId} name={dna ? a.l : a.c} />)
    }
    last = re.lastIndex
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

/** one line of the ratings: the slot, the name with his changes' and injury's marks, the clone a substitute replaced, the rating. */
function RatingRow({ line, starter }: { line: RatingLine; starter: boolean }) {
  return (
    <li className="rating-cols table-row" data-testid={`rating-${line.cloneId}`} data-starter={starter} data-clone={line.cloneId}>
      <span className="t-label text-muted"><PositionCode id={line.slot} /></span>
      <span className="rating-who min-w-0">
        <span className="min-w-0" data-testid="rating-name">{line.name ? <NameKey cloneId={line.cloneId} name={line.name} /> : null}</span>
        {line.marks.map((m, i) => <ChangeMark key={i} mark={m} />)}
        {line.replaced && (
          <span className="t-label w-full text-muted" data-testid="rating-for">{t('result.change-for')} <NameKey cloneId={line.replaced.cloneId} name={line.replaced.name} /></span>
        )}
      </span>
      <RatingBadge value={line.rating} />
    </li>
  )
}

/**
 * Both line-ups with each clone's rating (WM-68), the user's club first, else the home side, each under its club's name. The
 * starting eleven in their formation's order, then under a thin divider the substitutes in the order they came on, each change with
 * its arrows and minute and each substitute with the clone he replaced. The user's club's side comes first, whether it played at
 * home or away.
 */
function Ratings({ fixture, user, nameOf, testId }: { fixture: ResultFixtureView; user: number | null; nameOf: (clubId: number) => string; testId: string }) {
  const order = fixture.awayId === user ? ['away', 'home'] as const : ['home', 'away'] as const
  return (
    <div className="flex flex-col gap-4" data-testid={testId}>
      {order.map((side) => {
        const clubId = side === 'home' ? fixture.homeId : fixture.awayId
        const own = clubId === user
        const { starters, subs } = ratingLines(fixture, side)
        return (
          <section key={side}>
            <h2 className={`t-label m-0 mb-1${own ? ' own-text' : ' text-muted'}`}>{nameOf(clubId)}</h2>
            <ul className="rows m-0 list-none p-0 -mx-4" data-testid={`ratings-${side}`} data-own={own} data-club={clubId}>
              {starters.map((l) => <RatingRow key={l.cloneId} line={l} starter />)}
              {subs.length > 0 && <li className="ratings-divider t-label text-muted" data-testid={`ratings-subs-${side}`}>{t('report.ratings.subs')}</li>}
              {subs.map((l) => <RatingRow key={l.cloneId} line={l} starter={false} />)}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

/** The statistics at full time, the home side's on the left and the away side's on the right of each one's name. A club's name
 *  breaks only between its words; one with a word wider than its column puts the head's names on two lines. */
function Stats({ stats, clubs }: { stats: StatValue[]; clubs: [string, string] }) {
  const head = useRef<HTMLDivElement>(null)
  useWholeNames(head, clubs.join('|'))
  return (
    <section data-testid="report-stats">
      <div ref={head} className="stat-cols table-head t-label text-muted" aria-hidden="true" data-fit="">
        <span data-name="">{clubs[0]}</span><span /><span className="text-right" data-name="">{clubs[1]}</span>
      </div>
      <ul className="rows m-0 list-none p-0 -mx-4">
        {stats.map((s) => (
          <li key={s.key} className="stat-cols table-row" data-testid="report-stat" data-key={s.key} data-home={s.values[0]} data-away={s.values[1]}>
            <span className="t-data" data-testid="stat-home">
              {s.shown[0]}{s.shares[0] !== null && s.key !== 'possession' && <small className="text-muted"> {s.shares[0]}%</small>}
            </span>
            <span className="t-label text-center text-muted" data-testid="stat-label">{t(s.label)}</span>
            <span className="t-data text-right" data-testid="stat-away">
              {s.shares[1] !== null && s.key !== 'possession' && <small className="text-muted">{s.shares[1]}% </small>}{s.shown[1]}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The commentary, kick-off first: each line with its minute; a goal's line stands out and the score lines after a half read muted. */
function Commentary({ lines, names, clubs, dna }: { lines: ReportLine[]; names: Built['names']; clubs: [string, string]; dna: boolean }) {
  return (
    <ol className="rows m-0 list-none p-0 -mx-4" data-testid="report-commentary">
      {lines.map((l, i) => (
        <li key={i} className={`commentary-cols table-row${l.kind === 'goal' ? ' font-semibold' : ''}`} data-testid="report-line" data-kind={l.kind} data-minute={l.minute} data-plus={l.plus}>
          <span className="t-data text-muted">{minuteLabel(l.minute, l.plus)}</span>
          <span className={l.kind === 'post' ? 'text-muted' : undefined}>{lineText(l.text, names, clubs, dna)}</span>
        </li>
      ))}
    </ol>
  )
}

export function MatchReport({ fixture, user, nameOf, shortOf, attendance, note, title, stage, extra }: {
  fixture: ResultFixtureView; user: number | null; nameOf: (clubId: number) => string; shortOf: (clubId: number) => string
  attendance?: { attendance: number; capacity: number } | null; note?: ReactNode; title?: ReactNode; stage?: string
  /** What follows the summary on its tab: the club's news. */
  extra?: ReactNode
}) {
  const keptId = `report-${fixture.competition}-${fixture.fixture}`
  // the tab stays in useKept, so Back from a clone's Almanac page opens the report on it again; opened anew it starts on Summary
  const [tab, setTabState] = useState<ReportTab>(() => {
    const kept = useNav.getState().move.back ? useKept.getState().lists[keptId]?.tab : undefined
    return REPORT_TABS.find((p) => p === kept) ?? 'summary'
  })
  const setTab = (p: ReportTab) => {
    setTabState(p)
    useKept.getState().keep(keptId, { tab: p })
  }
  const dna = useNames((s) => s.mode) === 'dna'
  const wide = useWide()
  // a match whose record the engine keeps no longer has only the Summary and Ratings tabs
  const available = fixture.report ? REPORT_TABS : REPORT_TABS.slice(0, 2)
  const active: ReportTab = available.includes(tab) ? tab : 'summary'
  // at 900 px the summary stands in the left column and the chosen tab in the right, so the Summary key is left out and the Ratings
  // show while the chosen tab is Summary
  const keys = wide ? available.filter((p) => p !== 'summary') : available
  const shown: ReportTab = wide && active === 'summary' ? 'ratings' : active
  const record = useRecord(fixture.competition, fixture.fixture, fixture.report && (shown === 'stats' || shown === 'commentary'))
  const clubs: [string, string] = [nameOf(fixture.homeId), nameOf(fixture.awayId)]
  const shorts: [string, string] = [shortOf(fixture.homeId), shortOf(fixture.awayId)]
  const waiting = shown === 'stats' || shown === 'commentary'
  const tablist = (
    <div role="tablist" className={`report-tabs mb-4${keys.length === 2 ? ' report-tabs-two' : keys.length === 3 ? ' report-tabs-three' : ''}`} aria-label={t('report.tabs')}>
      {keys.map((p) => (
        <button
          key={p} type="button" role="tab" aria-selected={p === shown} data-testid={`report-tab-${p}`}
          className={`btn btn-back ${p === shown ? 'btn-primary' : ''}`} onClick={() => setTab(p)}
        >{t(`report.tab.${p}` as Key)}</button>
      ))}
    </div>
  )
  const summary = (
    <>
      <MatchSummary
        fixture={fixture} user={user} nameOf={nameOf} shortOf={shortOf} stage={stage} title={title} note={note}
        attendance={attendance ? { ...attendance, text: t('result.attendance', { count: formatCount(attendance.attendance), capacity: formatCount(attendance.capacity) }) } : null}
      />
      {extra}
    </>
  )
  const body = (
    <>
      {shown === 'ratings' && <Ratings fixture={fixture} user={user} nameOf={nameOf} testId="result-ratings" />}
      {waiting && !fixture.report && <p className="m-0 text-muted" data-testid="report-gone">{t('report.gone')}</p>}
      {waiting && fixture.report && record === null && <p className="flex items-center gap-3"><Spinner label={t('report.loading')} />{t('report.loading')}</p>}
      {waiting && record === 'gone' && <p className="m-0 text-muted" data-testid="report-gone">{t('report.gone')}</p>}
      {shown === 'stats' && record && record !== 'gone' && <Stats stats={record.stats} clubs={shorts} />}
      {shown === 'commentary' && record && record !== 'gone' && <Commentary lines={record.lines} names={record.names} clubs={clubs} dna={dna} />}
    </>
  )
  if (wide) {
    return (
      <div className="report-split" data-testid="match-report" data-tab={active} data-split="true" data-competition={fixture.competition} data-fixture={fixture.fixture}>
        <div className="flex min-w-0 flex-col gap-6" data-testid="report-main">{summary}</div>
        <div className="flex min-w-0 flex-col" data-testid="report-side">
          {keys.length > 1 && tablist}
          {body}
        </div>
      </div>
    )
  }
  return (
    <div className="flex flex-col" data-testid="match-report" data-tab={active} data-competition={fixture.competition} data-fixture={fixture.fixture}>
      {tablist}
      {shown === 'summary' && <div className="flex flex-col gap-6">{summary}</div>}
      {body}
    </div>
  )
}
