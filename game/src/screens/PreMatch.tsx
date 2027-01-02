// The pre-match: the user's next match before it is played. The competition, the matchday and the venue; the two sides face to
// face, each with its table place, its last five results, its formation and eleven by position (the bench too, the opponent's as
// the user's) and the players out, as the kick-off news names them; the opponent's eleven is its auto-pick now (`probable-lineup`).
// Tactics and Squad open over it, so Back returns here with the change shown. Watch, in the foot on the right of Result only, opens
// the chronicle; Result only, over it, plays the matchday on Home. The pre-match draws no tab bar at every size; Back, in the head,
// returns where the user came from. The lineup or the short squad that holds the match disables both, with the reason and the key
// that fixes it (Home's guards). A side's table place shows once it has played; the subtitle leaves the matchday to the title. On a
// friendly day it is the friendly's: the title and the line under it name the friendly and its window day, and a side shows no
// table place, last five or Out, which are the league's. A player out shows the injury's mark and the suspension's red card with
// the matches he owes, as the lineup's rows show them. runtime-design §12.10: each club's shirt under its name, in the kit it wears
// on the match page, with its sponsor's name printed across the chest. On the cup day the pre-match is the cup match of the day,
// with its cup label, date, ground and the two clubs' own divisions.
import { useEffect, useRef } from 'react'

import { matchKit, type Kit } from '../../pages/match/kits.mjs'
import { heldFocus, resultOnly, watchMatch } from '../app/advance.ts'
import { cupToday, pacingOf, todaysFriendly } from '../app/pacing.ts'
import { useNav } from '../app/screens.ts'
import { ClubShirt } from '../components/ClubShirt.tsx'
import { CompetitionLabel, cupTag, friendlyTag, leagueTag } from '../components/CompetitionLabel.tsx'
import { cupName, divisionName, leagueDivision } from '../components/competition-names.ts'
import { ManagerKey, RefereeKey } from '../components/PersonCard.tsx'
import { ErrorPanel } from '../components/ErrorPanel.tsx'
import { InjuryTag } from '../components/InjuryTag.tsx'
import { ProblemLine } from '../components/ProblemLine.tsx'
import { NameKey } from '../components/NameKey.tsx'
import { PositionCode } from '../components/PositionCode.tsx'
import { stageMatchPage } from '../components/match/pageFrame.ts'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import { Spinner } from '../components/Spinner.tsx'
import { SuspendedTag } from '../components/SuspendedTag.tsx'
import { useWholeNames } from '../components/useWholeNames.ts'
import { clubNameText } from '../i18n/names.ts'
import { cupDate, formatDate, t } from '../i18n/t.ts'
import { useBrand } from '../stores/brands.ts'
import { useCareer } from '../stores/career.ts'
import { useClubKits } from '../stores/kits.ts'
import { useNames } from '../stores/names.ts'
import { useNews } from '../stores/news.ts'
import { usePreMatch } from '../stores/prematch.ts'
import { useTactics } from '../stores/tactics.ts'
import type { CloneNameView, ClubRowView, NewsClubView, NewsMissingView } from '../worker/protocol.ts'
import { divisionTier } from '../app/world-shape.ts'

interface Player { cloneId: number; pos: string; name: CloneNameView | null }

/** a club's last result letter, through the catalogue: W, D or L in English, V, N or P in Italian. */
const resultWord = (r: string): string => t(r === 'W' ? 'prematch.result-word.won' : r === 'D' ? 'prematch.result-word.drawn' : 'prematch.result-word.lost')

/** A list of players under one head: the position, then the name, never cut. */
function Players({ id, players }: { id: string; players: Player[] }) {
  return (
    <ul className="rows m-0 list-none p-0" data-testid={id}>
      <li className="pm-cols table-head t-label text-muted" aria-hidden="true"><span>{t('prematch.col.pos')}</span><span>{t('prematch.col.player')}</span></li>
      {players.map((p) => (
        <li key={p.cloneId} className="pm-cols" data-fit="" data-testid="prematch-player" data-clone={p.cloneId} data-pos={p.pos}>
          <span className="t-label text-muted"><PositionCode id={p.pos} /></span><span className="pm-name" data-name="">{p.name ? <NameKey cloneId={p.cloneId} name={p.name} /> : ''}</span>
        </li>
      ))}
    </ul>
  )
}

