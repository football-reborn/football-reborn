// Start (runtime-design §12.1, §12.2, the start mockup): the game's wordmark, New career, and the careers saved on this device, the
// last saved first, then the links: How to play, the intro again, Import a career. With no career one line says what the game is. New career opens page 140, where the DNA bank is chosen, then
// page 150. Quick start, under New career, creates a career with the default choices and opens the first friendly's pre-match.
//
// A row names the coach, the club, the season and matchday, the game's date and the DNA bank with its version. Continue resumes the
// career, Delete asks first, Export writes its save as a .frsave file; a save that cannot be opened says why. A career whose
// community bank this device does not hold asks whether to download it and shows the progress, or why it cannot be done. How to
// play opens the guide page; Import a career checks a file, asks first and adds it beside the others.
//
// The footer names the open-source community project and Guidance Srl, its technical sponsor for hosting and domain, and links the
// website's Privacy and Cookie policies and the game's Licences page; Privacy settings opens the consent notice again and Watch
// the intro again plays it once more. Its last lines are the language flag and the game's version and build.
//
// In the app, when the online build is newer, a notice offers the new APK; Later hides it until the app opens again. The check runs
// after the screen is drawn.
import { useEffect, useRef, useState } from 'react'

import wordmark from '../assets/marks/game-wordmark.svg'
import { ASKS_CONSENT, COOKIES_URL, GAME_BUILD, GAME_VERSION, LICENCES_URL, PRIVACY_URL } from '../app/publisher.ts'
import { quickStart, useQuickStart } from '../app/quick-start.ts'
import { checkUpdate, putOffUpdate, updateUrl, type NewerVersion } from '../app/update.ts'
import { APP } from '../worker/release.ts'
import { useNav } from '../app/screens.ts'
import { ConfirmDialog } from '../components/ConfirmDialog.tsx'
import { ErrorPanel } from '../components/ErrorPanel.tsx'
import { LanguageKey } from '../components/LanguageKey.tsx'
import { OutLink } from '../components/OutLink.tsx'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import { Spinner } from '../components/Spinner.tsx'
import { Terminal } from '../components/Terminal.tsx'
import { fact, header, story } from '../components/terminal.ts'
import type { Key } from '../i18n/en.ts'
import { LOCAL_COPY } from '../i18n/local-almanac.ts'
import { cupDate, formatDate, matchdayDate, summerDayDate, t, winterDayDate } from '../i18n/t.ts'
import { withShown } from '../i18n/row-label.ts'
import { useCareer } from '../stores/career.ts'
import { useCareers } from '../stores/careers.ts'
import { useNotice } from '../stores/notice.ts'
import { useSession } from '../stores/session.ts'
import type { CareerBankView, ProtocolError, SavedCareerView } from '../worker/protocol.ts'

/** The phase a saved career is at as Home's phase line says it (the matchday next to play), and its date when it has one; on the cup
 *  day the date is its cup date. */
export function savedPhase(c: Pick<SavedCareerView, 'phase' | 'matchday' | 'day' | 'season'>): { matchday: number | null; text: string; date: Date | null } {
  const next = c.phase === 'matchday' ? c.matchday + 1 : null
  const text = t(`phase.${c.phase}` as Key, { day: c.day ?? 0, matchday: next ?? 0 })
  const date = c.phase === 'summer-window' && c.day !== null ? summerDayDate(c.season, c.day)
    : c.phase === 'winter-window' && c.day !== null ? winterDayDate(c.season, c.day)
      : c.phase === 'cup-day' ? cupDate(c.season, c.day ?? c.matchday)
        : next !== null ? matchdayDate(c.season, next) : null
  return { matchday: next, text: c.phase === 'draft' ? text : `${t('home.season-text', { season: c.season })} · ${text}`, date }
}

export const coachText = (c: Pick<SavedCareerView, 'coach'>): string => (c.coach ? `${c.coach.firstName} ${c.coach.dnaCode}-${c.coach.generation}` : t('start.career-no-coach'))
export const clubText = (c: Pick<SavedCareerView, 'clubName'>): string => c.clubName ?? t('home.no-club')

/** a career's DNA bank by name, the local almanac, and an official bank with no name by the game's. */
export const bankName = (b: CareerBankView | null): string =>
  LOCAL_COPY && b?.kind === 'local' ? t('almanacs.local-name') : b?.name || t('almanacs.official-name')

/**
 * a bank's name with its version, the name written once: the words a release's name repeats from the bank's are dropped ("All-Time
 * Legends 0.2" of All-Time Legends gives "v0.2"), and a version that starts with a digit takes a v.
 */
