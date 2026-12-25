// MatchSummary: one of the user's matches in full: the two sides and the score with each side's scorers, the attendance of a home
// league match (WM-101), each of his clones' ratings (WM-68), then the match's cards (WM-169), changes (WM-161) and injuries
// (WM-178) of both sides, each with its minute and club, by its short name (DEC-55). A section with nothing in it is left out. The
// summary is the first tab of the match report (MatchReport), whose second tab holds both sides' ratings; under the score, each
// goal with its minute, the penalty mark and its assist, read from the match's record.
import { useRef, type ReactNode } from 'react'

import { t } from '../i18n/t.ts'
import type { ResultFixtureView } from '../worker/protocol.ts'
import { ChangeArrow } from './ChangeMark.tsx'
import { ManagerKey, RefereeKey } from './PersonCard.tsx'
import { InjuryTag } from './InjuryTag.tsx'
import { minuteLabel } from './match/clock.ts'
import { goalAssists } from './match/report.ts'
import { NameKey } from './NameKey.tsx'
import { ScorerList } from './ScorerList.tsx'
import { useWholeNames } from './useWholeNames.ts'
import { useCareer } from '../stores/career.ts'
import { KitChip } from './FriendliesCard.tsx'
import type { ClubRowView } from '../worker/protocol.ts'
import { useMatchRecord } from './useMatchRecord.ts'
import { VersionCache } from './version-cache.ts'

type Card = ResultFixtureView['cards'][number]

/** A booking: one flat card, yellow or red; a second yellow is the yellow card with the red one cut over its corner (P8). */
export function CardMark({ kind }: { kind: Card['kind'] }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0" data-testid="card-mark" data-kind={kind}>
      {kind !== 'red' && <polygon points="5,3 16,4.5 14,21 3,19.5" fill="var(--color-card-yellow)" />}
      {kind !== 'yellow' && <polygon points={kind === 'red' ? '7,3 18,4.5 16,21 5,19.5' : '11,6 21,7.5 19,22 9,20.5'} fill="var(--color-card-red)" />}
    </svg>
  )
}

/** One line of a minute's list: the minute, what happened, and the club it happened to. */
function MinuteRow({ minute, plus, club, testId, children }: {
  minute: number; plus: number; club: { id: number; name: string; own: boolean; row: ClubRowView | null }; testId: string; children: ReactNode
}) {
  return (
    <li className="summary-cols minute-row table-row" data-testid={testId} data-minute={minute} data-plus={plus} data-club={club.id}>
      <span className="t-data text-muted">{minuteLabel(minute, plus)}</span>
      <span className="flex min-w-0 flex-wrap items-center gap-x-2">{children}</span>
      <span data-testid="summary-club" className={`summary-club t-label text-right${club.own ? ' own-text' : ' text-muted'}`}>
        <KitChip club={club.row} />
        <span>{club.name}</span>
      </span>
    </li>
  )
}

const byMinute = <T extends { minute: number; plus: number }>(rows: readonly T[]): T[] =>
  [...rows].sort((a, b) => a.minute - b.minute || a.plus - b.plus)

/** Each record's goals' assists, by its key (useMatchRecord), worked out once; the career's current version's only. */
const assistsRead = new VersionCache<ReturnType<typeof goalAssists>>()

