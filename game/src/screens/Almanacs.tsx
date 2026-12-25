// Page 140, the DNA bank: New career opens it before page 150, and its Back returns to Start. Every clone of the career is grown
// from the bank chosen here. It lists the official almanac first, the local almanac in a build that serves one, then the community almanacs
// GitHub's search finds for the topic open-football-almanac, most stars first, less the blocklist and those with no published
// release; their group's (i) opens a sheet on where they come from.
//
// Each row shows the almanac's version (its latest release's name or tag) and its description cut to three lines, whole on the
// official and the chosen row. Each opening searches once; while it runs, with no network, a refused search or none found, the
// unofficial group's line says so.
//
// A tap selects a row; the bank chosen last on the device is selected at the opening, else the official one, and the foot names the
// selection beside Continue. Continue downloads a community almanac at its latest release and checks it in the worker, then opens
// page 150. A refused one is named with its reason and the selection returns to the default; a default gone from the list GitHub
// answered, or a local almanac in a build that serves none, is refused the same way at the opening.
//
// The banks of the build's own files are read while Start is on screen; the unofficial ones load after.
import { useEffect, useRef, useState } from 'react'

import { useNav } from '../app/screens.ts'
import { SETTINGS } from '../app/settings.ts'
import { errorText } from '../components/ErrorPanel.tsx'
import { Icon } from '../components/Icon.tsx'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import { Spinner } from '../components/Spinner.tsx'
import { Terminal } from '../components/Terminal.tsx'
import { header, story } from '../components/terminal.ts'
import type { Key } from '../i18n/en.ts'
import { LOCAL_COPY } from '../i18n/local-almanac.ts'
import { almanacDescription, formatStamp, summerDayDate, t } from '../i18n/t.ts'
import { deviceStorage, OFFICIAL_CHOICE, readLastAlmanac, sameChoice, writeLastAlmanac } from '../stores/last-almanac.ts'
import { useSession } from '../stores/session.ts'
import { ALMANAC_TOPIC, type AlmanacChoice, type AlmanacEntryView, type AlmanacListView, type AlmanacRecord } from '../worker/protocol.ts'

/** The website's name in the guide's line, which a build with no website leaves out. */
const SITE_HOST = SETTINGS.siteUrl === '' ? '' : new URL(SETTINGS.siteUrl).host
const INFO_KEYS = SITE_HOST ? ['where', 'anyone', 'latest', 'guide'] as const : ['where', 'anyone', 'latest'] as const

/** The name an entry shows: GitHub's `owner/name`, the official pin's name, or the local almanac's label (not in the online build). */
export function entryName(e: AlmanacEntryView): string {
  if (LOCAL_COPY && e.kind === 'local') return t('almanacs.local-name')
  return e.name || t('almanacs.official-name')
}

/**
 * The text under an entry's name: its description (the official one's from its pin, alone), the local almanac's line, else nothing.
 * The official one's says nothing but its description.
 */
export function entryNote(e: AlmanacEntryView): string {
  if (LOCAL_COPY && e.kind === 'local') return t('almanacs.local-note')
  return almanacDescription(e.description)
}

/** The name of the almanac a career plays on, as its Almanac shows it. */
export function recordName(r: AlmanacRecord | null): string {
  if (!r) return t('almanacs.official-name')
  if (r.repo === null) return LOCAL_COPY ? t('almanacs.local-name') : r.name || t('almanacs.official-name')
  return r.name || r.repo
}

/** An almanac's label: Official, Local or Unofficial, a tag drawn as P8's flat slanted polygon. */
export function AlmanacLabel({ kind }: { kind: AlmanacEntryView['kind'] }) {
  const label = kind === 'github' ? 'unofficial' : kind
  return (
    <span className={label === 'unofficial' ? 'tag tag-quiet t-label' : 'tag t-label'} data-testid="almanac-label" data-label={label}>
      {t(`almanacs.label.${label}` as Key)}
    </span>
  )
}

/** True when the worker already holds the entry's almanac: the official one from the boot on, or the one chosen last. */
const inUse = (e: AlmanacEntryView, kind: AlmanacEntryView['kind'], r: AlmanacRecord | null): boolean =>
  e.kind === kind && (e.kind !== 'github' || (r?.repo ?? '').toLowerCase() === e.repo!.toLowerCase())

const testId = (e: AlmanacEntryView): string => (e.kind === 'github' ? `row-almanac-github-${e.repo}` : `row-almanac-${e.kind}`)

/** The choice an entry stands for. */
export const choiceOf = (e: AlmanacEntryView): AlmanacChoice => (e.kind === 'github' ? { kind: 'github', repo: e.repo! } : { kind: e.kind })

/**
 * The list's entry for a choice; before the list is read, or for a choice it does not hold, one made from the choice, the official
 * one and the local one as the build carries them.
 */
