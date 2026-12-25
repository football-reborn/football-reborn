// Page 141, one archived issue (runtime-design §12.9): the masthead, the lead and every section in the §12.9 order, with the
// headlines it had as the latest issue (the same variant, since pickVariant reads only the season, the tag and the item).
// Read-only: no decisions block, no next-match strip, no action bar. The market section's Transfers key opens Transfers.
import { useEffect, useState } from 'react'

import { request } from '../app/engine.ts'
import { useNav } from '../app/screens.ts'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import { Terminal, type TtKey } from '../components/Terminal.tsx'
import { issueRows } from '../components/news-page.ts'
import { header } from '../components/terminal.ts'
import { formatStamp, summerDayDate, t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { useNames } from '../stores/names.ts'
import { useNews } from '../stores/news.ts'
import type { NewsIssueView, NewspaperIssueView } from '../worker/protocol.ts'
import { leagueName } from '../components/competition-names.ts'
import { phaseDate } from '../app/phase.ts'

export function NewspaperIssue({ season, tag }: { season: number; tag: string }) {
  const nav = useNav()
  const career = useCareer((s) => s.career)
  const clubs = useCareer((s) => s.clubs)
  const mode = useNames((s) => s.mode)
  const held = useNews((s) => s.archive?.issues.find((i) => i.season === season && i.tag === tag) ?? null)
  const [read, setRead] = useState<NewsIssueView | null>(null)
  useEffect(() => {
    if (held) return
    let live = true
    void request<NewspaperIssueView>({ kind: 'query', body: { type: 'newspaper-issue', season, tag } }).then((v) => { if (live) setRead(v.issue) }, () => undefined)
    return () => { live = false }
  }, [held, season, tag])
  const issue = held ?? read
  if (!career) return null
  const ctx = { clubs: clubs?.clubs ?? [], mode, userClubId: career.userClubId }
  const name = issue?.issue === 'review' ? t('issue.title.review') : t('issue.title', { number: issue?.number ?? 0 })
  const rows = [
    header(141, formatStamp(phaseDate(career) ?? summerDayDate(career.season, 1))),
    ...(issue ? issueRows(ctx, leagueName(career.league), issue) : []),
  ]
  const keys: TtKey[] = issue?.sections.some((s) => s.id === 'market') && season === career.season
    ? [{ id: 'open-transfers', label: t('news.key.transfers'), colour: 'cyan', quarter: 3, onPress: () => nav.push({ name: 'transfers' }) }]
    : []
  return (
    <ScreenFrame name="newspaper-issue" title={name} onBack={nav.back}>
      <Terminal page={141} rows={rows} keys={keys} animate={false} fill follow={false} className="home-news" />
    </ScreenFrame>
  )
}
