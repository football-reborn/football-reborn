// Page 140, the newspaper's archive (runtime-design §12.9): this season's issues newest first, then the review issue of each
// earlier season, each row with its number, its date line and its lead's headline. A tap opens the issue, read-only. The archive
// was read ahead with the Home's news (P6); Back returns where it came from.
import { useEffect } from 'react'

import { useNav } from '../app/screens.ts'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import { Terminal } from '../components/Terminal.tsx'
import { datelineText } from '../components/news-page.ts'
import { header, story } from '../components/terminal.ts'
import { formatStamp, summerDayDate, t } from '../i18n/t.ts'
import { itemText } from '../news/templates.ts'
import { useCareer } from '../stores/career.ts'
import { useNames } from '../stores/names.ts'
import { useNews } from '../stores/news.ts'
import { phaseDate } from '../app/phase.ts'

export function NewspaperArchive() {
  const nav = useNav()
  const career = useCareer((s) => s.career)
  const clubs = useCareer((s) => s.clubs)
  const mode = useNames((s) => s.mode)
  const archive = useNews((s) => s.archive)
  useEffect(() => { if (career) void useNews.getState().loadAhead(career.version) }, [career])
  if (!career) return null
  const ctx = { clubs: clubs?.clubs ?? [], mode, userClubId: career.userClubId }
  const issues = archive?.issues ?? []
  const page = [header(140, formatStamp(phaseDate(career) ?? summerDayDate(career.season, 1))), ...story(t('archive.story'))]
  return (
    <ScreenFrame name="newspaper-archive" title={t('archive.title')} onBack={nav.back}>
      <Terminal page={140} rows={page} animate={false} />
      <ul className="rows m-0 mt-2 list-none p-0" data-testid="archive-list" data-count={issues.length}>
        {issues.map((issue) => {
          const dateline = datelineText(issue)
          const headline = issue.lead ? itemText(ctx, issue, issue.lead) : null
          const no = issue.issue === 'review' ? t('issue.title.review') : t('issue.title', { number: issue.number })
          return (
            <li key={`${issue.season}-${issue.tag}`}>
              <button
                type="button" className="row-btn flex-col items-start text-left" data-testid={`archive-issue-${issue.season}-${issue.tag}`}
                aria-label={`${t('archive.row.label', { number: no, dateline })}${headline ? `, ${headline}` : ''}`} onClick={() => nav.push({ name: 'newspaper-issue', season: issue.season, tag: issue.tag })}
              >
                <span className="t-label text-own">{no}</span>
                <span className="t-label text-muted">{dateline}</span>
                {headline && <span data-testid="archive-headline">{headline}</span>}
              </button>
            </li>
          )
        })}
      </ul>
      {archive && issues.length === 0 && <p className="text-muted">{t('archive.none')}</p>}
    </ScreenFrame>
  )
}