function entryFor(c: AlmanacChoice, list: AlmanacListView | null, officials: AlmanacEntryView[] | null): AlmanacEntryView {
  const listed = list?.entries.find((e) => sameChoice(choiceOf(e), c))
  if (listed) return listed
  const built = officials?.find((e) => sameChoice(choiceOf(e), c))
  if (built) return built
  if (c.kind === 'github') return { kind: 'github', name: c.repo, repo: c.repo, version: null, description: '', stars: null }
  if (c.kind === 'local') return { kind: 'local', name: '', repo: null, version: null, description: '', stars: null }
  return { kind: 'official', name: '', repo: null, version: null, description: '', stars: null }
}

/** Why the default cannot stand once the list is read: a local almanac the build does not serve, or a repository GitHub no longer lists. */
function goneReason(c: AlmanacChoice, list: AlmanacListView): 'local' | 'unlisted' | null {
  if (list.entries.some((e) => sameChoice(choiceOf(e), c))) return null
  if (c.kind === 'local') return 'local'
  if (c.kind === 'github' && list.search === 'ok') return 'unlisted'
  return null
}

export function Almanacs() {
  const { almanac, almanacKind, almanacs, officials: builtOfficials, almanacBusy, almanacRefusal, loadAlmanacs, chooseAlmanac, refuseAlmanac } = useSession()
  const nav = useNav()
  // the default, the bank chosen last on this device, and the selection, which starts on it
  const [fallback, setFallback] = useState<AlmanacChoice>(() => readLastAlmanac(deviceStorage()))
  const [selected, setSelected] = useState<AlmanacChoice>(fallback)
  useEffect(() => { void loadAlmanacs() }, [loadAlmanacs])
  useEffect(() => {
    // the list of this opening: the store's, which the opening has cleared, never the last opening's still rendered
    const list = useSession.getState().almanacs
    if (!list) return
    const reason = goneReason(fallback, list)
    if (!reason) return
    refuseAlmanac(entryFor(fallback, list, null), { code: 'almanac', reason })
    setFallback(OFFICIAL_CHOICE)
    if (sameChoice(selected, fallback)) setSelected(OFFICIAL_CHOICE)
  }, [almanacs, fallback, selected, refuseAlmanac])
  const page = [header(140, formatStamp(summerDayDate(1, 1))), ...story(t('almanacs.story'))]
  const chosen = entryFor(selected, almanacs, builtOfficials)
  const goOn = async () => {
    if (almanacBusy) return
    if (inUse(chosen, almanacKind, almanac) || await chooseAlmanac(chosen)) {
      writeLastAlmanac(deviceStorage(), selected)
      nav.push({ name: 'world-size' })   // page 145, the world's size
      return
    }
    // refused: the selection returns to the default, and a refused default gives way to the official almanac
    const next = sameChoice(selected, fallback) ? OFFICIAL_CHOICE : fallback
    setFallback(next)
    setSelected(next)
  }
  const community = almanacs?.entries.filter((e) => e.kind === 'github') ?? []
  // the official group holds the official bank, and the local almanac in a build that serves one; before the list is read it holds the banks
  // the build carries, read at the boot while Start is on screen
  const officials = almanacs ? almanacs.entries.filter((e) => e.kind !== 'github') : builtOfficials ?? []
  const [info, setInfo] = useState(false)
  const infoKey = useRef<HTMLButtonElement>(null)
  const closeInfo = () => {
    setInfo(false)
    infoKey.current?.focus()
  }
  const row = (e: AlmanacEntryView) => (
    <li key={testId(e)}>
      <button
        type="button" className="row-btn almanac-row" data-testid={testId(e)} data-kind={e.kind} aria-pressed={sameChoice(choiceOf(e), selected)}
        disabled={almanacBusy !== null} onClick={() => setSelected(choiceOf(e))} aria-label={t('almanacs.choose', { name: entryName(e) })}
      >
        <span className="min-w-0 wrap-anywhere almanac-name" data-testid="almanac-name">{entryName(e)}</span>
        {sameChoice(choiceOf(e), selected) && (
          <span className="almanac-chosen t-label" data-testid="almanac-chosen"><Icon name="tick" size={16} />{t('almanacs.chosen')}</span>
        )}
        {e.stars !== null && <span className="t-data text-muted almanac-stars" data-testid="almanac-stars">{t('almanacs.stars', { count: e.stars, n: e.stars })}</span>}
        <AlmanacLabel kind={e.kind} />
        {e.version && <span className="t-data text-muted wrap-anywhere almanac-version" data-testid="almanac-version">{e.version}</span>}
        <span className="text-muted almanac-note" data-testid="almanac-note">{entryNote(e)}</span>
      </button>
    </li>
  )
  // the unofficial group's line: the search running, or why it lists none
  const searchLine = !almanacs ? null : almanacs.search === 'ok' ? (community.length ? null : t('almanacs.search.none')) : t(`almanacs.search.${almanacs.search}` as Key)
  const groups = (
    <>
      <section className="almanacs-group" data-testid="almanacs-official" aria-labelledby="almanacs-official-head">
        <h2 id="almanacs-official-head" className="t-label almanacs-group-head">{t('almanacs.group.official')}</h2>
        <ul className="rows m-0 list-none p-0">{officials.map(row)}</ul>
      </section>
      <section className="almanacs-group" data-testid="almanacs-unofficial" aria-labelledby="almanacs-unofficial-head">
        <div className="almanacs-group-head almanacs-group-head-keyed">
          <h2 id="almanacs-unofficial-head" className="t-label m-0">{t('almanacs.group.unofficial')}</h2>
          <button
            ref={infoKey} type="button" className="btn-text almanacs-info" data-testid="btn-almanacs-info" aria-label={t('almanacs.info.label')}
            aria-haspopup="dialog" aria-expanded={info} onClick={() => setInfo(true)}
          >
            <Icon name="info" size={20} />
          </button>
        </div>
        {!almanacs && (
          <div className="flex items-center gap-3" role="status" data-testid="almanacs-searching">
            <Spinner label={t('almanacs.searching')} />
            <p className="m-0">{t('almanacs.searching')}</p>
          </div>
        )}
        {community.length > 0 && <ul className="rows m-0 list-none p-0">{community.map(row)}</ul>}
        {searchLine && <p className="almanacs-line text-muted" data-testid="almanacs-search" data-search={almanacs!.search}>{searchLine}</p>}
      </section>
    </>
  )
  // the download and the refusal sit in the foot, over the line naming the bank, so the answer to Continue is in view on the phone
  const foot = (
    <>
      {almanacBusy && (
        <div className="flex w-full items-center gap-3" role="status" aria-live="polite" data-testid="almanacs-busy">
          <Spinner label={t('almanacs.busy', { name: entryName(almanacBusy) })} />
          <p className="m-0">{t('almanacs.busy', { name: entryName(almanacBusy) })}</p>
        </div>
      )}
      {almanacRefusal && !almanacBusy && (
        <div role="alert" className="panel panel-need w-full" data-testid="almanac-refusal" data-reason={almanacRefusal.error.reason}>
          <p className="m-0 text-danger">{t('almanacs.refusal', { name: entryName(almanacRefusal.entry), reason: errorText(almanacRefusal.error) })}</p>
          {almanacRefusal.error.details?.message && (
            <p className="m-0 mt-1 text-muted almanac-detail" data-testid="almanac-refusal-detail">{t('almanacs.refusal-detail', { message: almanacRefusal.error.details.message })}</p>
          )}
        </div>
      )}
      <p className="m-0 min-w-0 flex-1" data-testid="almanac-foot" data-kind={chosen.kind} data-repo={chosen.repo ?? ''}>
        <span className="wrap-anywhere">{t('almanacs.foot', { name: entryName(chosen) })}</span>{' '}
        <AlmanacLabel kind={chosen.kind} />
      </p>
      <button type="button" className="btn btn-primary" data-testid="btn-almanac-continue" disabled={almanacBusy !== null} onClick={() => void goOn()}>
        {t('almanacs.continue')}
      </button>
    </>
  )
  return (
    <ScreenFrame name="almanacs" title={t('almanacs.title')} onBack={nav.back} foot={foot}>
      <Terminal page={140} rows={page} />
      {/* the list once read; before, the same groups with the search running */}
      {almanacs
        ? <div className="mt-4" data-testid="list-almanacs" data-count={almanacs.entries.length}>{groups}</div>
        : <div className="mt-4" data-testid="almanacs-loading">{groups}</div>}
      {info && (
        <div className="sheet-backdrop" data-testid="almanacs-info-backdrop" onClick={closeInfo} onKeyDown={(e) => { if (e.key === 'Escape') closeInfo() }}>
          <div
            role="dialog" aria-modal="true" aria-labelledby="almanacs-info-title" className="sheet" data-testid="almanacs-info-sheet"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="almanacs-info-title" className="t-heading m-0 mb-2">{t('almanacs.info.title')}</h2>
            {INFO_KEYS.map((k) => (
              <p key={k} className="m-0 mb-2" data-testid="almanacs-info-line">{t(`almanacs.info.${k}`, { topic: ALMANAC_TOPIC, site: SITE_HOST })}</p>
            ))}
            <div className="sheet-foot mt-3 flex justify-end">
              <InfoOk onClose={closeInfo} />
            </div>
          </div>
        </div>
      )}
    </ScreenFrame>
  )
}

/** the (i) sheet's OK, focused when the sheet opens so Escape reaches the sheet. */
function InfoOk({ onClose }: { onClose: () => void }) {
  const ok = useRef<HTMLButtonElement>(null)
  useEffect(() => { ok.current?.focus() }, [])
  return <button ref={ok} type="button" className="btn btn-primary" data-testid="btn-almanacs-info-ok" onClick={onClose}>{t('almanacs.info.ok')}</button>
}
