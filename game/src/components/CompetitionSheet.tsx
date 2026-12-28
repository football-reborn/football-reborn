// the sheet the competition selector in Tables' heading opens at the phone. It lists every league's divisions and every cup in
// three groups; a pick switches section and competition and closes the sheet. Cancel, a tap outside it, Escape and the system Back
// close it with nothing changed (the Back through the history entry League adds on opening it).
import { useEffect, useRef } from 'react'

import type { Key } from '../i18n/en.ts'
import { t } from '../i18n/t.ts'
import type { CupId } from '../worker/protocol.ts'
import { cupName, divisionName, leagueName } from './competition-names.ts'
import { cupKey, sameCup } from './cup-steps.ts'
import type { LeagueDivisions, Section } from '../app/competitions.ts'

export interface CompetitionChoice { section: Section; division?: number; cup?: CupId }

export function CompetitionSheet({ world, national, international, own, ownCup, shown, kept, onPick, onClose }: {
  world: readonly LeagueDivisions[]
  national: readonly CupId[]
  international: readonly CupId[]
  own: number
  ownCup: (c: CupId) => boolean
  shown: CompetitionChoice
  kept: { leagues: number; national: CupId | null; international: CupId | null }
  onPick: (c: CompetitionChoice) => void
  onClose: () => void
}) {
  const cancel = useRef<HTMLButtonElement>(null)
  useEffect(() => { cancel.current?.focus() }, [])

  // one group of cup keys; `kept` is the cup the section would open on, `shown` the cup Tables shows now.
  const cupGroup = (section: 'national' | 'international', list: readonly CupId[]) => {
    if (list.length === 0) return null
    const keptHere = kept[section]
    return (
      <section data-testid={`comp-group-${section}`}>
        <h3 className="t-label m-0 mb-2 text-muted">{t(`comp.section.${section}` as Key)}</h3>
        <div className="comp-cups">
          {list.map((c) => {
            const pressed = shown.section === section && shown.cup !== undefined && sameCup(c, shown.cup)
            const isOwn = ownCup(c)
            return (
              <button
                key={cupKey(c)} type="button"
                className={`btn btn-back btn-pick comp-key ${pressed ? 'btn-primary' : ''}`}
                data-testid={`pick-cup-${cupKey(c)}`} data-section={section} data-own={isOwn}
                data-kept={keptHere !== null && sameCup(c, keptHere)} aria-pressed={pressed}
                onClick={() => onPick({ section, cup: c })}
              >
                <span className="min-w-0 wrap-anywhere">{cupName(c)}</span>
                {isOwn && <span className="tag tag-own">{t('league.you')}</span>}
              </button>
            )
          })}
        </div>
      </section>
    )
  }

  return (
    <div className="sheet-backdrop" data-testid="comp-backdrop" onClick={onClose} onKeyDown={(e) => { if (e.key === 'Escape') onClose() }}>
      <div
        role="dialog" aria-modal="true" aria-labelledby="comp-title" className="sheet" data-testid="comp-sheet"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-2 flex items-center gap-3">
          <h2 id="comp-title" data-testid="comp-sheet-title" className="t-heading m-0 flex-1">{t('comp.choose')}</h2>
          <button ref={cancel} type="button" className="btn-text" data-testid="btn-comp-cancel" onClick={onClose}>{t('app.cancel')}</button>
        </div>
        <div className="comp-sheet-body">
          <section data-testid="comp-group-leagues">
            <h3 className="t-label m-0 mb-2 text-muted">{t('comp.section.leagues')}</h3>
            {world.map((l) => (
              <div key={l.league} className="comp-sheet-league" data-testid={`comp-league-${l.league}`} data-own={l.divisions.includes(own)}>
                <span className="comp-sheet-league-name wrap-anywhere" data-testid="comp-sheet-league-name">{leagueName(l.league)}</span>
                {l.divisions.map((d) => {
                  const tier = l.divisions.indexOf(d)
                  const pressed = shown.section === 'leagues' && shown.division === d
                  return (
                    <button
                      key={d} type="button"
                      className={`btn btn-back btn-pick comp-key ${pressed ? 'btn-primary' : ''}`}
                      data-testid={`pick-division-${d}`} data-section="leagues" data-own={d === own}
                      data-kept={d === kept.leagues} aria-pressed={pressed} aria-label={d === own ? `${divisionName(l.league, tier)}, ${t('league.you')}` : divisionName(l.league, tier)}
                      onClick={() => onPick({ section: 'leagues', division: d })}
                    >
                      {t(`tables.tier.${tier}` as Key)}
                      {d === own && <span className="tag tag-own">{t('league.you')}</span>}
                    </button>
                  )
                })}
              </div>
            ))}
          </section>
          {cupGroup('national', national)}
          {cupGroup('international', international)}
        </div>
      </div>
    </div>
  )
}