export function bankLabel(b: CareerBankView): string {
  const name = bankName(b), own = name.toLowerCase().split(/\s+/)
  const words = (b.version ?? '').trim().split(/\s+/).filter(Boolean)
  let i = 0
  while (i < words.length && i < own.length && words[i]!.toLowerCase() === own[i]) i++
  const v = words.slice(i).join(' ')
  return v ? `${name} ${/^\d/.test(v) ? `v${v}` : v}` : name
}

/** why a career's DNA bank could not be downloaded or used, one sentence for each reason; any check the build fails says so. */
const BANK_FAILURE: Partial<Record<string, Key>> = {
  unreachable: 'start.bank-unreachable', missing: 'start.bank-missing', changed: 'start.bank-changed', local: 'start.bank-local',
  'no-file': 'start.bank-file',
}

/** Why a career could not be resumed or exported, in plain words. */
function failure(e: ProtocolError, c: SavedCareerView): string {
  if (e.code === 'almanac') return t(BANK_FAILURE[e.reason] ?? 'start.bank-invalid', { bank: c.bank ? bankLabel(c.bank) : bankName(null) })
  if (e.code === 'save') return t(`save.${e.reason}` as Key)
  if (e.code === 'rejected') return t('save.missing')
  return t('start.career-failed')
}

/** why a chosen file was refused or an import failed, in plain words; a failed write has its own sentence, since `save.store` speaks
 *  of reading. */
function importFailure(e: ProtocolError): string {
  if (e.code === 'save') return e.reason === 'store' ? t('start.import-store') : t(`save.${e.reason}` as Key)
  return t('start.import-failed')
}

/** what Start waits for: the turning bar of page 140's download beside its line. */
function Waiting({ id, text }: { id: string; text: string }) {
  return (
    <div className="flex items-center gap-3 pt-2" role="status" aria-live="polite" data-testid={id}>
      <Spinner label={text} />
      <p className="m-0 min-w-0 wrap-anywhere">{text}</p>
    </div>
  )
}

function CareerRow({ c }: { c: SavedCareerView }) {
  const resuming = useCareers((s) => s.resuming)
  const exporting = useCareers((s) => s.exporting)
  const imported = useCareers((s) => s.imported)
  const error = useCareers((s) => s.failed[c.careerId] ?? null)
  const progress = useSession((s) => s.bankProgress)
  const { matchday, text, date } = savedPhase(c)
  const id = c.careerId
  const bank = c.bank ? bankLabel(c.bank) : null
  const opening = !progress ? t('start.career-opening')
    : progress.stage === 'download' ? t('start.bank-downloading', { bank: bank ?? '', mb: Math.floor(progress.received / 1e6) })
      : t('start.bank-checking', { bank: bank ?? '' })
  const notes = [bank ? `career-bank-${id}` : '', error ? `career-error-${id}` : ''].filter(Boolean).join(' ')
  return (
    <li className="career-row" data-testid={`career-row-${id}`} data-season={c.season} data-phase={c.phase} data-matchday={matchday ?? ''}>
      <div className="career-text flex min-w-0 flex-col gap-0.5 py-1" data-testid={`career-text-${id}`}>
        <span className="t-data" data-testid="career-coach">{coachText(c)}</span>
        <span className="font-semibold" data-testid="career-club">{clubText(c)}</span>
        <span className="text-muted">
          <span data-testid="career-phase">{text}</span>
          {date && <><br /><span data-testid="career-date">{formatDate(date)}</span></>}
        </span>
        {bank && <span id={`career-bank-${id}`} className="text-muted wrap-anywhere" data-testid={`career-bank-${id}`}>{t('start.career-bank', { bank })}</span>}
        {imported === id && <span role="status" className="text-accent" data-testid={`career-imported-${id}`}>{t('start.imported')}</span>}
        {resuming === id && <Waiting id={`career-opening-${id}`} text={opening} />}
        {error && <span id={`career-error-${id}`} role="alert" className="text-danger" data-testid={`career-error-${id}`}>{failure(error, c)}</span>}
      </div>
      <div className="career-keys">
        <button
          type="button" className="btn" data-testid={`btn-delete-${id}`} disabled={resuming !== null}
          aria-label={withShown(t('start.delete'), t('start.delete-label', { coach: coachText(c), club: clubText(c) }))} onClick={() => useCareers.getState().askDelete(id)}
        >{t('start.delete')}</button>
        <button
          type="button" className="btn" data-testid={`btn-export-${id}`} disabled={resuming !== null || exporting !== null} aria-busy={exporting === id}
          aria-label={withShown(t('start.export'), t('start.export-label', { coach: coachText(c), club: clubText(c) }))}
          onClick={() => { void useCareers.getState().exportCareer(id) }}
        >{t('start.export')}</button>
        <button
          type="button" className="btn btn-primary" data-testid={`btn-resume-${id}`} disabled={resuming !== null} aria-busy={resuming === id}
          aria-label={withShown(t('start.continue'), t('start.continue-label', { coach: coachText(c), club: clubText(c) }))} aria-describedby={notes || undefined}
          onClick={() => { void useCareers.getState().resume(id) }}
        >{t('start.continue')}</button>
      </div>
    </li>
  )
}

