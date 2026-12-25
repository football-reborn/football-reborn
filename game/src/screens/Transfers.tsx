// Page 120, Transfers (runtime-design §12.9): every transfer-news item of the season, the current window first and the newest deal
// first inside it, each with who went where, the fee, the wage and the length. After the rollover the contracts that expired show
// under their own band. Read ahead with the Home's news (P6); Back returns where it came from. A season holds hundreds of deals on
// the four-league world (about 700 in season 1, over 2,000 from season 2), so each window writes its newest TRANSFERS_PAGE deals
// and a button under the page writes the next ones of every window on demand (P6). No title or story under the screen's title; one
// head line names the wage a season, the years and the fee, and each deal's terms row holds the figures alone. The deals of the
// user's club come first under their own heading, so his renewal or signing of the day is not buried among every club's deals.
import { useEffect, useState } from 'react'

import { useNav } from '../app/screens.ts'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import { Terminal } from '../components/Terminal.tsx'
import { TRANSFERS_PAGE, transferRows, transfersHead } from '../components/news-page.ts'
import { header, story, type TtRow } from '../components/terminal.ts'
import type { Key } from '../i18n/en.ts'
import { formatStamp, summerDayDate, t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { useKept, type TransfersScope } from '../stores/kept.ts'
import { useNames } from '../stores/names.ts'
import { useNews } from '../stores/news.ts'
import { phaseDate } from '../app/phase.ts'

const SCOPES: readonly TransfersScope[] = ['club', 'league', 'all']
const SCOPE_NONE: Record<TransfersScope, Key> = {
  club: 'transfers.none-club', league: 'transfers.none-league', all: 'transfers.none',
}

export function Transfers() {
  const nav = useNav()
  const career = useCareer((s) => s.career)
  const clubs = useCareer((s) => s.clubs)
  const mode = useNames((s) => s.mode)
  const transfers = useNews((s) => s.transfers)
  const aheadVersion = useNews((s) => s.aheadVersion)
  const scope = useKept((s) => s.transfersScope)
  // the deals More has written are kept, so Back from an Almanac page returns to the same list
  const keptId = 'tt-120'
  const [shown, setShown] = useState(() => (useNav.getState().move.back ? useKept.getState().lists[keptId]?.shown ?? TRANSFERS_PAGE : TRANSFERS_PAGE))
  useEffect(() => { useKept.getState().keep(keptId, { shown }) }, [shown])
  // only the rows More adds reach screen readers a moment late; a scope's list is read at once
  const [grown, setGrown] = useState(false)
  const showMore = () => { setGrown(true); setShown(shown + TRANSFERS_PAGE) }
  useEffect(() => { if (career) void useNews.getState().loadAhead(career.version) }, [career])
  if (!career) return null
  const ctx = { clubs: clubs?.clubs ?? [], mode, userClubId: career.userClubId }
  const items = transfers?.items ?? []
  const userClub = career.userClubId === null ? null : clubs?.clubs.find((c) => c.clubId === career.userClubId) ?? null
  // My club is a deal to or from the user's club; My league one to or from a club of his league and division
  const inLeague = (id: number | null): boolean => {
    if (id === null || !userClub) return false
    const k = clubs?.clubs.find((c) => c.clubId === id)
    return !!k && k.league === userClub.league && k.division === userClub.division
  }
  const filtered = items.filter((d) => (scope === 'all' ? true
    : scope === 'club' ? (career.userClubId !== null && (d.fromClubId === career.userClubId || d.toClubId === career.userClubId))
      : inLeague(d.fromClubId) || inLeague(d.toClubId)))
  const rows: TtRow[] = [header(120, formatStamp(phaseDate(career) ?? summerDayDate(career.season, 1))), ]
  // the screen's title names the page, and the head line names the deals' figures once; the empty line names the scope
  if (transfers && !filtered.length) rows.push(...story(t(SCOPE_NONE[scope])))
  else if (filtered.length) rows.push(transfersHead())
  const deals = transferRows(ctx, filtered, shown)
  rows.push(...deals.rows)
  return (
    <ScreenFrame name="transfers" title={t('transfers.title')} onBack={nav.back}>
      {/* data-ready once the deals drawn are the ones read at the career's version, not an earlier day's */}
      <div className="flex flex-col gap-2" data-testid="transfers-deals" data-ready={transfers !== null && aheadVersion === career.version}>
        <div className="chips" role="group" aria-label={t('transfers.title')}>
          {SCOPES.map((s) => (
            <button
              key={s} type="button" className="btn chip" data-testid={`btn-transfers-scope-${s}`} aria-pressed={scope === s}
              onClick={() => { setGrown(false); useKept.setState({ transfersScope: s }) }}
            >{t(`transfers.scope.${s}` as Key)}</button>
          ))}
        </div>
        <Terminal
          page={120} rows={rows} animate={false} fill follow={false} lateReader={grown} className="home-news"
          after={deals.left > 0 && (
            <button type="button" className="btn self-start mt-2" data-testid="btn-transfers-more" onClick={showMore}>
              {t('transfers.more', { count: deals.more, left: deals.left })}
            </button>
          )}
        />
      </div>
    </ScreenFrame>
  )
}
