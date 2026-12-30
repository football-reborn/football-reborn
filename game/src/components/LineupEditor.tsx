// LineupEditor: the people of the user's lineup, on Squad, in one list: the starters in slot order, each on the shirt of his fit
// there (WM-19, WM-193), the bench of seven (WM-180), the stands, Unavailable (injured or suspended for the next match, WM-179,
// shown only with somebody in it), the academy (WM-39, WM-86, DEC-97), the clones joining (WM-245, WM-253) and those lent out, the
// last two read-only. The pitch of the formation Tactics holds stands beside the list on the tablet's landscape width, above it on
// a phone.
//
// A tap selects a clone; a tap on another clone or on a slot swaps the two, saved at once; the selected one tapped again is let go.
// An unavailable clone selects and swaps nothing, unless he is in the eleven or on the bench. Each row ends in a button that opens
// the clone's card.
//
// Auto-pick's key opens AutoPickSheet, with Best and Rotation (WM-24, WM-75). Below the list, the captains (WM-194) and the
// set-piece takers (WM-173), ordered lists of three. The engine keeps all of it full (WM-24).
//
// WM-257: the user may leave the lineup, and apart from it the captains and takers, to his manager. While they are his, the told
// line stands at their head and a tap that would change them asks to take them back (TakeBack); the card keys still open cards.
//
// The rows are PlayerTable's: the five values on one line, never an aggregate (P3), the condition in its last cell; an injury, a
// red card with the matches owed, a sale's or a loan's mark on the line under the name. Each section has its head, at the top while
// the section scrolls: labels for the starters, the bench and the clones joining, keys that order the stands, Unavailable and the
// academy alike.
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useShallow } from 'zustand/react/shallow'

import { AutoPickSheet } from './AutoPickSheet.tsx'
import { CardGlyph } from './CardGlyph.tsx'
import { DelegateLine, TakeBack } from './Delegation.tsx'
import { useStaged } from './staged.ts'
import { useCard } from '../app/screens.ts'
import { lineupOpen } from '../app/offer.ts'
import { cloneNameText } from '../i18n/names.ts'
import { cloneRowLabel, withShown } from '../i18n/row-label.ts'
import { useClubName } from './club-name.ts'
import { contractEnd, formatFixed, formatMoney, loanEnd, positionCode, t } from '../i18n/t.ts'
import { seasonK } from './wage.ts'
import { useCareer } from '../stores/career.ts'
import { useNames } from '../stores/names.ts'
import { lineupOf, useTactics } from '../stores/tactics.ts'
import type { CloneNameView, CloneRowView, DelegationPart, Level, TakerKind } from '../worker/protocol.ts'
import { CloneName } from './CloneName.tsx'
import { ConditionBar } from './ConditionBar.tsx'
import { ErrorPanel } from './ErrorPanel.tsx'
import { Icon } from './Icon.tsx'
import { InjuryTag } from './InjuryTag.tsx'
import { lineWithKeys } from './NameKey.tsx'
import { Pitch, ShirtKey, pitchSlots } from './Pitch.tsx'
import { ProblemLine } from './ProblemLine.tsx'
import { TableCells, TableHead, type TableMode } from './PlayerTable.tsx'
import { DEFAULT_SORT, nextSort, sortRows, type TableSort, type TableSortKey } from './player-table.ts'
import { RoleShirt, roleLabel, shownLevel } from './RoleShirt.tsx'
import { SaleMark } from './SaleMark.tsx'
import { SetPieces } from './SetPieces.tsx'
import { SlotSheet, type SheetRow } from './SlotSheet.tsx'
import { SuspendedTag } from './SuspendedTag.tsx'
import { swapAnchorId, useStillRow } from './useStillRow.ts'

/** the history entry the open Auto-pick sheet adds, so the system Back closes it. */
const AUTO_STATE = 'fr-auto-pick'
/** the device keeps which figures the four lists show, ratings or contract. */
const VIEW_KEY = 'fr-squad-view'
const readListMode = (): TableMode => {
  try {
    return globalThis.localStorage?.getItem(VIEW_KEY) === 'contract' ? 'contract' : 'ratings'
  } catch {
    return 'ratings'
  }
}
const writeListMode = (mode: TableMode): void => {
  try {
    globalThis.localStorage?.setItem(VIEW_KEY, mode)
  } catch { /* storage refused */ }
}