function Side({ side, club, kit, home, line, formation, eleven, bench, out, probable, cup }: {
  side: 'own' | 'opponent'; club: ClubRowView | null; kit: Kit | null; home: boolean; line: NewsClubView | null; formation: string | null; eleven: Player[] | null
  bench: Player[] | null; out: NewsMissingView[] | null; probable: boolean; cup: boolean
}) {
  const mode = useNames((s) => s.mode)
  return (
    <section className="flex min-w-0 flex-col gap-2" data-testid={`prematch-${side}`} data-club={club?.clubId ?? ''}>
      {/* the name on its own line, the shirt under it */}
      <h2 className="t-heading m-0 pm-name" data-fit=""><span className="block" data-name="">{club ? clubNameText(club, mode) : ''}</span></h2>
      {/* the club's shirt under its name, in the kit it wears on the match page; its place held until the kit is read */}
      {club && (kit ? <ClubShirt club={club} kit={kit} home={home} /> : <div className="pm-shirt pm-shirt-wait" aria-hidden="true" />)}
      {/* on both sides "Manager:" stands on its line and the name's key under it, as close as a second line of text (.pm-manager) */}
      {club && <p className="pm-manager m-0 text-muted" data-testid="prematch-manager"><ManagerKey clubId={club.clubId} line /></p>}
      {line && line.played > 0 && (
        <p className="m-0 t-data wrap-anywhere" data-testid="prematch-place" data-position={line.position}>
          {t(cup ? 'prematch.place-in' : 'prematch.place', {
            position: line.position, points: line.points,
            division: club ? divisionName(club.league, divisionTier(club.division)) : '',
          })}
        </p>
      )}
      {line && line.last.length > 0 && <p className="m-0 t-data" data-testid="prematch-last" data-last={line.last.join('')}>{line.last.map(resultWord).join(' ')}</p>}
      <h3 className="t-label m-0 text-muted pm-lineup-head" data-testid="prematch-lineup-head">
        {t(probable ? 'prematch.probable' : 'prematch.lineup')}{formation ? ' ' : ''}
        {/* the dot and the formation on one line, never split at a hyphen ("3-" over "4-3") */}
        <span className="whitespace-nowrap">{formation ? '· ' : ''}<span data-testid="prematch-formation">{formation ?? ''}</span></span>
      </h3>
      {eleven && eleven.length > 0 ? <Players id="prematch-eleven" players={eleven} /> : <p className="m-0 text-muted">{t('prematch.unknown')}</p>}
      {bench && bench.length > 0 && (
        <>
          <h3 className="t-label m-0 text-muted">{t('prematch.bench')}</h3>
          <Players id="prematch-bench" players={bench} />
        </>
      )}
      {out && <h3 className="t-label m-0 text-muted" data-testid="prematch-out-head">{t('prematch.out')}</h3>}
      {!out ? null : out.length === 0 ? <p className="m-0 text-muted" data-testid="prematch-out-none">{t('prematch.out-none')}</p> : (
        <ul className="rows m-0 list-none p-0" data-testid="prematch-out">
          {out.map((m) => (
            <li key={m.cloneId} className="py-1" data-fit="" data-testid="prematch-missing" data-clone={m.cloneId}>
              <span className="pm-name block" data-name="">{m.name ? <NameKey cloneId={m.cloneId} name={m.name} /> : ''}</span>
              {/* the injury and the suspension marked as the lineup's rows mark them, a suspension with the matches he owes */}
              <span className="flex flex-wrap gap-x-3"><InjuryTag matchdays={m.injuredFor} /><SuspendedTag matches={m.suspended ? m.suspendedFor : 0} /></span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export function PreMatch() {
  const { career, clubs, busy, error } = useCareer()
  const mode = useNames((s) => s.mode)
  const nav = useNav()
  const version = career?.version ?? 0
  // on a friendly day the pre-match is the friendly's; on the cup day it is the cup match of the day
  const friendly = career ? todaysFriendly(career) : null
  const cup = career ? cupToday(career) : null
  const news = useNews((s) => s.view)
  const cupKickoff = cup && news?.kickoff?.cup?.date === cup.date ? news.kickoff : null
  const fixture = friendly
    ? { matchday: 0, opponentId: friendly.opponentId, home: friendly.home }
    : cup
      ? (cup.opponentId === null ? null : { matchday: career?.phase.matchday ?? 0, opponentId: cup.opponentId, home: cup.home ?? cupKickoff?.home ?? true })
      : career?.nextFixture ?? null
  const lineup = useTactics((s) => s.view)
  const probable = usePreMatch((s) => s.view)
  // both clubs' kits and brands, read for the shirts under their names
  const ownId = career?.userClubId ?? null
  const opponentId = fixture?.opponentId ?? null
  const ownKits = useClubKits(ownId)
  const opponentKits = useClubKits(opponentId)
  const ownBrand = useBrand(ownId)
  const opponentBrand = useBrand(opponentId)
  useEffect(() => stageMatchPage(), [])
  useEffect(() => { void useNews.getState().load(version) }, [version])
  useEffect(() => { void useTactics.getState().open(version, true) }, [version])
  useEffect(() => { if (opponentId !== null) void usePreMatch.getState().load(version, opponentId) }, [version, opponentId])
  // when a name of either side holds a word wider than its column, the two sides stand one under the other
  const sides = useRef<HTMLDivElement>(null)
  useWholeNames(sides, `${mode}-${version}-${fixture?.opponentId}-${lineup ? 1 : 0}-${probable ? 1 : 0}-${news ? 1 : 0}`)
  if (!career || !fixture) return null
  const clubOf = (id: number | null) => clubs?.clubs.find((c) => c.clubId === id) ?? null
  const own = clubOf(career.userClubId), opponent = clubOf(fixture.opponentId)
  const host = fixture.home ? own : opponent
  // a cup day's kick-off is the cup match's; a league match's is the league kick-off of the same matchday
  const kickoff = !friendly && news?.kickoff && (cup
    ? news.kickoff.cup?.date === cup.date
    : news.kickoff.cup === null && news.kickoff.matchday === fixture.matchday) ? news.kickoff : null
  const referee = friendly ? friendly.referee : cup ? kickoff?.cup?.referee ?? null : career.nextFixture?.referee ?? null
  const opp = probable && probable.clubId === fixture.opponentId ? probable : null
  const ownEleven: Player[] | null = lineup ? lineup.starters.map((s) => ({ cloneId: s.cloneId, pos: s.slot, name: s.name })) : null
  const ownBench: Player[] | null = lineup ? lineup.bench.map((b) => ({ cloneId: b.row.cloneId, pos: b.row.mainPosition, name: b.row.name })) : null
  const oppEleven: Player[] | null = opp ? opp.starters.map((s) => ({ cloneId: s.cloneId, pos: s.slot, name: s.name })) : null
  const oppBench: Player[] | null = opp ? opp.bench.map((b) => ({ cloneId: b.cloneId, pos: b.pos, name: b.name })) : null
  // the match page's kit rule, the home club first; a friendly's fixture carries the same home flag
  const homeClub = fixture.home ? own : opponent
  const awayClub = fixture.home ? opponent : own
  const homeKits = fixture.home ? ownKits : opponentKits
  const awayKits = fixture.home ? opponentKits : ownKits
  const picked = homeClub && awayClub && homeKits && awayKits
    ? matchKit(
        { home: homeKits.home, away: homeKits.away, colours: [homeClub.primaryColour, homeClub.secondaryColour] },
        { home: awayKits.home, away: awayKits.away, colours: [awayClub.primaryColour, awayClub.secondaryColour] },
      )
    : null
  const ownKit = picked ? picked.kit[fixture.home ? 0 : 1] : null
  const opponentKit = picked ? picked.kit[fixture.home ? 1 : 0] : null
  const ready = !!((kickoff || friendly) && lineup && opp && picked && ownBrand !== undefined && opponentBrand !== undefined)
  const ownSide = (
    <Side
      key="own" side="own" club={own} kit={ownKit} home={fixture.home} line={kickoff?.own ?? null} formation={lineup?.formation ?? null} eleven={ownEleven} bench={ownBench}
      out={friendly ? null : kickoff?.ownMissing ?? []} probable={false} cup={cup !== null}
    />
  )
  const opponentSide = (
    <Side
      key="opponent" side="opponent" club={opponent} kit={opponentKit} home={!fixture.home} line={kickoff?.opponent ?? null} formation={opp?.formation ?? null} eleven={oppEleven} bench={oppBench}
      out={friendly ? null : kickoff?.opponentMissing ?? []} probable cup={cup !== null}
    />
  )
  // Home's guards: the game moving on, the lineup, the short squad
  const pacing = pacingOf(career)
  const nameOf = (cloneId: number) => lineup?.starters.find((s) => s.cloneId === cloneId)?.name ?? lineup?.bench.find((b) => b.row.cloneId === cloneId)?.row.name ?? null
  const problems = career.decisions.find((d) => d.kind === 'lineup-invalid')
  const fixSquad = () => { heldFocus.pending = true; nav.reset({ name: 'home' }) }
  const competition = leagueDivision(career.league, divisionTier(career.division))
  const where = friendly
    ? t('prematch.where-friendly', { day: friendly.day, club: host ? clubNameText(host, mode) : '' })
    : cup
      ? t(cup.neutral ? 'prematch.where-cup-neutral' : 'prematch.where-cup', {
          cup: cupName(cup.cup), date: formatDate(cupDate(career.season, cup.date)), club: host ? clubNameText(host, mode) : '',
        })
      : t('prematch.where', { competition, club: host ? clubNameText(host, mode) : '' })
  return (
    <ScreenFrame
      name="pre-match" title={friendly ? t('prematch.title-friendly') : cup ? t('phase.cup-day') : t('prematch.title', { matchday: fixture.matchday })} onBack={() => nav.back()} wide
      foot={(
        <>
          {/* Squad, then Tactics; on the row over Result only and Watch; the pre-match draws no tab bar under them */}
          <div className="pm-foot-minor">
            <button type="button" className="btn btn-back" data-testid="btn-prematch-squad" onClick={() => nav.push({ name: 'squad' })}>{t('prematch.squad')}</button>
            <button type="button" className="btn btn-back" data-testid="btn-prematch-tactics" onClick={() => nav.push({ name: 'tactics' })}>{t('prematch.tactics')}</button>
          </div>
          <div className="pm-foot-major">
            {/* while Result only plays the match on this screen, the spinner Home showed for it, in the key's place */}
            {busy ? (
              <span className="flex items-center gap-2" data-testid="prematch-simulating">
                <Spinner label={t('home.simulating')} />{t('home.simulating')}
              </span>
            ) : (
              <button
                type="button" className="btn" data-testid="btn-result-only" disabled={pacing.hold !== null}
                title={pacing.hold ? t('tab.go.held', { action: t('prematch.result-only') }) : undefined} onClick={() => void resultOnly()}
              >{t('prematch.result-only')}</button>
            )}
            {/* Watch in the primary colour, on the right of Result only; the foot holds the only Watch */}
            <button
              type="button" className="btn btn-primary" data-testid="btn-watch" disabled={busy || pacing.hold !== null}
              title={pacing.hold ? t('tab.go.held', { action: t('tab.watch') }) : undefined} onClick={watchMatch}
            >{t('tab.watch')}</button>
          </div>
        </>
      )}
    >
      <div
        className="flex flex-col gap-4" data-testid="prematch" data-ready={ready ? 'true' : 'false'} data-matchday={fixture.matchday}
        data-friendly={friendly?.day ?? ''} data-cup={cup ? cup.date : ''}
      >
        {/* the match's competition and round on the label of its kind */}
        <p className="m-0"><CompetitionLabel tag={friendly ? friendlyTag(friendly.day) : cup ? cupTag(cup.cup, cup.stage) : leagueTag(career.division, fixture.matchday)} className={friendly || cup ? '' : 'comp-whole'} testId="prematch-label" /></p>
        <p className="m-0 text-muted wrap-anywhere" data-testid="prematch-where">{where}</p>
        {/* the match's referee, drawn for it before kickoff (WM-236), a key to his card */}
        {referee && (
          <p className="m-0 -mt-2 text-muted" data-testid="prematch-referee"><RefereeKey name={referee} /></p>
        )}
        <ErrorPanel error={error} />
        {pacing.hold === 'lineup' && (
          <section className="panel panel-need m-0 flex flex-col gap-2" data-testid="prematch-hold" data-hold="lineup">
            <p className="m-0">{t('decision.lineup-invalid')}</p>
            {problems?.kind === 'lineup-invalid' && problems.problems.length > 0 && (
              <ul className="m-0 pl-4">{problems.problems.map((p, i) => <li key={i} data-code={p.code}><ProblemLine p={p} nameOf={nameOf} /></li>)}</ul>
            )}
            <button type="button" className="btn self-start" data-testid="btn-prematch-fix" onClick={() => nav.push({ name: 'squad' })}>{t('prematch.fix-lineup')}</button>
          </section>
        )}
        {pacing.hold === 'squad' && (
          <section className="panel panel-need m-0 flex flex-col gap-2" data-testid="prematch-hold" data-hold="squad">
            <p className="m-0">{t('decision.squad-short')}</p>
            <button type="button" className="btn self-start" data-testid="btn-prematch-fix" onClick={fixSquad}>{t('prematch.fix-squad')}</button>
          </section>
        )}
        {/* the home club's side first, on the left, as the match page and the fixtures order them */}
        <div ref={sides} className="pm-sides grid grid-cols-2 gap-3" data-testid="prematch-sides">
          {fixture.home ? <>{ownSide}{opponentSide}</> : <>{opponentSide}{ownSide}</>}
        </div>
      </div>
    </ScreenFrame>
  )
}
