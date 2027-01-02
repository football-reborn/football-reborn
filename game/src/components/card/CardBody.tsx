// The player card's body: who he is, his marks, his value line, the transfer boxes and the tabs.
import type { ReactNode } from 'react'

import { currentScreen, useCard, useNav } from '../../app/screens.ts'
import { CloneName } from '../CloneName.tsx'
import { ConditionBar } from '../ConditionBar.tsx'
import { InjuryTag } from '../InjuryTag.tsx'
import { Money } from '../Money.tsx'
import { PositionCode, ReadAs } from '../PositionCode.tsx'
import { Radar } from '../Radar.tsx'
import { Silhouette } from '../Silhouette.tsx'
import { useStaged } from '../staged.ts'
import { buyerTalks, waitsParams } from '../../app/offer.ts'
import type { Key } from '../../i18n/en.ts'
import { countryName } from '../../i18n/countries.ts'
import { useClubName } from '../club-name.ts'
import { CATEGORY_ORDER } from '../../i18n/profile.ts'
import { formatDecimal, formatFixed, positionCode, positionName, t } from '../../i18n/t.ts'
import { useAlmanac } from '../../stores/almanac.ts'
import { useCareer } from '../../stores/career.ts'
import { useMarket } from '../../stores/market.ts'
import { useNews } from '../../stores/news.ts'
import type { CloneCardView } from '../../worker/protocol.ts'
import { MARK, withNode } from '../DealFacts.tsx'
import { Section, Details, Positions } from './CardTabs.tsx'
import { TransferBoxes, LoanStatus, type CardLists } from './TransferBoxes.tsx'

/** WM-245: a pending transfer under the name: the window the clone joins the user's club in, or leaves his own in, and the other
 *  club; a free agent's pending signing has no other club. */
function PendingMark({ pending }: { pending: NonNullable<CloneCardView['pending']> }) {
  const club = useClubName()(pending.clubId)
  // WM-245: a free agent's pending signing has no other club, so its line names him a free agent and no club
  const text = pending.clubId === null
    ? t(`card.pending.in-free.${pending.window}` as Key)
    : t(`card.pending.${pending.direction}.${pending.nextSeason ? 'next' : pending.window}` as Key, { club })
  return (
    <p className="m-0 mt-1">
      <span className="tag t-label" data-testid="card-pending" data-direction={pending.direction} data-window={pending.window} data-club={pending.clubId ?? undefined} data-next={pending.nextSeason ? 'true' : undefined}>
        {text}
      </span>
    </p>
  )
}

/** a deal waiting for the money or a free place (either side) or for the user's replacement: the buyer, the role and the end that closes it. */
function WaitsMark({ cloneId }: { cloneId: number }) {
  const clubName = useClubName()
  const n = useNews((s) => s.view?.negotiations.find((x) => x.cloneId === cloneId && x.waits && (x.waits.money || x.waits.place || x.side === 'seller')) ?? null)
  if (!n?.waits) return null
  const club = clubName(n.buyerId)
  const until = waitsParams(n.waits).until
  const text = n.waits.money
    ? n.side === 'seller' ? t('market.status.waits-money-theirs', { club }) : t('market.status.waits-money')
    : n.waits.place
    ? n.side === 'seller'
      ? t('card.waits-place-theirs', { club, until })
      : t('card.waits-place', { until })
    : t('card.waits', { club, ...waitsParams(n.waits) })
  return (
    <p className="m-0 mt-1" data-testid="card-waits" data-negotiation={n.negotiationId} data-role={n.waits.role} data-place={n.waits.place ? 'true' : undefined}>
      {text}
    </p>
  )
}