/** writes the Squad lists' view (`fr-squad-view`) so All contracts opens the lists on contracts. */
export const writeSquadView = (mode: TableMode): void => writeListMode(mode)

type Section = 'starter' | 'bench' | 'stands' | 'unavailable' | 'academy' | 'arrivals' | 'loaned'
const SECTIONS: readonly Section[] = ['starter', 'bench', 'stands', 'academy', 'unavailable', 'arrivals', 'loaned']
/** The sections whose head orders their rows, and those not shown with no clone in them. */
const SORTED: ReadonlySet<Section> = new Set(['stands', 'unavailable', 'academy'])
const HIDDEN_EMPTY: ReadonlySet<Section> = new Set(['unavailable', 'academy', 'arrivals', 'loaned'])
/** WM-257: whether the user's manager chooses `part`, as the lineup on screen holds it. */
const delegated = (part: DelegationPart) => useTactics.getState().view?.delegation[part] ?? false
/** the selectable sections whose rows name their level for a selected starter's slot; it stands at the end of the name's line. */
const FIT_SECTIONS: ReadonlySet<Section> = new Set(['starter', 'bench', 'stands', 'academy'])
/** a clone who cannot play the next match, injured or suspended for it (WM-179). */
const unavailable = (r: CloneRowView) => r.injuredFor > 0 || r.suspendedFor > 0

interface PickRow {
  /** The clone's row of the club, read with the lineup: the table's cells. */
  row: CloneRowView
  place: string
  /** a clone under a youth agreement (WM-86), marked Academy; he takes a place as any other (WM-39, DEC-97). */
  academy?: boolean
  /** WM-95: a clone on the user's transfer list, marked Listed. */
  listed?: boolean
  /** a clone on the user's loan list, marked For loan. */
  loanListed?: boolean
  /** WM-245: the window a clone sold outside one leaves in, or a clone bought outside one joins in. */
  leaves?: 'summer' | 'winter'
  joins?: 'summer' | 'winter'
  /** a clone who moved this season leaves or joins next season. */
  next?: true
  /** WM-253: the move is a pre-contract's, with no fee (WM-99's least fee is 1). */
  free?: boolean
  /** the borrower and the borrower's share of his wage, for a clone the user's club has lent out. */
  loanedTo?: number
  share?: number
  /** The shirt of the slot a starter stands in. */
  fit?: { level: Level; learned: Level | null }
}

