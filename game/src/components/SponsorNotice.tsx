// runtime-design §12.10: the sponsor news on the Home, beside page 100's notice rows, as the renewal notice (ContractsNotice):
// while the latest issue carries the user's club's sponsor signing (WM-239), its logo or name with its link, and the deal. Page 100
// keeps the news line.
import { formatCredits, t } from '../i18n/t.ts'
import { sponsorName, useSponsors } from '../sponsors/store.ts'
import type { NewsIssueView, NewsItemView } from '../worker/protocol.ts'
import { SponsorMark } from './SponsorMark.tsx'

type Signed = Extract<NewsItemView, { kind: 'sponsor' }>

export function SponsorNotice({ issue }: { issue: NewsIssueView | null }) {
  useSponsors((s) => s.version)
  const item = (issue?.sections ?? []).flatMap((s) => s.items).find((i): i is Signed => i.kind === 'sponsor')
  if (!item) return null
  return (
    <section className="panel" data-testid="sponsor-notice" data-brand={item.brand} data-name={sponsorName(item.brand)} aria-labelledby="sponsor-notice-title">
      <h2 id="sponsor-notice-title" className="t-heading m-0 mb-2">{t('home.sponsor.title')}</h2>
      <SponsorMark brand={item.brand} testId="sponsor-notice-mark" link />
      <p className="m-0 mt-2 text-muted" data-testid="sponsor-notice-deal">{t('home.sponsor.deal', { fee: formatCredits(item.feeK), season: item.until })}</p>
    </section>
  )
}