export function Card({ card, lists, talks = null }: { card: CloneCardView; lists: CardLists | null; talks?: ReactNode }) {
  const clubs = useCareer((s) => s.clubs)
  const clubNameOf = useClubName()
  const season = useCareer((s) => s.career?.season ?? 1)
  // in the draft no clone has a market value yet, so the card shows none
  const drafting = useCareer((s) => s.career?.phase.name === 'draft')
  const row = card.row
  const negotiations = useMarket((s) => s.negotiations)
  const mine = buyerTalks(negotiations?.items)
  const talkMark = card.talks
  const inTalks = talkMark !== null && talkMark.others > 0 && (mine.has(row.cloneId) || talkMark.bar === null)
  const keeper = row.role === 'P'
  const club = row.clubId === null ? null : clubs?.clubs.find((c) => c.clubId === row.clubId) ?? null
  // WM-237: the DNA's nation by its name beside position and age; none for a DNA the pack lacks (DEC-12)
  const nation = card.nationality === null ? null : countryName(card.nationality)
  const at = { age: row.age, ...(nation === null ? {} : { nation }) }
  const sub = club
    ? withNode(t(nation === null ? 'card.sub-no-nation' : 'card.sub', { ...at, position: MARK, club: MARK }), <PositionCode id={row.mainPosition} />, <ClubLink cloneId={row.cloneId} clubId={club.clubId} name={clubNameOf(club.clubId)} />)
    : <ReadAs
        shown={t(nation === null ? 'card.sub-free-no-nation' : 'card.sub-free', { ...at, position: positionCode(row.mainPosition) })}
        said={t(nation === null ? 'card.sub-free-no-nation' : 'card.sub-free', { ...at, position: positionName(row.mainPosition) })}
      />
  // the figure, the name and the radar fill the first view; the second column follows a task later (P6)
  const full = useStaged(card)
  return (
    <div className="card-cols">
      <div className="card-col">
        <div className="card-head">
          <div className="card-art">
            <Silhouette look={card.look} role={row.role} shirt={club?.primaryColour ?? null} shorts={club?.secondaryColour ?? null} />
            <span className="card-code t-heading" data-testid="card-code">{`${row.name.dnaCode}-${row.name.generation}`}</span>
            <span className="card-role tag t-label"><ReadAs shown={t(`squad.role.${row.role}` as Key)} said={t(`role-name.${row.role}` as Key)} /></span>
            <span className="card-number">
              {row.shirt !== null && <span className="card-shirt-no" data-testid="card-shirt-no" aria-hidden="true">{t('card.shirt-no')}</span>}
              <span className="card-shirt" data-testid="card-shirt" aria-label={row.shirt === null ? undefined : t('card.shirt', { shirt: row.shirt })}>
                {row.shirt === null ? t('card.no-rating') : t('card.number', { value: row.shirt })}
              </span>
            </span>
          </div>
          <div>
            <p className="m-0 text-[22px] font-bold" data-testid="card-name"><CloneName name={row.name} /></p>
            <p className="t-label m-0 text-muted" data-testid="card-sub" data-nation={card.nationality ?? undefined}>{sub}</p>
            {/* the market value under the name, in view on opening; none for an academy clone, who cannot be sold (WM-40). The
                user's clone's For sale and For loan boxes stand under it, another club's For sale and For loan marks as lines.
                Transfer status labels the boxes or the words, and the Asking price line stands under it. */}
            <div className="card-facts" data-testid="card-facts">
              {!row.academy && !drafting && (
                <div className="card-fact" data-testid="card-value-line">
                  <span className="t-label text-muted">{t('card.value')}</span>
                  <span><Money k={row.marketValueK} testId="card-value" /></span>
                </div>
              )}
              {card.loan ? <LoanStatus loan={card.loan} lists={lists} clubNameOf={clubNameOf} /> : lists ? <TransferBoxes row={row} lists={lists} /> : <>
                {!drafting && !row.academy && row.clubId !== null && (
                  <div className="card-fact" data-testid="card-transfer-line">
                    <span className="t-label text-muted">{t('card.transfer-status')}</span>
                    <span>
                      {row.listed && <span className="text-accent" data-testid="card-listed">{t('squad.listed')}</span>}
                      {row.listed && row.loanListed && ' · '}
                      {row.loanListed && <span className="text-accent" data-testid="card-loan-listed">{t('squad.loan-listed')}</span>}
                      {row.notForSale && <span className="text-accent" data-testid="card-not-for-sale">{t('squad.not-for-sale')}</span>}
                      {!row.listed && !row.loanListed && !row.notForSale && <span className="text-muted" data-testid="card-not-listed">{t('card.not-listed')}</span>}
                      {inTalks && <> <span className="tag tag-quiet" data-testid="card-in-talks">{t('market.in-talks')}</span></>}
                    </span>
                  </div>
                )}
                {row.listed && row.askingK !== null && (
                  <div className="card-fact card-asking-line" data-testid="card-asking-line">
                    <span className="t-label text-muted">{t('card.asking')}</span>
                    <span><Money k={row.askingK} testId="card-asking" /></span>
                  </div>
                )}
              </>}
            </div>
            {card.pending && <PendingMark pending={card.pending} />}
            <WaitsMark cloneId={row.cloneId} />
            {talks}
            {row.name.dnaName !== null && <LegendLink cloneId={row.cloneId} dnaId={card.dnaId} />}
            <div className="card-facts mt-2">
              <div className="card-fact" data-testid="card-condition">
                <span className="t-label text-muted">{t('card.condition')}</span>
                <span className="flex flex-wrap items-center gap-3">{row.injuredFor > 0 ? <InjuryTag matchdays={row.injuredFor} /> : <ConditionBar value={row.condition} />}</span>
              </div>
              <div className="card-fact">
                <span className="t-label text-muted">{t('card.popularity')}</span>
                <span className="t-data" data-testid="card-popularity" data-stars={card.popularity}
                  aria-label={t('stars.label', { stars: formatDecimal(card.popularity) })}>{t('card.popularity-value', { stars: formatFixed(card.popularity, 1) })}</span>
              </div>
            </div>
          </div>
        </div>
        <Section title={t('card.categories')} id="categories">
          {/* the radar alone */}
          <Radar categories={CATEGORY_ORDER.map((c) => row.categories.find((x) => x.category === c)!)} keeper={keeper} />
        </Section>
      </div>
      {full && (
        <div className="card-col">
          <Details card={card} keeper={keeper} season={season} />
          <Positions card={card} />
        </div>
      )}
    </div>
  )
}