const Row = memo(function Row({ r, section, selected, slotFit, listMode, onTap, onCard }: {
  r: PickRow; section: Section; selected: boolean; slotFit: { level: Level; learned: Level | null } | null; listMode: TableMode
  onTap: (cloneId: number) => void; onCard: (cloneId: number) => void
}) {
  const mode = useNames((s) => s.mode)
  const clubName = useClubName()
  const season = useCareer((s) => s.career?.season ?? 1)
  const { row } = r
  const name = cloneNameText(row.name, mode)
  // the level word's colour, clamped to the four bands
  const slotLv = slotFit ? Math.min(4, Math.max(1, shownLevel(slotFit.level, slotFit.learned))) : null
  const ownLv = r.fit ? Math.min(4, Math.max(1, shownLevel(r.fit.level, r.fit.learned))) : null
  // a suspended clone out of the eleven and the bench cannot be placed; the tap reaches `onTap`, which says why. He and the injured
  // out of the eleven and the bench are the Unavailable section
  const refused = row.suspendedFor > 0 && section === 'unavailable'
  const borrowed = r.loanedTo === undefined && typeof row.loanOwnerId === 'number'
  const fitWord = slotFit ? roleLabel(slotFit.level, slotFit.learned)
    : section === 'starter' && r.fit ? roleLabel(r.fit.level, r.fit.learned) : null
  const marks = [
    row.injuredFor > 0 && t('injury.out', { count: row.injuredFor }),
    row.suspendedFor > 0 && t('suspension.out', { count: row.suspendedFor }),
    r.academy && section !== 'academy' && t('squad.academy'),
    r.listed && (row.askingK === null ? t('squad.listed') : t('squad.listed-asking', { sale: t('squad.listed'), price: formatMoney(row.askingK) })),
    r.loanListed && t('squad.loan-listed'),
    row.notForSale && r.loanedTo === undefined && r.joins === undefined && t('squad.not-for-sale'),
    r.loanedTo === undefined && typeof row.loanOwnerId === 'number' && t('lineup.on-loan', { club: clubName(row.loanOwnerId) }),
    r.leaves && t(r.next ? 'lineup.leaves.next' : r.free ? 'lineup.leaves.free' : `lineup.leaves.${r.leaves}`),
    r.joins && t(r.next ? 'lineup.joins.next' : r.free ? 'lineup.joins.free' : `lineup.joins.${r.joins}`),
    r.loanedTo !== undefined && t('lineup.loaned-out', { club: clubName(r.loanedTo), share: r.share ?? 0 }),
  ]
  const label = cloneRowLabel({
    names: [name], shirt: row.shirt, position: r.fit ? positionCode(r.place) : positionCode(row.mainPosition), age: row.age,
    categories: listMode === 'ratings' ? row.categories.map((c) => ({ category: c.category, value: formatFixed(c.stars, 1) })) : undefined,
    contract: listMode === 'contract' ? [
      { label: t('lineup.col.value'), value: formatMoney(row.marketValueK) },
      { label: t('lineup.col.wage'), value: row.wageK === null ? '—' : formatMoney(seasonK(row.wageK)) },
      { label: t('lineup.col.until'), value: row.contractEnd === null ? '—' : borrowed ? loanEnd(season) : contractEnd(row.contractEnd, season) },
    ] : undefined,
    condition: listMode === 'ratings' ? row.condition : undefined, fit: fitWord, marks,
  })
  return (
    <li className="dt-row pick-row" data-section={section}>
      <button
        type="button" className={`row-btn dt-cells pick-select${listMode === 'contract' ? ' dt-contract' : ''}`} data-testid={`pick-${row.cloneId}`} data-clone={row.cloneId} data-role={row.role} data-main={row.mainPosition} data-shirt={row.shirt ?? undefined} aria-pressed={selected}
        data-academy={r.academy ? 'true' : undefined} data-age={row.age} disabled={section === 'arrivals' || section === 'loaned' || (section === 'unavailable' && row.injuredFor > 0)}
        aria-disabled={refused || undefined} data-suspended={row.suspendedFor > 0 ? row.suspendedFor : undefined}
        aria-label={label} onClick={() => onTap(row.cloneId)}
      >
        <TableCells
          row={row}
          mode={listMode}
          borrowed={borrowed}
          position={r.fit && <><RoleShirt level={r.fit.level} learned={r.fit.learned} size={16} placed /><span className="pick-place">{positionCode(r.place)}</span></>}
          name={<>
            <span className="shirt t-data">{row.shirt ?? ''}</span>
            <span className="dt-dna pick-name font-semibold"><CloneName name={row.name} /></span>
          </>}
          cell={<ConditionBar value={row.condition} />} cellKey="condition"
          fit={slotFit
            ? <span className={`pick-fit t-note fit-word-${slotLv}`} data-testid="row-fit" data-level={slotLv}>
                <RoleShirt level={slotFit.level} learned={slotFit.learned} size={16} placed />
                {roleLabel(slotFit.level, slotFit.learned)}
              </span>
            : section === 'starter' && r.fit
              ? <span className={`pick-fit t-note fit-word-${ownLv}`} data-testid="row-own-fit" data-level={ownLv}>{roleLabel(r.fit.level, r.fit.learned)}</span>
              : undefined}
          marks={[
            row.injuredFor > 0 && <InjuryTag matchdays={row.injuredFor} plain />,
            row.suspendedFor > 0 && <SuspendedTag matches={row.suspendedFor} plain />,
            r.academy && section !== 'academy' && <span data-testid="academy-tag">{t('squad.academy')}</span>,
            r.listed && <SaleMark askingK={row.askingK} markId="listed-mark" wordId="listed-tag" priceId="listed-asking" />,
            r.loanListed && <span className="text-accent" data-testid="loan-listed-tag">{t('squad.loan-listed')}</span>,
            row.notForSale && r.loanedTo === undefined && r.joins === undefined && <span className="text-muted" data-testid="not-for-sale-tag">{t('squad.not-for-sale')}</span>,
            r.loanedTo === undefined && typeof row.loanOwnerId === 'number' && (
              <span className="text-accent" data-testid="on-loan-tag" data-owner={row.loanOwnerId}>{t('lineup.on-loan', { club: clubName(row.loanOwnerId) })}</span>
            ),
            r.leaves && <span className="text-accent" data-testid="leaves-tag" data-window={r.leaves} data-free={r.free ? 'true' : undefined} data-next={r.next ? 'true' : undefined}>{t(r.next ? 'lineup.leaves.next' : r.free ? 'lineup.leaves.free' : `lineup.leaves.${r.leaves}`)}</span>,
            r.joins && <span className="text-accent" data-testid="joins-tag" data-window={r.joins} data-free={r.free ? 'true' : undefined} data-next={r.next ? 'true' : undefined}>{t(r.next ? 'lineup.joins.next' : r.free ? 'lineup.joins.free' : `lineup.joins.${r.joins}`)}</span>,
            r.loanedTo !== undefined && (
              <span className="text-accent" data-testid="loaned-out-tag" data-borrower={r.loanedTo} data-share={r.share}>
                {t('lineup.loaned-out', { club: clubName(r.loanedTo), share: r.share ?? 0 })}
              </span>
            ),
          ]}
        />
      </button>
      <button
        type="button" className="pick-card" data-testid={`open-card-${row.cloneId}`} aria-label={t('squad.open', { name })} onClick={() => onCard(row.cloneId)}
      >
        <CardGlyph />
      </button>
    </li>
  )
})

