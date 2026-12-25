// WM-280, WM-281, WM-283, WM-286: the Board page: the season's objectives in words with the lowest place that meets each, the
// confidence as a number out of 100 and the board's worry, what moves the confidence by the sign of each term (no number, P7), and
// the board's review when there is one. Opened from Home's Board confidence row; Back returns there. Without a board it says there
// is no club.
import type { UserBoardView } from '../worker/protocol.ts'

import { useNav } from '../app/screens.ts'
import { t } from '../i18n/t.ts'
import type { Key } from '../i18n/en.ts'
import { useCareer } from '../stores/career.ts'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import { confidenceText, cupObjectiveText, objectiveText, termSign, termText } from '../components/board-text.ts'
import { BoardReviewPanel } from '../components/BoardReviewPanel.tsx'

export function Board() {
  const nav = useNav()
  const career = useCareer((s) => s.career)
  if (!career) return null
  const board: UserBoardView | null = career.board
  const division = career.division
  const confidence = board ? confidenceText(board.confidenceOutOf100) : null
  return (
    <ScreenFrame name="board" title={t('board.title')} onBack={nav.back} wide>
      {!board ? <p className="m-0">{t('home.no-club')}</p> : (
        <div className="flex flex-col gap-4">
          <section className="panel m-0" data-testid="board-objectives" data-season={board.season}>
            <h2 className="t-label m-0 mb-2 text-muted">{t('board.objectives', { season: board.season })}</h2>
            <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
              <div className="contents">
                <dt className="t-label text-muted">{t('board.league')}</dt>
                <dd className="m-0" data-testid="board-league" data-level={board.league} data-place={board.place}>{objectiveText(board.league, board.place, division)}</dd>
              </div>
              <div className="contents">
                <dt className="t-label text-muted">{t('board.cup')}</dt>
                <dd className="m-0" data-testid="board-cup" data-cup={board.cup ?? 'none'}>{cupObjectiveText(board.cup)}</dd>
              </div>
              <div className="contents">
                <dt className="t-label text-muted">{t('board.money')}</dt>
                <dd className="m-0" data-testid="board-money">{t('board.money.text')}</dd>
              </div>
            </dl>
          </section>
          <section className="panel m-0">
            <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
              <div className="contents">
                <dt className="t-label text-muted">{t('board.confidence')}</dt>
                <dd className="m-0" data-testid="board-confidence" data-confidence={board.confidenceOutOf100} aria-label={confidence!.label}>{confidence!.text}</dd>
              </div>
            </dl>
            {board.worried && <p className="m-0 mt-2" data-testid="board-worried">{t('board.worried')}</p>}
          </section>
          <section className="panel m-0" data-testid="board-terms">
            <h2 className="t-label m-0 mb-2 text-muted">{t('board.moves')}</h2>
            <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
              {(['results', 'place', 'fans', 'money'] as const).map((k) => (
                <div key={k} className="contents">
                  <dt className="t-label text-muted">{t(`board.term.${k}` as Key)}</dt>
                  <dd className="m-0" data-testid={`board-term-${k}`} data-sign={termSign(board.terms[k])}>{termText(k, board.terms[k])}</dd>
                </div>
              ))}
            </dl>
          </section>
          {board.review !== null && (
            <BoardReviewPanel
              testId="board-review" review={board.review} league={board.league} place={board.place} cup={board.cup}
              confidenceOutOf100={board.confidenceOutOf100} division={division}
            />
          )}
        </div>
      )}
    </ScreenFrame>
  )
}
