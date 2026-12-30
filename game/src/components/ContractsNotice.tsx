// WM-98: the renewal notice on the Home, beside page 100's notice rows. While the latest issue carries it (summer day 1's, and the
// issue that opens the winter window), it lists the user's clones whose contracts end, a list per season; each name opens his card,
// where Renew contract opens the talks. It is news, not a decision: nothing waits on it. The cards of the clones it names are read
// while it is on screen, so a name opens his card at once (P6). The only list of them on Home; page 100 leaves the issue's line
// out, and the block names no instruction, since each name is the way to his card. A youth agreement is marked Academy. WM-253:
// under the professional clones whose contracts end with the season a sentence says that from the winter window another club may
// sign them on a pre-contract, with no fee to the user; it is left out when every clone of the list is on a youth agreement. The
// lists come from the newspaper view's `contractsEnding`, computed from the world, so a renewal, release or sale leaves them at
// once.
import { useEffect } from 'react'

import { cloneNameText } from '../i18n/names.ts'
import { contractEnd, t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { useNames } from '../stores/names.ts'
import { useSquad } from '../stores/squad.ts'
import type { NewsItemView } from '../worker/protocol.ts'
import { CardName } from './CardName.tsx'

type Ending = Extract<NewsItemView, { kind: 'contracts-ending' }>

export function ContractsNotice({ lists }: { lists: Ending[] }) {
  const mode = useNames((s) => s.mode)
  const version = useCareer((s) => s.career?.version ?? -1)
  const season = useCareer((s) => s.career?.season ?? null)
  const named = lists.flatMap((l) => l.clones.map((c) => c.cloneId)).join(',')
  useEffect(() => { if (version >= 0 && named) void useSquad.getState().readAhead(named.split(',').map(Number), version) }, [named, version])
  if (!lists.length) return null
  return (
    <section className="panel" data-testid="contracts-notice" aria-labelledby="contracts-notice-title">
      <h2 id="contracts-notice-title" className="t-heading m-0 mb-2">{t('home.contracts.title')}</h2>
      {lists.map((l) => (
        <div key={l.key} className="mb-2" data-testid="contracts-notice-season" data-season={l.untilSeason}>
          <p className="t-label m-0 text-muted">{t('home.contracts.season', { end: contractEnd(l.untilSeason) })}</p>
          <ul className="m-0 flex list-none flex-wrap gap-x-3 p-0">
            {l.clones.map((c) => (
              <li key={c.cloneId} data-clone={c.cloneId}>
                {c.name ? <CardName cloneId={c.cloneId} name={cloneNameText(c.name, mode)} /> : t('news.the-clone')}
                {c.academy && <span className="text-muted" data-testid="contracts-notice-academy"> · {t('home.contracts.academy')}</span>}
              </li>
            ))}
          </ul>
          {l.untilSeason === season && l.clones.some((c) => !c.academy) && <p className="m-0 mt-1 text-muted" data-testid="contracts-notice-pre-contract">{t('home.contracts.pre-contract')}</p>}
        </div>
      ))}
    </section>
  )
}
