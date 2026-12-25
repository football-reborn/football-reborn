// runtime-design §12.10: a shirt sponsor as the list in force shows it: its logo, or its name in text when the list gives no logo
// or the logo could not be read. With `link`, a sponsor the list links opens its site in a new tab, rel sponsored, with no word
// beside it (the sponsors do not pay us).
import { sponsorShown, useSponsors } from '../sponsors/store.ts'
import { t } from '../i18n/t.ts'

export function SponsorMark({ brand, testId, link = false }: { brand: number; testId: string; link?: boolean }) {
  useSponsors((s) => s.version)   // drawn again when a list is read
  const s = sponsorShown(brand)
  const body = s.logo
    ? <img data-testid="sponsor-logo" className="sponsor-logo" src={s.logo} alt={s.name} width={400} height={100} decoding="async" />
    : <span data-testid="sponsor-name" className="sponsor-name">{s.name}</span>
  const href = link ? s.link : null
  return (
    <span className="sponsor-mark" data-testid={testId} data-brand={brand} data-name={s.name}>
      {href ? (
        <a data-testid="sponsor-link" href={href} target="_blank" rel="sponsored noopener noreferrer" aria-label={t('sponsor.link', { name: s.name })}>{body}</a>
      ) : body}
    </span>
  )
}