export function MatchSummary({ fixture, user, nameOf, stage, title, attendance, note }: {
  fixture: ResultFixtureView; user: number | null; nameOf: (clubId: number) => string
  /** Kept for its callers (the summary names each row's club as the head writes it). */
  shortOf: (clubId: number) => string
  /** A cup match's stage, on its panel. */
  stage?: string
  /** A line over the score: the cup and its stage. */
  title?: ReactNode
  /** The attendance and the seats of a home league match, when the matchday's events carried them. */
  attendance?: { attendance: number; capacity: number; text: string } | null
  /** Lines under the score: a cup match's neutral venue, extra time and penalties. */
  note?: ReactNode
}) {
  const f = fixture
  const side = f.homeId === user ? 'home' : f.awayId === user ? 'away' : null
  const clubs = useCareer((s) => s.clubs)
  const clubOf = (s: 'home' | 'away') => {
    const id = s === 'home' ? f.homeId : f.awayId
    return { id, name: nameOf(id), own: s === side, row: clubs?.clubs.find((c) => c.clubId === id) ?? null }
  }
  // : each goal's assist, from the match's record as the match page's marks read it; the goals show without one until it is read,
  // and for a match whose record the engine no longer holds
  const { key, record } = useMatchRecord(f.competition, f.fixture, f.report && f.scorers.length > 0)
  let assists = record && record !== 'gone' ? assistsRead.get(key) : undefined
  if (assists === undefined && record && record !== 'gone') { assists = goalAssists(record, f.scorers); assistsRead.set(key, assists) }
  // when a side's name or a scorer's holds a word wider than its half, the home side stands over the away side
  const head = useRef<HTMLDivElement>(null)
  useWholeNames(head, `${nameOf(f.homeId)}|${nameOf(f.awayId)}|${f.scorers.length}`)
  return (
    <div className="flex flex-col gap-4" data-testid="summary">
      <section
        className="panel" data-testid="result-own" data-home={f.homeId} data-away={f.awayId}
        data-score={`${f.homeGoals}-${f.awayGoals}`} data-stage={stage}
      >
        {title}
        <div ref={head} className="summary-head" data-fit="">
          <span className={`text-right font-semibold${side === 'home' ? ' own-text' : ''}`} data-name="">{nameOf(f.homeId)}</span>
          <span className="t-heading" data-testid="result-score">{t('league.score', { home: f.homeGoals, away: f.awayGoals })}</span>
          <span className={`font-semibold${side === 'away' ? ' own-text' : ''}`} data-name="">{nameOf(f.awayId)}</span>
          <div className="text-right" data-name=""><ScorerList goals={f.scorers} side="home" testId="scorers-home" itemTestId="scorer" minutes /></div><span />
          <div data-name=""><ScorerList goals={f.scorers} side="away" testId="scorers-away" itemTestId="scorer" minutes /></div>
        </div>
        {f.scorers.length === 0 && <p className="t-label m-0 mt-2 text-center text-muted">{t('result.no-goals')}</p>}
        {note}
        {/* the two managers, home first as the head, and the referee the match's result stores, each a key to his card */}
        <p className="m-0 mt-2 text-center text-muted" data-testid="result-managers">
          {t('people.managers')} <ManagerKey clubId={f.homeId} testId="result-manager" /> · <ManagerKey clubId={f.awayId} testId="result-manager" />
        </p>
        {f.referee && <p className="m-0 text-center text-muted" data-testid="result-referee"><RefereeKey name={f.referee} /></p>}
        {attendance && side === 'home' && (
          <p className="t-label m-0 mt-2 text-center text-muted" data-testid="result-attendance" data-attendance={attendance.attendance} data-capacity={attendance.capacity}>
            {attendance.text}
          </p>
        )}
      </section>
      {f.scorers.length > 0 && (
        <section>
          <h2 className="t-label m-0 mb-1 text-muted">{t('result.goals')}</h2>
          <ul className="rows m-0 list-none p-0 -mx-4" data-testid="result-goals" data-assists={assists ? 'read' : 'none'}>
            {f.scorers.map((g, i) => {
              const assist = assists?.[i] ?? null
              const own = g.ownBy !== null && g.ownName ? { cloneId: g.ownBy, name: g.ownName } : null
              return (
                <MinuteRow key={i} minute={g.minute} plus={g.plus} club={clubOf(g.side)} testId="goal-row">
                  <span data-testid="goal-scorer">
                    {own ? <NameKey cloneId={own.cloneId} name={own.name} />
                      : g.cloneId !== null && g.name ? <NameKey cloneId={g.cloneId} name={g.name} /> : t('result.own-goal')}
                  </span>
                  {own && <span className="t-label text-muted" data-testid="goal-og">{t('result.og')}</span>}
                  {g.penalty && <span className="t-label text-muted" data-testid="goal-pen">{t('result.pen')}</span>}
                  {/* the assist takes its own line under the scorer (w-full wraps it), whatever the width and the names */}
                  {assist && (
                    <span className="t-label w-full text-muted" data-testid="goal-assist">{t('result.assist')} <NameKey cloneId={assist.cloneId} name={assist.name} /></span>
                  )}
                </MinuteRow>
              )
            })}
          </ul>
        </section>
      )}
      {f.cards.length > 0 && (
        <section>
          <h2 className="t-label m-0 mb-1 text-muted">{t('result.cards')}</h2>
          <ul className="rows m-0 list-none p-0 -mx-4" data-testid="result-cards">
            {byMinute(f.cards).map((c, i) => (
              <MinuteRow key={i} minute={c.minute} plus={c.plus} club={clubOf(c.side)} testId="card-row">
                <CardMark kind={c.kind} />
                {c.name ? <span><NameKey cloneId={c.cloneId} name={c.name} /></span> : null}
                {c.kind === 'second-yellow' && <span className="t-label text-muted">{t('result.second-yellow')}</span>}
              </MinuteRow>
            ))}
          </ul>
        </section>
      )}
      {f.changes.length > 0 && (
        <section>
          <h2 className="t-label m-0 mb-1 text-muted">{t('result.changes')}</h2>
          <ul className="rows m-0 list-none p-0 -mx-4" data-testid="result-changes">
            {byMinute(f.changes).map((c, i) => (
              <MinuteRow key={i} minute={c.minute} plus={c.plus} club={clubOf(c.side)} testId="change-row">
                <span className="change-side"><ChangeArrow kind="on" /><span data-testid="change-in">{c.inName ? <NameKey cloneId={c.inId} name={c.inName} /> : null}</span></span>
                <span className="change-side"><ChangeArrow kind="off" /><span data-testid="change-out">{c.outName ? <NameKey cloneId={c.outId} name={c.outName} /> : null}</span></span>
              </MinuteRow>
            ))}
          </ul>
        </section>
      )}
      {/* no section when the match injured no one */}
      {f.injuries.length > 0 && (
        <section data-testid="result-injuries">
          <h2 className="t-label m-0 mb-1 text-muted">{t('result.injuries')}</h2>
          <ul className="rows m-0 list-none p-0 -mx-4">
            {byMinute(f.injuries).map((i) => (
              <MinuteRow key={i.cloneId} minute={i.minute} plus={i.plus} club={clubOf(i.side)} testId={`injury-${i.cloneId}`}>
                {i.name ? <span><NameKey cloneId={i.cloneId} name={i.name} /></span> : null}
                <InjuryTag matchdays={i.matchdays} />
              </MinuteRow>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
