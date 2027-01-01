// SeasonYouthDraft (WM-37, WM-38): the youth draft's board, opened from the youth-pick item of the Home's decisions block. The
// prospects of the user's league as one table (DraftList): each row leads with the DNA's name in both modes of the switch, then the
// clone's name, the position, the age and the five categories in current stars (DEC-64, DEC-88: no range). On the user's turn Pick
// drafts the prospect and Auto-pick lets the engine choose; the AI clubs' picks run until the user's next turn, and when the draft
// is over the board returns to the Home. Back returns to the Home at any time. A row of keys over the table lists one role at a
// time, each key with its count of prospects; the table keeps its sort, and Auto-pick still chooses from every role.
import { useCallback, useEffect, useMemo, useState } from 'react'

import { request } from '../app/engine.ts'
import { useCard, useNav } from '../app/screens.ts'
import { DraftList } from '../components/DraftList.tsx'
import { ErrorPanel } from '../components/ErrorPanel.tsx'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import type { Key } from '../i18n/en.ts'
import { ReadAs } from '../components/PositionCode.tsx'
import { t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { firstDesc, type DraftSort, type DraftSortKey } from '../stores/draft.ts'
import { roleOf, useYouthRole } from '../stores/youth-draft.ts'
import type { CloneId, CloneRowView, Role, YouthDraftView } from '../worker/protocol.ts'

/** No quota holds a youth pick: every prospect may be drafted (WM-38). */
const OPEN: Record<Role, { have: number; need: number }> = { P: { have: 0, need: 1 }, D: { have: 0, need: 1 }, M: { have: 0, need: 1 }, F: { have: 0, need: 1 } }
const ROLES: readonly Role[] = ['P', 'D', 'M', 'F']

export function SeasonYouthDraft() {
  const nav = useNav()
  const { career, command, busy, error } = useCareer()
  const [view, setView] = useState<YouthDraftView | null>(null)
  const [sort, setSort] = useState<DraftSort>({ key: 'position', desc: false })
  const open = career?.phase.name === 'youth-draft'
  // the role listed, chosen in this draft (the user's club's, this season) or All
  const draft = career ? `${career.userClubId}:${career.season}` : ''
  const role = useYouthRole((s) => roleOf(s, draft))
  const choose = useYouthRole((s) => s.choose)
  const counts = useMemo(() => {
    const n: Record<Role, number> = { P: 0, D: 0, M: 0, F: 0 }
    for (const r of view?.prospects ?? []) n[r.role as Role]++
    return n
  }, [view])
  const listed = useMemo(() => (view && role ? view.prospects.filter((r) => r.role === role) : view?.prospects ?? []), [view, role])
  useEffect(() => {
    if (!open) return
    let live = true
    void request<YouthDraftView>({ kind: 'query', body: { type: 'youth-draft' } })
      .then((v) => { if (live && (v as { kind: string }).kind === 'youth-draft') setView(v) }, () => undefined)
    return () => { live = false }
  }, [open, career?.version])
  // the draft is over: back to the Home, whose news names the picks
  useEffect(() => { if (career && !open) nav.reset({ name: 'home' }) }, [career, open, nav])
  const openCard = useCard((s) => s.open)
  const onSort = useCallback((key: DraftSortKey) => setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: firstDesc(key) })), [])
  const pick = useCallback((row: CloneRowView) => void command({ type: 'draft-youth', cloneId: row.cloneId as CloneId }), [command])
  if (!career) return null
  const onClock = view !== null && view.onTheClock === career.userClubId && !busy
  const foot = (
    <button type="button" className="btn btn-primary ml-auto" data-testid="btn-youth-auto" disabled={!onClock} onClick={() => void command({ type: 'auto-draft-youth' })}>{t('decisions.auto-youth')}</button>
  )
  return (
    <ScreenFrame name="youth-draft" title={t('youth.title')} onBack={() => nav.reset({ name: 'home' })} foot={foot} wide="full">
      <ErrorPanel error={error} />
      {view && (
        <>
          <p className="m-0 mb-3" data-testid="youth-clock" data-own={onClock}>
            {t(view.onTheClock === career.userClubId ? 'youth.turn' : 'youth.wait', { round: view.round + 1, pick: view.pick + 1 })}
            {' · '}<span className="text-muted">{t('youth.prospects', { count: view.prospects.length })}</span>
          </p>
          <div className="chips role-keys mb-3" role="group" aria-label={t('squad.role')} data-testid="youth-roles">
            {([null, ...ROLES] as (Role | null)[]).map((r) => {
              const n = r ? counts[r] : view.prospects.length
              const name = t(r ? (`role.${r}` as Key) : 'squad.role.all')
              return (
                <button
                  key={r ?? 'all'} type="button" className="btn chip" data-testid={`btn-youth-role-${r ?? 'all'}`} data-count={n} aria-pressed={role === r}
                  disabled={n === 0 && role !== r} onClick={() => choose(r, draft)}
                >
                  {r ? <><span className="role-long">{name}</span><span className="role-short"><ReadAs shown={t(`squad.role.${r}` as Key)} said={name} /></span></> : name}
                  {' '}<span className="text-muted">{n}</span>
                </button>
              )
            })}
          </div>
          <DraftList candidates={listed} quota={OPEN} sort={sort} onSort={onSort} onPick={pick} onOpen={openCard} disabled={!onClock} />
        </>
      )}
    </ScreenFrame>
  )
}
