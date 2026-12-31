// Page 300, New career (§12.1, §19.6; the start mockup): the drawn world's leagues as tabs (four, or the 2–4 of a smaller world),
// each with its Liga Prima and, when the world keeps it, its Liga Secunda of 20 clubs by heritage; a club of any league or division
// can be chosen, the Mare Nostrum club with the most heritage held selected until then (WM-114). Each club shows its heritage, its
// popularity as a number on the stars' scale (P7; no star symbols in a list) and its seats. Start career creates the career on the
// seed and the Redraws of the draw (Loading, then the draft). Back reads "To the draw" and returns to that draw whole; New draw,
// left of Start career, asks "Draw again?" first, then takes a new seed and plays the blocs again from page 200.
import { useEffect, useRef, useState } from 'react'

import { useNav } from '../app/screens.ts'
import { ConfirmDialog } from '../components/ConfirmDialog.tsx'
import { Crest } from '../components/Crest.tsx'
import { ErrorPanel } from '../components/ErrorPanel.tsx'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import { Terminal } from '../components/Terminal.tsx'
import { useWholeNames } from '../components/useWholeNames.ts'
import { facts, header } from '../components/terminal.ts'
import { clubNameText } from '../i18n/names.ts'
import { formatCount, formatDecimal, formatFixed, formatStamp, formatStars, summerDayDate, t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { useNames } from '../stores/names.ts'
import { useSession } from '../stores/session.ts'
import { divisionName, leagueName } from '../components/competition-names.ts'
import { divisionTier } from '../app/world-shape.ts'

/**
 * A club's name wraps only between words and is never cut: a row whose name holds a word wider than the cell gives the name the
 * row's width (`useWholeNames`). The whole name is also the title.
 */
function ClubName({ name, mine }: { name: string; mine: boolean }) {
  const words = name.split(' ')
  return (
    <span className={`club-name ${mine ? 'font-bold text-own' : ''}`} title={name} data-testid="club-name" data-name="">
      {words.map((w, i) => <span key={i}>{i > 0 && ' '}<span className="club-word">{w}</span></span>)}
    </span>
  )
}

/** WM-248: one tab a league, for the 2, 3 or 4 leagues of the world; four take two rows on a phone, where one cuts SEPTENTRIO. */
const TAB_COLS: Record<number, string> = { 2: 'grid-cols-2', 3: 'grid-cols-3', 4: 'grid-cols-2' }

export function NewCareer({ onStart }: { onStart(): void }) {
  const s = useSession()
  const mode = useNames((m) => m.mode)
  const nav = useNav()
  const error = useCareer((c) => c.error)
  // the Liga Prima draws first and the Liga Secunda a frame later, so the page is on display within P6's 200 ms
  const [both, setBoth] = useState(false)
  // New draw asks before it drops the draw
  const [asking, setAsking] = useState(false)
  useEffect(() => { const f = requestAnimationFrame(() => setBoth(true)); return () => cancelAnimationFrame(f) }, [])
  const lists = useRef<HTMLDivElement>(null)
  useWholeNames(lists, `${s.draw ? s.league : -1}-${mode}-${both}-${s.clubId}`)
  const coach = s.coaches?.coaches.find((c) => c.coachId === s.coachId)
  if (!s.draw || !coach || !s.nameDraw) return null
  const page = [header(300, formatStamp(summerDayDate(1, 1))),
    ...facts(t('club.fact.heritage'), t('club.fact.heritage-text'), 12), ...facts(t('club.fact.popularity'), t('club.fact.popularity-text'), 12),
    ...facts(t('club.fact.seats'), t('club.fact.seats-text'), 12), ...facts(t('club.fact.budget'), t('club.fact.budget-text'), 12)]
  const league = s.draw.leagues[s.league]
  const chosen = s.draw.leagues.flatMap((l) => l.divisions.flatMap((d) => d.clubs.map((c) => ({ c, l: l.league, tier: divisionTier(d.division) })))).find((x) => x.c.clubId === s.clubId)
  // on a phone the club and its league take a row of their own over the two keys
  const foot = (
    <>
      <p className="m-0 basis-full sm:flex-1 wrap-anywhere" data-testid="club-foot">{chosen ? t('club.foot', { club: clubNameText(chosen.c, mode), division: divisionName(chosen.l, chosen.tier) }) : ''}</p>
      <button type="button" className="btn flex-1 sm:flex-none" data-testid="btn-new-draw" onClick={() => setAsking(true)}>{t('club.new-draw')}</button>
      <button type="button" className="btn btn-primary flex-1 sm:flex-none" data-testid="btn-start-career" disabled={!chosen} onClick={onStart}>{t('club.start')}</button>
    </>
  )
  return (
    <ScreenFrame name="new-career" title={t('club.title')} onBack={nav.back} backLabel={t('club.back')} foot={foot}>
      <Terminal page={300} rows={page} />
      <ErrorPanel error={error} />
      {asking && (
        <ConfirmDialog
          id="new-draw" title={t('club.new-draw-title')} text={t('club.new-draw-text')} confirm={t('club.new-draw-confirm')} busy={false} error={null}
          onConfirm={() => { setAsking(false); nav.back(); void s.newDraw() }} onCancel={() => setAsking(false)}
        />
      )}
      <div role="tablist" className={`mt-4 grid ${TAB_COLS[s.draw.leagues.length] ?? TAB_COLS[4]} gap-1`} aria-label={t('club.title')}>
        {s.draw.leagues.map((l) => (
          <button
            key={l.league} type="button" role="tab" aria-selected={l.league === s.league} data-testid={`tab-league-${l.league}`}
            className={`btn btn-back px-1 wrap-anywhere ${l.league === s.league ? 'btn-primary' : ''}`} onClick={() => s.chooseLeague(l.league)}
          >
            {leagueName(l.league)}
          </button>
        ))}
      </div>
      <div ref={lists}>
        {league.divisions.slice(0, both ? 2 : 1).map((d, tier) => (
          <section key={d.division} className="mt-4" data-testid={`division-${d.division}`}>
            <h2 className="t-label m-0 mb-1 text-muted wrap-anywhere">{divisionName(league.league, tier)}</h2>
            <ul className="rows m-0 list-none p-0">
              <li className="club-cols club-head t-label text-muted" aria-hidden="true">
                <span /><span>{t('club.club')}</span><span>{t('club.heritage')}</span><span>{t('club.popularity')}</span><span>{t('club.seats')}</span><span>{t('club.budget')}</span>
              </li>
              {d.clubs.map((c) => {
                const stars = formatStars(c.popularity)
                const mine = c.clubId === s.clubId
                const budget = `₵${t('money.millions', { value: formatDecimal(c.budgetK / 1000) })}`
                return (
                  <li key={c.clubId}>
                    <button type="button" className="row-btn club-cols" data-testid={`row-club-${c.clubId}`} data-fit="" aria-pressed={mine} onClick={() => s.chooseClub(c.clubId)}>
                      <Crest club={c} />
                      <ClubName name={clubNameText(c, mode)} mine={mine} />
                      <span className="t-data" data-testid="club-heritage" aria-label={`${t('club.heritage')} ${formatDecimal(c.heritage)}`}>{formatDecimal(c.heritage)}</span>
                      <span className="t-data" data-testid="club-popularity" aria-label={`${t('club.popularity')} ${stars.label}`}>{formatFixed(c.popularity, 1)}</span>
                      <span className="t-data" data-testid="club-seats" aria-label={`${t('club.seats')} ${formatCount(c.seats)}`}>{formatCount(c.seats)}</span>
                      <span className="t-data" data-testid="club-budget" aria-label={`${t('club.budget')} ${budget}`}>{budget}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
    </ScreenFrame>
  )
}