/** the version and build, the build's commit and date as Vite wrote them in. */
export const versionText = (): string =>
  GAME_BUILD.commit ? t('start.version', { version: GAME_VERSION, commit: GAME_BUILD.commit, date: GAME_BUILD.date }) : t('start.version-only', { version: GAME_VERSION })

/** the publisher, the three links, Privacy settings and the version, the last thing on the page, at the screen's bottom. The
 *  language flag closes the links' row at the right. */
function StartFooter() {
  return (
    <footer className="start-footer" data-testid="start-footer">
      <div className="flex items-start gap-2">
        <nav aria-label={t('start.footer-links')} className="flex min-w-0 flex-1 flex-wrap">
          {PRIVACY_URL !== '' && <OutLink href={PRIVACY_URL} id="link-privacy">{t('start.privacy')}</OutLink>}
          {COOKIES_URL !== '' && <OutLink href={COOKIES_URL} id="link-cookies">{t('start.cookies')}</OutLink>}
          <OutLink href={LICENCES_URL} id="link-licences">{t('start.licences')}</OutLink>
          {ASKS_CONSENT && (
            <button type="button" className="link-key" data-testid="btn-privacy-settings" onClick={(e) => useNotice.getState().openNotice(e.currentTarget)}>{t('start.privacy-settings')}</button>
          )}
        </nav>
        <LanguageKey />
      </div>
      <p className="t-note m-0 mt-1 text-muted" data-testid="start-publisher">{t('start.publisher')}</p>
      <p className="t-note m-0 text-muted" data-testid="start-version">{versionText()}</p>
    </footer>
  )
}

/** the app's notice that a newer build is online, with the update link and Later; it never shows in the web build. */
function UpdateNotice({ version, onLater }: { version: string; onLater: () => void }) {
  return (
    <section role="region" aria-label={t('update.title')} className="panel panel-need mb-4 flex flex-wrap items-center gap-x-3 gap-y-2" data-testid="update-notice">
      <div className="flex min-w-0 flex-[1_1_15rem] flex-col gap-1">
        <h2 className="t-heading m-0">{t('update.title')}</h2>
        <p className="t-note m-0" data-testid="update-text">{t('update.text', { version })}</p>
      </div>
      <div className="ml-auto flex items-center gap-2">
        <button type="button" className="btn" data-testid="btn-update-later" onClick={onLater}>{t('update.later')}</button>
        <a className="btn btn-primary" href={updateUrl()} target="_blank" rel="noopener" data-testid="link-update">{t('update.action')}</a>
      </div>
    </section>
  )
}

