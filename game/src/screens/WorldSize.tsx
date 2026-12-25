// Page 145, the world's size (WM-248): after the DNA bank, before the coach. It lists the six sizes, 2, 3 or 4 leagues with their
// Liga Prima alone or with their Liga Secunda, from the most clubs to the fewest and, at equal clubs, the size with more leagues
// first, each with its clubs and what the game invents for it from the almanac in force: nothing when the almanac fills it, else
// its players, coaches and clubs. The suggested size, the largest the almanac fills alone, is tagged and selected at the opening,
// or the size in force when the player chose one before. Under the list, the regions of the leagues: each WM-124 area with the
// almanac's clubs in it, a row of the list with a box ticked when chosen; a size starts on its own regions and the player may
// change them, as many as the size has leagues. The foot names the selection beside Continue, which sets the size in the worker and
// opens page 150. The teletext says what the two divisions are.
import { useEffect, useState } from 'react'

import { useNav } from '../app/screens.ts'
import { Icon } from '../components/Icon.tsx'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import { Terminal } from '../components/Terminal.tsx'
import { facts, gap, header, story } from '../components/terminal.ts'
import type { Key } from '../i18n/en.ts'
import { formatCount, formatStamp, summerDayDate, t } from '../i18n/t.ts'
import { useSession } from '../stores/session.ts'
import type { WorldSizeRowView, WorldSizesView } from '../worker/protocol.ts'
import { Loading } from './Loading.tsx'

/** the list's order, the most clubs first and, at equal clubs, the size with more leagues first. */
const largestFirst = (a: WorldSizeRowView, b: WorldSizeRowView): number => b.clubs - a.clubs || b.leagues - a.leagues

/** A size of the list: its leagues and whether they keep their Liga Secunda; the regions are chosen apart. */
type Pick = { leagues: number; secunda: boolean; areas: number[] }
const keyOf = (s: { leagues: number; secunda: boolean }) => `${s.leagues}${s.secunda ? 's' : ''}`

/** "2 leagues, Liga Prima only". */
export const sizeName = (s: { leagues: number; secunda: boolean }): string =>
  t('size.row', { leagues: s.leagues, divisions: t(s.secunda ? 'size.divisions.both' : 'size.divisions.prima') })

/** What the game invents for a size: its players, coaches and clubs, each named when above 0, or null when nothing is invented. */
export function inventsText(row: WorldSizeRowView): string | null {
  const parts = [
    row.players.generated > 0 ? t('size.players', { count: row.players.generated, n: formatCount(row.players.generated) }) : '',
    row.coaches.generated > 0 ? t('size.coaches', { count: row.coaches.generated, n: formatCount(row.coaches.generated) }) : '',
    row.generatedClubs > 0 ? t('size.clubs-invented', { count: row.generatedClubs, n: formatCount(row.generatedClubs) }) : '',
  ].filter(Boolean)
  if (!parts.length) return null
  const what = parts.length === 1 ? parts[0] : t('simulate.and', { list: parts.slice(0, -1).join(', '), last: parts[parts.length - 1] })
  return t('size.invents', { what })
}

