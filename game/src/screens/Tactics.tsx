// Tactics (runtime-design §12.1): how the team plays. The formation only: its pitch draws the formation's slots with their
// positions and no player, since the people are chosen on Squad; the formations the user's manager knows (WM-227) as one tap each,
// his preferred under a label of its own and the others he knows under another (the stop's select grouped the same way), and the
// rest of WM-18's in one select; the six sliders with their effect (WM-53). A formation set here carries the eleven onto its slots
// (set-formation, WM-24). Every change is saved at once. The formation's keys stand above the pitch, which shows the shape at half
// height on the phone; on the tablet's landscape width the formation and the sliders sit side by side. WM-254: under the
// formation's keys a bar across the column shows the squad's familiarity with the formation shown, the one just tapped included;
// nothing on the screen speaks of the manager's knowledge. WM-257: a switch leaves the formation and the sliders to the user's
// manager, who chooses them before every match; while it is on, a line says so, the screen shows his choice, and a formation key,
// the select or a slider's step asks to take them back (TakeBack) instead of acting. The switch and the line stand first on the
// phone and above the sliders on the tablet's landscape width.
import { useEffect, useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'

import { DelegateLine, DelegateSwitch, TakeBack } from '../components/Delegation.tsx'
import { ErrorPanel } from '../components/ErrorPanel.tsx'
import { GROUP_LABEL, formationGroups } from '../components/formations.ts'
import { Pitch, type PitchSlot } from '../components/Pitch.tsx'
import { useNav } from '../app/screens.ts'
import { lineupOpen } from '../app/offer.ts'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import { SliderControl } from '../components/SliderControl.tsx'
import { TabBar } from '../components/TabBar.tsx'
import { t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { useTactics } from '../stores/tactics.ts'
import type { FormationId, Tactics as Sliders } from '../worker/protocol.ts'

const SLIDERS: readonly (keyof Sliders)[] = ['tempo', 'width', 'pressing', 'lineHeight', 'passingStyle', 'mentality']

export function Tactics() {
  const version = useCareer((s) => s.career?.version ?? 0)
  const closed = !lineupOpen(useCareer((s) => s.career?.phase))
  // opened from the pre-match, Back returns to it with the change shown
  const overPreMatch = useNav((n) => n.stack.length > 1 && n.stack[n.stack.length - 2].name === 'pre-match')
  const st = useTactics(useShallow((s) => ({ view: s.view, pending: s.formation, busy: s.busy, error: s.error, open: s.open, setFormation: s.setFormation, setSlider: s.setSlider })))
  const { view, open } = st
  // Tactics reads the lineup alone: the clones and the slot candidates are read on Squad
  useEffect(() => { void open(version, true) }, [open, version])
  // the formation's shape: its slots with their positions, nobody in them
  const slots = useMemo<PitchSlot[]>(() => (view?.formation ? view.slots.map((slot, slotIndex) => ({ slotIndex, slot, starter: null, problem: false })) : []), [view])
  const known = view?.known ?? []
  const [[, preferred], [, alsoKnown], [, others]] = formationGroups(view?.formations ?? [], known)
  const current = st.pending ?? view?.formation ?? null
  // the slider last tapped shows its step's effect; the others show none
  const [tapped, setTapped] = useState<keyof Sliders | null>(null)
  // while the manager chooses the tactics, their controls ask before anything changes
  const delegated = view?.delegation.tactics ?? false
  const [asking, setAsking] = useState(false)
  const chooseFormation = (f: FormationId) => { if (closed) return; if (delegated) setAsking(true); else void st.setFormation(f) }
  return (
    <ScreenFrame name="tactics" title={t('tactics.title')} onBack={overPreMatch ? () => useNav.getState().back() : undefined} tabs={<TabBar current="tactics" />} wide>
      <div className="flex flex-col gap-4" data-testid="tactics" data-ready={view ? 'true' : 'false'} data-busy={st.busy > 0}>
        <ErrorPanel error={st.error} />
        {closed && <p className="m-0 t-note text-muted" data-testid="tactics-closed" role="status">{t('lineup.closed')}</p>}
        <div className="two-cols tactics-cols">
          {/* the formation's keys above the pitch, which shows the shape at half height */}
          <div className="flex flex-col gap-3 tactics-shape">
            {view && (
              <section className="tactics-formations flex flex-col gap-4" aria-label={t('tactics.formation')} data-testid="formations" data-formation={current ?? ''}>
                <h2 className="t-heading m-0">{t('tactics.formation')}</h2>
                {/* the manager's groups one under the other at the phone, side by side at the MatePad in landscape, where the pitch
                    below takes the column's remaining height */}
                <div className="formation-groups flex flex-col gap-4">
                {([['preferred', preferred], ['known', alsoKnown]] as const).filter(([, fs]) => fs.length > 0).map(([group, fs]) => (
                  <div key={group} className="flex flex-col gap-2" data-testid={`formations-${group}`}>
                    <span className="t-label text-muted" data-testid={group === 'preferred' ? 'formation-preferred' : undefined}>{t(GROUP_LABEL[group])}</span>
                    <div className="chips" role="group" aria-label={t(GROUP_LABEL[group])}>
                      {fs.map((f) => (
                        <button
                          key={f} type="button" className="btn chip" data-testid={`btn-formation-${f}`} data-formation={f} aria-pressed={f === current} disabled={closed}
                          aria-label={group === 'preferred' ? t('tactics.formation.preferred-label', { formation: f }) : undefined}
                          onClick={() => chooseFormation(f)}
                        >{f}</button>
                      ))}
                    </div>
                  </div>
                ))}
                </div>
                {/* Other formations is a group like the two above, its caption over its select */}
                <label className="flex flex-col gap-2" data-testid="formations-other">
                  <span className="t-label text-muted" data-testid="formations-other-caption">{t(known.length > 0 ? GROUP_LABEL.other : 'tactics.formation')}</span>
                  <select
                    className="field w-full min-h-[44px]" data-testid="select-formation" value={current && !known.includes(current) ? current : ''} disabled={closed}
                    onMouseDown={(e) => { if (closed) return; if (delegated) { e.preventDefault(); setAsking(true) } }}
                    onChange={(e) => { if (!closed && e.target.value) chooseFormation(e.target.value as FormationId) }}
                  >
                    <option value="">{t('tactics.formation.choose')}</option>
                    {others.map((f) => <option key={f} value={f}>{f}</option>)}
                  </select>
                </label>
                {/* WM-254: the squad's familiarity with the formation shown, the one tapped included, across the column */}
                {current && (() => {
                  const percent = Math.round((100 * (view.familiarity[view.formations.indexOf(current)] ?? 0)) / 255)
                  return (
                    <div className="flex flex-col gap-1" data-testid="familiarity" data-formation={current} data-percent={percent}>
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="t-label text-muted">{t('tactics.familiarity', { formation: current })}</span>
                        <span className="t-data" data-testid="familiarity-value">{t('tactics.familiarity.value', { percent })}</span>
                      </div>
                      <div className="progress" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label={t('tactics.familiarity', { formation: current })}>
                        <div style={{ width: `${percent}%` }} />
                      </div>
                    </div>
                  )
                })()}
              </section>
            )}
            {view?.formation && (
              <Pitch slots={slots} captain={null} formation={view.formation} label={t('tactics.shape', { formation: view.formation })} half />
            )}
          </div>
          {view && (
            <div className="delegate-block" data-testid="tactics-delegation">
              <DelegateSwitch part="tactics" />
              <DelegateLine part="tactics" />
            </div>
          )}
          <div className="flex flex-col gap-4 tactics-sliders">
            {view && (
              <section className="flex flex-col gap-3" aria-label={t('tactics.sliders')} data-testid="sliders">
                <h2 className="t-heading m-0">{t('tactics.sliders')}</h2>
                {SLIDERS.map((k) => (
                  <SliderControl
                    key={k} id={k} value={view.tactics[k]} effect={k === tapped} disabled={closed}
                    onTap={() => { if (closed) return; if (delegated) setAsking(true); else setTapped(k) }}
                    onChange={(l) => { if (!closed && !delegated) void st.setSlider(k, l) }}
                  />
                ))}
              </section>
            )}
          </div>
        </div>
      </div>
      {asking && <TakeBack part="tactics" onClose={() => setAsking(false)} />}
    </ScreenFrame>
  )
}
