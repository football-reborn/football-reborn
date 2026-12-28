// Page 150, Choose a legendary coach (DEC-81, WM-233; the start mockup): the terminal's page, a search field with its magnifying
// glass and every coach of the pack, most stars first by default, with no stars on screen, each with the formation his clone plays
// on the career's seed, and nothing saying whether the pack stores it or the engine draws it. Each row carries the legend's four
// values in columns under sortable heads, the name on its own line above them; a tap on a head sorts by it, highest first for a
// value, and a second tap goes back to most stars first. A tap opens the coach's card: nation by its name (WM-237; the row keeps
// the code so it stays on one line), birth year, his peak, then under a heading saying they are the legend's his developing and
// motivating as numbers and the formations his clone knows, each a tap that draws it on the pitch; the clone does not inherit the
// two values (WM-233). The card names him once, gives the values their scale and says the formations can be tapped; Choose opens
// page 151. While the pack loads, the Loading screen stands in. WM-233: opened from Home's decision after the user's manager
// retired (`next`), the page's head says he retired, the list holds only the coaches whose clone lives nowhere in the world
// (WM-14), on the career's seed and date, and Choose opens page 151 for the next.
import { useEffect, useMemo, useRef, useState } from 'react'

import { useNav } from '../app/screens.ts'
import { Icon } from '../components/Icon.tsx'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import { Pitch, type PitchSlot } from '../components/Pitch.tsx'
import { Terminal } from '../components/Terminal.tsx'
import { useWindow } from '../components/useWindow.ts'
import { header, story } from '../components/terminal.ts'
import { countryName } from '../i18n/countries.ts'
import type { Key } from '../i18n/en.ts'
import { cloneNameText } from '../i18n/names.ts'
import { withShown } from '../i18n/row-label.ts'
import { formatFixed, formatStamp, summerDayDate, t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { useLang } from '../stores/lang.ts'
import { useNames } from '../stores/names.ts'
import { useNextManager } from '../stores/next-manager.ts'
import { useSession } from '../stores/session.ts'
import type { CoachListView, CoachRowView, Slot } from '../worker/protocol.ts'
import { Loading } from './Loading.tsx'
import { phaseDate } from '../app/phase.ts'
import { STYLE_KEYS, StyleSteps } from '../components/StyleSteps.tsx'

/** A row's height in px (.coach-row), two lines at every size; only the rows near the viewport are drawn, so the page opens within P6's 200 ms. */
const ROW_PX = 64

type CoachSort = 'stars' | 'name' | 'developing' | 'motivating' | 'discipline' | 'reading'

const VALUE_KEYS = ['developing', 'motivating', 'discipline', 'reading'] as const

/** Case and accents folded, for the filter (runtime-design §10.1). */
export const fold = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export function Coach({ next = false }: { next?: boolean }) {
  const session = useSession()
  const picking = useNextManager()
  const career = useCareer((s) => s.career)
  const mode = useNames((s) => s.mode)
  const lang = useLang((s) => s.lang)
  const nav = useNav()
  const [filter, setFilter] = useState('')
  const [sort, setSort] = useState<CoachSort>('stars')
  const [open, setOpen] = useState<CoachRowView | null>(null)
  const coaches: CoachListView | null = next ? picking.coaches : session.coaches
  const load = next ? picking.load : session.loadCoaches
  useEffect(() => { void load() }, [load])
  const rows = useMemo(() => {
    const words = fold(filter).split(/\s+/).filter(Boolean)
    // in a career only the coaches the user may pick (WM-14, WM-233)
    const free = coaches?.free ? new Set(coaches.free) : null
    const all = (coaches?.coaches ?? []).filter((c) => !free || free.has(c.coachId))
    const filtered = !words.length ? all : all.filter((c) => {
      const hay = fold(`${c.knownAs} ${c.fullName} ${c.nationality} ${countryName(c.nationality)}`)
      return words.every((w) => hay.includes(w))
    })
    // most stars first is the order the view gives; a value's sort keeps the given order on ties
    if (sort === 'stars') return filtered
    const sorted = [...filtered]
    if (sort === 'name') return sorted.sort((a, b) => a.knownAs.localeCompare(b.knownAs))
    return sorted.sort((a, b) => b.legend[sort] - a.legend[sort])
  }, [coaches, filter, sort, lang])
  const [listRef, win] = useWindow(rows.length, ROW_PX)
  if (!coaches) return <Loading task="pack" />
  const retired = next && career?.manager?.retired ? cloneNameText(career.manager.name, mode) : null
  const date = next && career ? phaseDate(career) ?? summerDayDate(career.season, 1) : summerDayDate(1, 1)
  const head = next ? t('coach.next.title') : t('coach.title')
  // the head counts the coaches offered, those of no living clone and none retired at the season's end just passed (WM-233)
  const offered = coaches.free?.length ?? coaches.coaches.length
  const lines = next ? [...(retired ? story(t('decision.choose-coach.retired', { name: retired })) : []), ...story(t('coach.next.story', { count: offered }))] : story(t('coach.story'))
  const page = [header(150, formatStamp(date)), ...lines]
  const choose = (c: CoachRowView) => {
    setOpen(null)
    if (next) { void picking.choose(c.coachId); nav.push({ name: 'first-name', next: true }) }
    else { void session.chooseCoach(c.coachId); nav.push({ name: 'first-name' }) }
  }
  return (
    <ScreenFrame name="coach" title={head} onBack={nav.back}>
      <Terminal page={150} rows={page} />
      <label className="search-field mt-4">
        <Icon name="search" className="text-muted" />
        <input
          className="field" type="search" data-testid="input-coach-filter" aria-label={t('coach.filter')} placeholder={t('coach.filter')}
          value={filter} onChange={(e) => setFilter(e.target.value)}
        />
      </label>
      <div className="coach-cols coach-heads" data-testid="coach-heads">
        <button
          type="button" className={`coach-sort coach-sort-name t-label${sort === 'name' ? ' text-own' : ' text-muted'}`} data-testid="btn-coach-sort-name"
          aria-pressed={sort === 'name'} aria-label={withShown(t('coach.head.name'), t('coach.sort-name'))} onClick={() => setSort(sort === 'name' ? 'stars' : 'name')}
        >{t('coach.head.name')}</button>
        {VALUE_KEYS.map((k) => (
          <button
            key={k} type="button" className={`coach-sort t-label${sort === k ? ' text-own' : ' text-muted'}`} data-testid={`btn-coach-sort-${k}`}
            aria-pressed={sort === k} aria-label={withShown(t(`coach.head.${k}`), t('coach.sort', { what: t(`coach.card.${k}`) }))} onClick={() => setSort(sort === k ? 'stars' : k)}
          >{t(`coach.head.${k}`)}</button>
        ))}
      </div>
      <ul ref={listRef} className="rows m-0 list-none p-0" data-testid="list-coaches" data-count={rows.length} data-mode={next ? 'next' : 'new'} style={{ paddingTop: win.padTop, paddingBottom: win.padBottom }}>
        {rows.slice(win.from, win.to).map((c) => (
          <li key={c.coachId} className="box-border" style={{ height: ROW_PX }}>
            <button
              type="button" className="row-btn coach-row h-full" data-testid={`row-coach-${c.coachId}`} onClick={() => setOpen(c)}
              aria-label={t('coach.row.label', {
                name: c.knownAs, nation: `${c.nationality} (${countryName(c.nationality)})`, formation: c.formations[0],
                developing: formatFixed(c.legend.developing, 1), motivating: formatFixed(c.legend.motivating, 1),
                discipline: formatFixed(c.legend.discipline, 1), reading: formatFixed(c.legend.reading, 1),
              })}
            >
              <span className="coach-name min-w-0 truncate" data-testid="coach-name">{c.knownAs}</span>
              <span className="t-data text-muted" data-testid="coach-nation">{c.nationality}</span>
              <span className="t-data coach-formation" data-testid="coach-formation">{c.formations[0]}</span>
              {VALUE_KEYS.map((k) => (
                <span key={k} className="t-data coach-val" data-testid={`coach-val-${k}`} data-value={c.legend[k]}>{formatFixed(c.legend[k], 1)}</span>
              ))}
            </button>
          </li>
        ))}
      </ul>
      {rows.length === 0 && <p className="text-muted">{t('coach.none')}</p>}
      {open && <CoachCard coach={open} formationSlots={coaches.formationSlots} onClose={() => setOpen(null)} onChoose={() => choose(open)} />}
    </ScreenFrame>
  )
}

function CoachCard({ coach, formationSlots, onClose, onChoose }: { coach: CoachRowView; formationSlots: { formation: string; slots: string[] }[]; onClose(): void; onChoose(): void }) {
  const choose = useRef<HTMLButtonElement>(null)
  const [shown, setShown] = useState<string | null>(null)
  const pitch = useMemo<PitchSlot[]>(
    () => (formationSlots.find((f) => f.formation === shown)?.slots ?? []).map((slot, slotIndex) => ({ slotIndex, slot: slot as Slot, starter: null, problem: false })),
    [formationSlots, shown],
  )
  const formationButton = (f: string, testId: string, preferred: boolean) => (
    <button
      type="button" className={preferred ? 'btn chip chip-preferred t-data' : 'btn chip t-data'} data-testid={testId} aria-pressed={shown === f}
      aria-label={withShown(f, preferred ? t('coach.card.formation-open-preferred', { formation: f }) : t('coach.card.formation-open', { formation: f }))}
      onClick={() => setShown(shown === f ? null : f)}
    >{f}{preferred && <span className="text-muted" aria-hidden="true"> · {t('tactics.formation.preferred')}</span>}</button>
  )
  useEffect(() => {
    choose.current?.focus()
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    addEventListener('keydown', esc)
    return () => removeEventListener('keydown', esc)
  }, [onClose])
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="coach-card-name" className="sheet" data-testid="dialog-coach" onClick={(e) => e.stopPropagation()}>
        <h2 id="coach-card-name" className="t-heading m-0" data-testid="coach-card-name">{coach.knownAs}</h2>
        {coach.fullName !== coach.knownAs && <p className="m-0 text-muted" data-testid="coach-card-full-name">{coach.fullName}</p>}
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="t-label text-muted">{t('coach.card.nation')}</dt><dd className="m-0" data-testid="coach-card-nation" data-code={coach.nationality}>{countryName(coach.nationality)}</dd>
          <dt className="t-label text-muted">{t('coach.card.born')}</dt><dd className="t-data m-0">{coach.birthYear}</dd>
          {coach.careerYear !== null && <><dt className="t-label text-muted">{t('coach.card.peak')}</dt><dd className="t-data m-0" data-testid="coach-card-peak">{coach.careerYear}</dd></>}
        </dl>
        <h3 className="t-label m-0 mt-4 text-own" data-testid="coach-card-legend-head">{t('coach.card.legend')}</h3>
        <p className="t-data text-muted m-0 mt-1" data-testid="coach-card-legend-yours">{t('coach.card.legend-yours')}</p>
        <dl className="mt-1 grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-1" data-testid="coach-card-legend">
          {(['developing', 'motivating', 'discipline', 'reading'] as const).map((k) => (
            <div key={k} className="contents">
              <dt>{t(`coach.card.${k}`)}</dt>
              <dd className="t-data m-0" data-testid={`coach-card-${k}`} data-value={coach.legend[k]}>{formatFixed(coach.legend[k], 1)}</dd>
            </div>
          ))}
        </dl>
        <section className="mt-4" data-testid="coach-card-formations" aria-labelledby="coach-card-formations-head">
          <h4 id="coach-card-formations-head" className="t-label m-0 text-muted">{t('coach.card.formations-head')}</h4>
          <p className="m-0 mt-1 text-muted" data-testid="coach-card-formations-hint">{t('coach.card.formations-hint')}</p>
          <ul className="m-0 mt-2 flex list-none flex-wrap gap-2 p-0">
            {coach.formations.map((f, i) => (
              <li key={f} data-testid={i === 0 ? 'coach-card-preferred' : 'coach-card-formation'} data-formation={f}>
                {formationButton(f, i === 0 ? 'btn-formation-preferred' : `btn-formation-${f}`, i === 0)}
              </li>
            ))}
          </ul>
        </section>
        {shown && (
          <div className="mt-3" data-testid="coach-card-pitch">
            <h4 className="t-label m-0 mb-2 text-own" data-testid="coach-card-pitch-name">{shown}</h4>
            <Pitch slots={pitch} captain={null} formation={shown} label={t('coach.card.pitch', { formation: shown })} />
            <button type="button" className="btn mt-2" data-testid="btn-close-pitch" onClick={() => setShown(null)}>{t('app.back')}</button>
          </div>
        )}
        <h4 className="t-label m-0 mt-3 text-muted">{t('coach.card.style')}</h4>
        <dl className="mt-1 grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-1" data-testid="coach-card-style">
          {STYLE_KEYS.map((k) => (
            <div key={k} className="contents">
              <dt>{t(`tactics.slider.${k}` as Key)}</dt>
              <dd className="m-0"><StyleSteps id={k} level={coach.legend.style[k]} /></dd>
            </div>
          ))}
        </dl>
        {/* one row: Choose stays at the right edge with Back to its left; its accessible name names the coach */}
        <div className="sheet-foot mt-6 flex justify-end gap-3">
          <button type="button" className="btn shrink-0" data-testid="btn-close-card" onClick={onClose}>{t('app.back')}</button>
          <button ref={choose} type="button" className="btn btn-primary text-center" data-testid="btn-choose-coach" aria-label={withShown(t('coach.choose-this'), t('coach.choose', { name: coach.knownAs }))} onClick={onChoose}>{t('coach.choose-this')}</button>
        </div>
      </div>
    </div>
  )
}