export function WorldSize() {
  const { sizes, loadSizes, chooseSize, previewSizes } = useSession()
  const nav = useNav()
  const [pick, setPick] = useState<Pick | null>(null)
  // the rows as the selected regions ask them, once the selection moved from the size in force
  const [preview, setPreview] = useState<WorldSizesView | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { void loadSizes() }, [loadSizes])
  // the selection opens on the size in force, the suggested one until the player chose another
  useEffect(() => { if (sizes && !pick) setPick({ leagues: sizes.chosen.areas.length, secunda: sizes.chosen.secunda, areas: [...sizes.chosen.areas] }) }, [sizes, pick])
  const full = !!pick && pick.areas.length === pick.leagues
  useEffect(() => {
    if (!pick || !full) return
    let live = true
    void previewSizes({ areas: pick.areas, secunda: pick.secunda }).then((v) => { if (live && v) setPreview(v) })
    return () => { live = false }
  }, [pick, full, previewSizes])
  if (!sizes || !pick) return <Loading task="pack" />
  const view = preview ?? sizes
  const choose = (r: WorldSizeRowView) => setPick({ leagues: r.leagues, secunda: r.secunda, areas: r.leagues === pick.leagues ? pick.areas : [...r.areas] })
  const toggle = (area: number) => {
    const has = pick.areas.includes(area)
    if (!has && pick.areas.length >= pick.leagues) return
    setPick({ ...pick, areas: (has ? pick.areas.filter((a) => a !== area) : [...pick.areas, area]).sort((a, b) => a - b) })
  }
  const goOn = async () => {
    if (busy || !full) return
    setBusy(true)
    const done = await chooseSize({ areas: pick.areas, secunda: pick.secunda })
    setBusy(false)
    if (done) nav.push({ name: 'coach' })
  }
  const storyKey: Key = view.areas.length === 2 ? 'size.story.2' : view.areas.length === 3 ? 'size.story.3' : 'size.story'
  const page = [header(145, formatStamp(summerDayDate(1, 1))), ...story(t(storyKey)), gap(),
    ...facts(t('size.fact.prima'), t('size.fact.prima-text'), 14),
    ...facts(t('size.fact.secunda'), t('size.fact.secunda-text'), 14)]
  const foot = (
    <>
      <p className="m-0 min-w-0 flex-1" data-testid="size-foot" data-size={keyOf(pick)} data-areas={pick.areas.join(',')}>{sizeName(pick)}</p>
      <button type="button" className="btn btn-primary" data-testid="btn-size-continue" disabled={busy || !full} onClick={() => void goOn()}>{t('size.continue')}</button>
    </>
  )
  return (
    <ScreenFrame name="world-size" title={t('size.title')} onBack={nav.back} foot={foot}>
      <Terminal page={145} rows={page} />
      <ul className="rows m-0 mt-4 list-none p-0" data-testid="list-sizes">
        {[...view.sizes].sort(largestFirst).map((r) => {
          const on = keyOf(r) === keyOf(pick)
          const invents = inventsText(r)
          return (
            <li key={keyOf(r)}>
              <button
                type="button" className="row-btn size-row" data-testid={`row-size-${keyOf(r)}`} data-alone={r.alone} aria-pressed={on}
                aria-label={t('size.choose', { size: sizeName(r) })} onClick={() => choose(r)}
              >
                <span className="min-w-0 size-name" data-testid="size-name">{sizeName(r)}</span>
                {keyOf(r) === keyOf({ leagues: view.suggested.areas.length, secunda: view.suggested.secunda }) && (
                  <span className="tag t-label size-tag" data-testid="size-suggested">{t('size.suggested')}</span>
                )}
                <span className="t-data text-muted size-clubs">{t('size.clubs', { clubs: r.clubs })}</span>
                {invents !== null && <span className="text-muted size-wide" data-testid="size-invents">{invents}</span>}
              </button>
            </li>
          )
        })}
      </ul>
      <section className="mt-4" data-testid="size-regions" aria-labelledby="size-regions-head">
        <h2 id="size-regions-head" className="t-label m-0 text-muted">{t('size.leagues')}</h2>
        <ul className="rows m-0 mt-2 list-none p-0" data-testid="size-region-list">
          {view.areas.map((a) => {
            const on = pick.areas.includes(a.area)
            return (
              <li key={a.area}>
                <button type="button" className="row-btn size-region" data-testid={`btn-region-${a.area}`} aria-pressed={on} onClick={() => toggle(a.area)}>
                  <span className="region-box" aria-hidden="true">{on && <span className="region-tick" data-testid="region-tick"><Icon name="tick" size={16} /></span>}</span>
                  <span className="size-region-name wrap-anywhere" data-testid="size-region-name">{a.name ?? t(`league.${a.area}` as Key)}</span>
                  <span className="t-data text-muted size-region-clubs" data-testid="size-region-clubs">{t('size.area-clubs', { count: a.clubs, clubs: a.clubs })}</span>
                </button>
              </li>
            )
          })}
        </ul>
        {!full && <p className="m-0 mt-2 text-danger" role="status" data-testid="size-regions-hint">{t('size.leagues-hint', { count: pick.leagues })}</p>}
      </section>
    </ScreenFrame>
  )
}