/** `pitchHead`: a line over the pitch: the user's manager. */
export function LineupEditor({ pitchHead }: { pitchHead?: ReactNode } = {}) {
  const version = useCareer((s) => s.career?.version ?? 0)
  const closed = !lineupOpen(useCareer((s) => s.career?.phase))
  const mode = useNames((s) => s.mode)
  const openCard = useCard((s) => s.open)
  const st = useTactics(useShallow((s) => ({
    view: s.view, rows: s.rows, departures: s.departures, arrivals: s.arrivals, loansOut: s.loansOut, candidates: s.candidates, at: s.at, error: s.error, busy: s.busy, open: s.open, swap: s.swap, setCaptains: s.setCaptains, autoPick: s.autoPick, setTakers: s.setTakers,
  })))
  const { view, rows, departures, arrivals, loansOut, candidates, open, swap, setTakers, setCaptains, autoPick } = st
  // P6: the pitch draws at once; the rows of the list and the set pieces a task later
  const full = useStaged(view !== null)
  useEffect(() => { void open(version) }, [open, version])
  // an old save may hold no eleven yet: Auto-pick fills it once (WM-24, always full)
  const noEleven = view !== null && !view.formation && !view.draft
  useEffect(() => { if (noEleven && !closed) void autoPick(false) }, [noEleven, closed, autoPick])
  const lineup = view ? lineupOf(view) : null
  const slots = useMemo(() => (view && lineup ? pitchSlots(view) : []), [view, lineup])
  const [sel, setSel] = useState<number | null>(null)
  // Auto-pick's sheet, open from the key under the pitch; opening it adds a history entry, so Back closes it
  const [auto, setAuto] = useState(false)
  const openAuto = useCallback(() => {
    try { history.pushState({ [AUTO_STATE]: true }, '') } catch { /* no history: Cancel and a tap outside still close it */ }
    setAuto(true)
  }, [])
  const closeAuto = useCallback(() => {
    const state: unknown = history.state
    if (state && typeof state === 'object' && AUTO_STATE in state) history.back()   // the popstate below closes it
    else setAuto(false)
  }, [])
  useEffect(() => {
    if (!auto) return
    const onPop = () => setAuto(false)
    addEventListener('popstate', onPop)
    return () => removeEventListener('popstate', onPop)
  }, [auto])
  // the season's end closes an open Auto-pick sheet
  useEffect(() => { if (closed && auto) closeAuto() }, [closed, auto, closeAuto])
  // the part whose take-back question is open; a control of a part the manager chooses opens it instead of acting
  const [asking, setAsking] = useState<DelegationPart | null>(null)
  const pickAuto = useCallback((rotation: boolean) => {
    if (delegated('lineup')) return setAsking('lineup')   // the sheet stays open under the question, its switch in view
    closeAuto()
    void autoPick(rotation)
  }, [closeAuto, autoPick])
  // the order of the stands and the academy, the table's: by position first, a tap on a head sorts, a second the other way
  const [order, setOrder] = useState<TableSort>(DEFAULT_SORT)
  const onSort = useCallback((key: TableSortKey) => setOrder((o) => nextSort(o, key)), [])
  // Ratings or Contract in the four lists, read once from the device and kept there as it changes
  const [listMode, setListMode] = useState<TableMode>(readListMode)
  const chooseListMode = useCallback((next: TableMode) => {
    if (next === listMode) return
    setListMode(next)
    setOrder(DEFAULT_SORT)
    writeListMode(next)
  }, [listMode])
  const selRef = useRef<number | null>(null)
  const select = (id: number | null) => { selRef.current = id; setSel(id) }
  // a row of the list tapped keeps its place on the screen through the tap's redraws; a tap on the pitch sets no anchor
  const { hold } = useStillRow()
  // the reason the last tap was refused, shown in the hint line until the next tap. His id, name and matches, so the hint names him
  // with a key to his card.
  const [refused, setRefused] = useState<{ cloneId: number; name: CloneNameView; matches: number } | null>(null)
  // the season's end lets go of any selection or refusal
  useEffect(() => {
    if (!closed) return
    selRef.current = null
    setSel(null)
    setRefused(null)
  }, [closed])
  const tap = useCallback((cloneId: number, onPitch = false) => {
    if (closed) return
    if (delegated('lineup')) {
      if (!onPitch) hold(cloneId)
      select(null)
      return setAsking('lineup')
    }
    const held = selRef.current
    const { view: l, rows: all } = useTactics.getState()
    const placed = (id: number) => !!l && (l.starters.some((s) => s.cloneId === id) || l.bench.some((b) => b.row.cloneId === id))
    const out = all.find((r) => r.cloneId === cloneId)
    if (out && out.suspendedFor > 0 && !placed(cloneId)) {
      if (!onPitch) hold(cloneId)
      return setRefused({ cloneId, name: out.name, matches: out.suspendedFor })
    }
    const swapping = held !== null && held !== cloneId && (placed(held) || placed(cloneId))
    if (!onPitch) hold(swapping && held !== null ? swapAnchorId(cloneId, held) : cloneId)
    setRefused(null)
    if (held === null) return select(cloneId)
    if (held === cloneId) return select(null)
    if (!placed(held) && !placed(cloneId)) return select(cloneId)   // two clones in the stands: the selection moves
    select(null)
    void swap(held, cloneId)
  }, [closed, swap, hold])
  const onSlot = useCallback((i: number) => {
    const id = useTactics.getState().view?.starters.find((s) => s.slotIndex === i)?.cloneId
    if (id !== undefined) tap(id, true)
  }, [tap])
  const sections = useMemo(() => {
    if (!view) return null
    // a starter's and a bench clone's row from the club's rows, read with the lineup; a starter whose row is not read yet (Tactics
    // read the lineup ahead, without the rows) is drawn when the rows come, the pitch showing him at once
    const rowOf = new Map(rows.map((r) => [r.cloneId, r]))
    const leaving = new Map(departures.map((d) => [d.cloneId, d]))
    const leavingOf = (id: number): Pick<PickRow, 'leaves' | 'next'> => {
      const d = leaving.get(id)
      return { leaves: d?.window, next: d?.nextSeason ? true : undefined }
    }
    const onFree = new Set(departures.filter((d) => d.feeK === 0).map((d) => d.cloneId))   // a pre-contract's departure
    const free = (id: number) => onFree.has(id) || undefined
    // a clone already in the club's rows (a loanee bought for next season) carries the arrival's mark on his own row
    const arriving = new Map(arrivals.map((a) => [a.row.cloneId, a]))
    const arrivalOf = (id: number): Pick<PickRow, 'joins' | 'next'> => {
      const a = arriving.get(id)
      return a ? { joins: a.window, next: a.nextSeason ? true : undefined } : {}
    }
    const starters: PickRow[] = [...view.starters].sort((a, b) => a.slotIndex - b.slotIndex).flatMap((s) => {
      const row = rowOf.get(s.cloneId)
      return row ? [{ row, place: s.slot, fit: { level: s.level, learned: s.learned }, academy: row.academy || undefined, listed: row.listed || undefined, loanListed: row.loanListed || undefined, ...leavingOf(s.cloneId), ...arrivalOf(s.cloneId), free: free(s.cloneId) }] : []
    })
    const bench: PickRow[] = view.bench.map(({ row }) => {
      const own = rowOf.get(row.cloneId) ?? row
      return { row: own, place: row.mainPosition, academy: row.academy || undefined, listed: own.listed || undefined, loanListed: own.loanListed || undefined, ...leavingOf(row.cloneId), ...arrivalOf(row.cloneId), free: free(row.cloneId) }
    })
    const held = new Set([...view.starters.map((s) => s.cloneId), ...view.bench.map((b) => b.row.cloneId)])
    const pick = (r: CloneRowView): PickRow => ({ row: r, place: r.mainPosition, academy: r.academy, listed: r.listed || undefined, loanListed: r.loanListed || undefined, ...leavingOf(r.cloneId), ...arrivalOf(r.cloneId), free: free(r.cloneId) })
    const out = sortRows(rows.filter((r) => !held.has(r.cloneId)), order, mode)
    // the clones joining keep the order the engine gives them, with no shirt until they arrive; a clone already in the club's rows
    // (a loanee bought) is not listed among them, his own row carrying the mark. WM-245: a pre-contract's arrival is free (no fee,
    // from a club); a pending signing (no club) is tagged by its window as a purchase is
    const joining = arrivals.filter((a) => !rowOf.has(a.row.cloneId)).map((a): PickRow => ({ row: { ...a.row, shirt: null }, place: a.row.mainPosition, academy: a.row.academy, joins: a.window, free: (a.feeK === 0 && a.clubId !== null) || undefined, next: a.nextSeason ? true : undefined }))
    // the clones lent out keep the order the engine gives them, with no shirt, and take no place
    const loaned = loansOut.map((l): PickRow => ({ row: { ...l.row, shirt: null }, place: l.row.mainPosition, loanedTo: l.borrowerId, share: l.share }))
    const fit = out.filter((r) => !unavailable(r))
    return {
      starter: starters, bench, stands: fit.filter((r) => !r.academy).map(pick), unavailable: out.filter(unavailable).map(pick),
      academy: fit.filter((r) => r.academy).map(pick), arrivals: joining, loaned,
    }
  }, [view, rows, departures, arrivals, loansOut, order, mode])
  // a selected starter's slot; every other selectable row names its level for it from the slot's candidates
  const fitCandidates = useMemo(() => {
    if (sel === null || !view?.formation) return null
    const starter = view.starters.find((s) => s.cloneId === sel)
    return starter ? candidates.get(`${view.formation}/${starter.slotIndex}`)?.candidates ?? null : null
  }, [sel, view, candidates])
  const slotFitOf = useCallback((cloneId: number): { level: Level; learned: Level | null } | null => {
    if (!fitCandidates || cloneId === sel) return null
    const c = fitCandidates.find((x) => x.row.cloneId === cloneId)
    return c ? { level: c.level, learned: c.learned } : null
  }, [fitCandidates, sel])
  const nameOf = useCallback((cloneId: number): CloneNameView | null =>
    view?.starters.find((s) => s.cloneId === cloneId)?.name ?? view?.bench.find((b) => b.row.cloneId === cloneId)?.row.name
    ?? view?.left.find((l) => l.cloneId === cloneId)?.name ?? rows.find((r) => r.cloneId === cloneId)?.name ?? null, [view, rows])
  // the lists' sheet: the place of a list it picks for; the captains' rows are the eleven, the takers' every clone of the club
  const [listSheet, setListSheet] = useState<{ kind: TakerKind | 'captain'; index: number } | null>(null)
  const captains = useMemo(() => (view?.captains ?? []).flatMap((cloneId) => { const name = nameOf(cloneId); return name ? [{ cloneId, name }] : [] }), [view, nameOf])
  const listIds = !listSheet || !view ? [] : listSheet.kind === 'captain' ? view.captains : view.takers.find((l) => l.kind === listSheet.kind)?.clones.map((c) => c.cloneId) ?? []
  const pickInList = (cloneId: number) => {
    if (!listSheet) return
    const ids = [...listIds]
    const from = ids.indexOf(cloneId)
    if (from >= 0) [ids[from], ids[listSheet.index]] = [ids[listSheet.index], ids[from]]   // listed already: the two swap places
    else ids[listSheet.index] = cloneId
    setListSheet(null)
    if (listSheet.kind === 'captain') void setCaptains(ids)
    else void setTakers(listSheet.kind, ids, new Map(rows.map((r) => [r.cloneId, r.name])))
  }
  const byId = useMemo(() => new Map(rows.map((r) => [r.cloneId, r])), [rows])
  const listRows: SheetRow[] = useMemo(() => {
    if (!listSheet || !view) return []
    const pool: CloneRowView[] = listSheet.kind === 'captain'
      ? [...view.starters].sort((a, b) => a.slotIndex - b.slotIndex).flatMap((s) => { const r = byId.get(s.cloneId); return r ? [r] : [] })
      : rows
    return pool.map((row) => ({ row }))
  }, [listSheet, view, rows, byId])
  const headExtra = [{ key: 'condition', label: t('lineup.col.condition'), cell: true }]
  const listPlace = (kind: TakerKind | 'captain', n: number) => (kind === 'captain' ? t('tactics.captain-place', { n }) : t('tactics.taker-place', { n }))
  // at the season's end only the clones who left are named: their places are filled when the new season starts (WM-24)
  const problems = (view?.problems ?? []).filter((p) => !closed || p.code === 'not-in-club' || (p.code === 'bench' && p.reason === 'not-in-club'))
  return (
    <section className="flex flex-col gap-4" aria-label={t('lineup.title')} data-testid="lineup" data-ready={view?.formation ? 'true' : 'false'} data-busy={st.busy > 0}>
      <ErrorPanel error={st.error} />
      {view && lineup && sections && (
        <>
          {!closed && view.draft && <p className="m-0 t-label text-warning" data-testid="tactics-unsaved">{t('tactics.unsaved')}</p>}
          {problems.length > 0 && (
            <ul className="panel panel-need m-0 list-none" data-testid="tactics-problems">
              {problems.map((p, i) => <li key={i} data-code={p.code}><ProblemLine p={p} nameOf={nameOf} /></li>)}
            </ul>
          )}
          <div className={pitchHead ? 'lineup-grid lineup-grid-headed' : 'lineup-grid'}>
            <DelegateLine part="lineup" />
            <div className="lineup-list dt-list dt-x1" data-testid="lineup-list" data-current={st.at === version}>
              <p className={`m-0 t-note ${refused && !closed ? 'suspension-hint' : 'text-muted'}`} data-testid="swap-hint" data-refused={refused && !closed ? 'true' : 'false'} role="status">
                {closed
                  ? t('lineup.closed')
                  : refused
                    ? lineWithKeys((name) => t('lineup.suspended-tap', { name, count: refused.matches }), [{ cloneId: refused.cloneId, name: refused.name }])
                    : t(view.delegation.lineup ? 'lineup.swap-hint-delegated' : 'lineup.swap-hint')}
              </p>
              {SECTIONS.map((section) => {
                const all = sections[section]
                if (HIDDEN_EMPTY.has(section) && all.length === 0) return null
                const list = full ? all : []
                const sorted = SORTED.has(section)
                return (
                  <section key={section} aria-label={`${t(`lineup.section.${section}`)} ${section === 'starter' ? view.starters.length : all.length}`} data-testid={`section-${section}`}>
                    <h2 className="pick-head t-label">{t(`lineup.section.${section}`)} <span className="text-muted">{section === 'starter' ? view.starters.length : all.length}</span></h2>
                    <TableHead sort={sorted ? order : null} onSort={sorted ? onSort : undefined} action="card" testId={`lineup-head-${section}`} extra={listMode === 'ratings' ? headExtra : undefined} mode={listMode} shirt />
                    <ul className="rows m-0 list-none p-0" data-sort={sorted ? order.key : undefined}>
                      {list.map((r) => <Row key={r.row.cloneId} r={r} section={section} selected={sel === r.row.cloneId} slotFit={FIT_SECTIONS.has(section) ? slotFitOf(r.row.cloneId) : null} listMode={listMode} onTap={tap} onCard={openCard} />)}
                    </ul>
                  </section>
                )
              })}
            </div>
            <div className="lineup-pitch">
              {pitchHead}
              <Pitch
                slots={slots} captain={view.captains[0] ?? null} formation={lineup.formation} onOpen={onSlot} selected={sel} turn
                label={t('tactics.pitch', { formation: lineup.formation })}
              />
              <div className="auto-row">
                <button type="button" className="btn auto-open" data-testid="btn-auto-open" aria-haspopup="dialog" aria-expanded={auto} disabled={closed} onClick={openAuto}>
                  {t('tactics.auto-pick')}
                </button>
                <button
                  type="button" data-testid="btn-view-switch" data-view={listMode} className="btn btn-back t-label inline-flex items-center gap-2 view-switch"
                  aria-label={withShown(t(listMode === 'ratings' ? 'lineup.view.ratings' : 'lineup.view.contract'), t(listMode === 'ratings' ? 'lineup.view.ratings-label' : 'lineup.view.contract-label'))}
                  onClick={() => chooseListMode(listMode === 'ratings' ? 'contract' : 'ratings')}
                >
                  <Icon name="switch" size={16} />
                  {t(listMode === 'ratings' ? 'lineup.view.ratings' : 'lineup.view.contract')}
                </button>
              </div>
              <ShirtKey />
            </div>
          </div>
          {full && <SetPieces
            captains={captains} lists={view.takers} disabled={closed}
            onCaptain={(index) => (delegated('captains') ? setAsking('captains') : setListSheet({ kind: 'captain', index }))}
            onOpen={(kind, index) => (delegated('captains') ? setAsking('captains') : setListSheet({ kind, index }))}
          />}
        </>
      )}
      {auto && <AutoPickSheet onPick={pickAuto} onClose={closeAuto} />}
      {asking && <TakeBack part={asking} onClose={() => setAsking(null)} />}
      {listSheet && view && (
        <SlotSheet
          place={listPlace(listSheet.kind, listSheet.index + 1)} rows={listRows} current={listIds[listSheet.index] ?? null}
          placeOf={(id) => { const i = listIds.indexOf(id); return i >= 0 ? listPlace(listSheet.kind, i + 1) : null }}
          title={listSheet.kind === 'captain'
            ? t('tactics.captain-title', { n: listSheet.index + 1 })
            : t('tactics.taker-title', { list: t(`tactics.taker.${listSheet.kind}` as const), n: listSheet.index + 1 })}
          onPick={pickInList} onClose={() => setListSheet(null)}
        />
      )}
    </section>
  )
}