export function Start() {
  const push = useNav((n) => n.push)
  const [update, setUpdate] = useState<NewerVersion | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const list = useCareers((s) => s.list)
  const confirm = useCareers((s) => s.confirm)
  const deleting = useCareers((s) => s.deleting)
  const asking = useCareers((s) => s.asking)
  const staged = useCareers((s) => s.staged)
  const importing = useCareers((s) => s.importing)
  const importError = useCareers((s) => s.importError)
  const quickFailed = useQuickStart((s) => s.failed)
  const careerError = useCareer((s) => s.error)
  useEffect(() => { void useCareers.getState().load() }, [])
  useEffect(() => {
    if (!APP) return
    let live = true
    void checkUpdate().then((found) => { if (live && found) setUpdate(found) })
    return () => { live = false }
  }, [])
  const doomed = list?.find((c) => c.careerId === confirm) ?? null
  const missing = list?.find((c) => c.careerId === asking) ?? null
  return (
    <ScreenFrame name="start" names={false} fill below={<StartFooter />}>
      {update && <UpdateNotice version={update.version} onLater={() => { putOffUpdate(); setUpdate(null) }} />}
      <div className="flex flex-1 flex-col justify-center gap-8">
        <h1 className="m-0"><img src={wordmark} alt={t('app.title')} className="block h-auto w-full max-w-[360px]" /></h1>
        <div className="flex flex-col gap-4">
          {/* the line held, unseen, while the list is read, so New career does not move under a tap when a device with no career
              gets its answer (the column is centred, and the line's arrival lifted the button by more than half its height) */}
          {(!list || list.length === 0) && (
            <p className={`m-0${list === null ? ' invisible' : ''}`} aria-hidden={list === null ? true : undefined} data-testid={list ? 'start-about' : undefined}>{t('start.about')}</p>
          )}
          <button
            type="button" className="btn btn-primary" data-testid="btn-new-career"
            onClick={() => { useCareers.getState().clearImported(); push({ name: 'almanacs' }) }}
          >{t('start.new-career')}</button>
          <div className="flex flex-col gap-1">
            <button
              type="button" className="btn" data-testid="btn-quick-start" aria-describedby="quick-start-about"
              onClick={() => { void quickStart() }}
            >{t('start.quick-start')}</button>
            <p id="quick-start-about" className="t-note m-0 text-muted" data-testid="quick-start-about">{t('start.quick-start-about')}</p>
          </div>
          {quickFailed && <ErrorPanel error={careerError} />}
          {list && list.length > 0 && (
            <section aria-labelledby="careers-title">
              <h2 id="careers-title" className="t-label m-0 mb-1">{t('start.careers')}</h2>
              <ul className="rows m-0 -mx-4 list-none p-0" data-testid="careers-list">
                {list.map((c) => <CareerRow key={c.careerId} c={c} />)}
              </ul>
            </section>
          )}
          {/* unseen while the list is read, so the careers' arrival above does not move the links under a tap */}
          <div className={`flex flex-col gap-1${list === null ? ' invisible' : ''}`}>
            <div className="start-links flex flex-col items-start sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4">
              <button type="button" className="link-key" data-testid="btn-how-to" onClick={() => push({ name: 'how-to' })}>{t('how.title')}</button>
              {/* the intro again; its Continue comes back here */}
              <button type="button" className="link-key" data-testid="btn-start-intro" onClick={() => push({ name: 'intro' })}>{t('start.intro')}</button>
              <button
                type="button" className="link-key" data-testid="btn-import-career" disabled={importing === 'reading'}
                onClick={() => { useCareers.getState().clearImported(); input.current?.click() }}
              >{t('start.import-career')}</button>
            </div>
            <input
              ref={input} type="file" className="hidden" data-testid="input-import-career" aria-hidden="true" tabIndex={-1}
              onChange={(e) => {
                const file = e.currentTarget.files?.[0] ?? null
                e.currentTarget.value = ''
                if (file) void useCareers.getState().checkFile(file)
              }}
            />
            {importing === 'reading' && <Waiting id="import-reading" text={t('start.import-reading')} />}
            {!staged && importError && <p role="alert" className="m-0 text-danger" data-testid="import-error">{importFailure(importError)}</p>}
          </div>
        </div>
      </div>
      {doomed && (
        <ConfirmDialog
          id="delete-career" title={t('start.delete-title')} text={t('start.delete-text', { coach: coachText(doomed), club: clubText(doomed) })}
          confirm={t('start.delete')} busy={deleting} error={null}
          onConfirm={() => { void useCareers.getState().remove() }} onCancel={() => useCareers.getState().askDelete(null)}
        />
      )}
      {missing && (
        <ConfirmDialog
          id="bank-download" title={t('start.bank-ask-title')} text={t('start.bank-ask-text', { bank: missing.bank ? bankLabel(missing.bank) : bankName(null) })}
          confirm={t('start.bank-ask-download')} busy={false} error={null}
          onConfirm={() => { void useCareers.getState().resume(missing.careerId, true) }} onCancel={() => useCareers.getState().cancelDownload()}
        />
      )}
      {staged && (
        <ConfirmDialog
          id="import-career" title={t('start.import-title')}
          text={t('start.import-text', { coach: coachText(staged), club: clubText(staged), phase: savedPhase(staged).text })}
          confirm={t('start.import')} busy={importing === 'writing'} error={importError ? importFailure(importError) : null}
          onConfirm={() => { void useCareers.getState().confirmImport() }} onCancel={() => { void useCareers.getState().cancelImport() }}
        />
      )}
      {/* the terminal pages of New career laid out off screen, so pages 140 and 150 find their face shaped and their styles computed (P6) */}
      <div aria-hidden="true" className="pointer-events-none fixed top-0 left-[-10000px] w-[390px]">
        <Terminal page={140} rows={[header(140, ''), ...story(t('almanacs.story'))]} animate={false} />
        <Terminal page={150} rows={[header(150, ''), ...story(t('coach.story')), fact(t('draw.fact.heritage'), t('draw.fact.heritage-text'), 12)]} animate={false} />
        <ul className="rows m-0 list-none p-0"><li className="box-border"><span className="row-btn"><span className="t-data">{t('app.title')}</span></span></li></ul>
      </div>
    </ScreenFrame>
  )
}
