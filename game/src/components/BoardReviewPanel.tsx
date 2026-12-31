// BoardReviewPanel: the board's review of a season, on the Board and on Season complete.
import type { BoardReviewView, CupObjective, ObjectiveLevel, UserSackingView } from '../worker/protocol.ts'
import { t } from '../i18n/t.ts'
import type { Key } from '../i18n/en.ts'
import { useCareer } from '../stores/career.ts'
import { confidenceText, cupObjectiveText, objectiveText, reasonText } from './board-text.ts'
import { cupName } from './competition-names.ts'

/** WM-283: the board's review of a season, or the reasons of a sacking at its review, as Season complete and the Board page show it. */
export function BoardReviewPanel({ testId, review, league, place, cup, confidenceOutOf100, division, sacking = null }: {
  testId: string; review: BoardReviewView | null; league: ObjectiveLevel; place: number; cup: CupObjective | null
  confidenceOutOf100: number; division: number; sacking?: UserSackingView | null
}) {
  // the store's list itself: a fresh [] from the selector, while the clubs load, would render without end (zustand 5)
  const clubs = useCareer((s) => s.clubs)?.clubs ?? []
  if (sacking) {
    const club = clubs.find((c) => c.clubId === sacking.clubId) ?? null
    const div = club?.division ?? division
    const count = clubs.filter((c) => c.division === div).length || 20
    return (
      <section className="panel m-0" data-testid={testId}>
        <h2 className="t-label m-0 mb-2 text-muted">{t('board.review', { season: sacking.season })}</h2>
        <p className="m-0 mb-2" data-testid="season-review-sacked">{t('board.review.sacked')}</p>
        <ol className="m-0 list-none p-0">
          {sacking.reasons.map((r, i) => (
            <li key={i} data-testid="season-review-reason" data-kind={r.kind}>{reasonText(r, div, count)}</li>
          ))}
        </ol>
      </section>
    )
  }
  if (!review) return null
  const result = review.reached < league ? 'beaten' : review.reached === league ? 'met' : 'missed'
  const delta = review.delta > 0 ? 'up' : review.delta < 0 ? 'down' : 'level'
  const money = review.budget && review.wages ? 'both' : review.budget ? 'budget' : review.wages ? 'wages' : 'met'
  const confidence = confidenceText(confidenceOutOf100)
  return (
    <section className="panel m-0" data-testid={testId}>
      <h2 className="t-label m-0 mb-2 text-muted">{t('board.review', { season: review.season })}</h2>
      <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
        <div className="contents">
          <dt className="t-label text-muted">{t('board.league')}</dt>
          <dd className="m-0" data-testid="season-review-league" data-level={league} data-reached={review.reached} data-result={result}>
            {objectiveText(league, place, division)} · {t(`board.review.${result}` as Key)}
          </dd>
        </div>
        {review.cup !== null && (
          <div className="contents">
            <dt className="t-label text-muted">{t('board.cup')}</dt>
            <dd className="m-0" data-testid="season-review-cup" data-result={review.cup}>
              {cupObjectiveText(cup)} · {t(`board.review.${review.cup}` as Key)}
            </dd>
          </div>
        )}
        {review.trophies.length > 0 && (
          <div className="contents">
            <dt className="t-label text-muted">{t('board.review.trophies')}</dt>
            <dd className="m-0" data-testid="season-review-trophies">
              {review.trophies.map(cupName).join(' · ')}
            </dd>
          </div>
        )}
        <div className="contents">
          <dt className="t-label text-muted">{t('board.money')}</dt>
          <dd className="m-0" data-testid="season-review-money" data-result={money}>{t(`board.review.money.${money}` as Key)}</dd>
        </div>
        <div className="contents">
          <dt className="t-label text-muted">{t('board.confidence')}</dt>
          <dd className="m-0" data-testid="season-review-confidence" data-delta={delta} data-confidence={confidenceOutOf100} aria-label={confidence.label}>
            {confidence.text} · {t(`board.review.confidence.${delta}` as Key)}
          </dd>
        </div>
      </dl>
    </section>
  )
}
