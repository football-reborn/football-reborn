// ContractEndText: a contract's last day and season, the date and the season each kept whole and wrapping only at the separator.
// One that ends with the season under way reads "expiring" in the danger colour.
import { contractEnd, loanEnd } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'

/** `loan`: a clone here on loan, whose end with this club is the loan's, the season under way (WM-270), and not his contract's. */
export function ContractEndText({ season, loan = false }: { season: number; loan?: boolean }) {
  const now = useCareer((s) => s.career?.season)
  const text = loan && now !== undefined ? loanEnd(now) : contractEnd(season, now)
  const at = text.lastIndexOf(' · ')
  if (at < 0) return <>{text}</>
  return (
    <>
      <span className="dt-until-part">{text.slice(0, at)}</span>
      {text.slice(at, at + 3)}
      <span className={`dt-until-part${loan ? ' text-accent' : season === now ? ' text-danger' : ''}`}>{text.slice(at + 3)}</span>
    </>
  )
}