/** the clone's club in the card's line, a link to its squad; the card closes, and the squad's Back opens it again. Plain text over
 *  that very squad, and, as the legend's link, while a followed match is open. */
function ClubLink({ cloneId, clubId, name }: { cloneId: number; clubId: number; name: string }) {
  const push = useNav((n) => n.push)
  const close = useCard((s) => s.close)
  const user = useCareer((s) => s.career?.userClubId ?? null)
  const followed = useCareer((s) => s.career?.followed ?? false)
  const here = useNav((n) => { const at = currentScreen(n); return at.name === 'squad' && (at.clubId ?? user) === clubId })
  if (followed || here) return name
  return (
    <button
      type="button" className="btn-text name-link card-club-link" data-testid="btn-card-club" data-club={clubId}
      aria-label={t('league.open-squad', { club: name })} onClick={() => { close(); push({ name: 'squad', clubId, fromCard: cloneId }) }}
    >{name}</button>
  )
}

/** the card's link to its legend's page in the Almanac, on the Player part; the card closes, and the page's Back opens it again.
 *  None for a DNA the pack lacks. None while a followed match is open, whose stop sheet the card was opened over and the Almanac
 *  would leave. */
function LegendLink({ cloneId, dnaId }: { cloneId: number; dnaId: number }) {
  const push = useNav((n) => n.push)
  const close = useCard((s) => s.close)
  const followed = useCareer((s) => s.career?.followed ?? false)
  if (followed) return null
  return (
    <button
      type="button" className="btn btn-back mt-2" data-testid="btn-card-legend"
      onClick={() => { useAlmanac.getState().setLegendPart(dnaId, 'player'); close(); push({ name: 'almanac-legend', dnaId, fromCard: cloneId }) }}
    >{t('card.legend')}</button>
  )
}
