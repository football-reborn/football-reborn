// TabBar (runtime-design §12.1, style guide §4): the six tabs, the icon over the label. Home, Squad, Tactics, Tables and Market
// replace the screen stack with their own screen. The sixth moves the game forward: it runs Home's main action from any screen
// under Home's guards, opens Home at what holds it, and is disabled with the reason as its title while the game is moving on.
import type { ReactNode } from 'react'

import { continueFromTab } from '../app/advance.ts'
import { opensPreMatch, pacingOf } from '../app/pacing.ts'
import { useNav } from '../app/screens.ts'
import { t } from '../i18n/t.ts'
import type { Key } from '../i18n/en.ts'
import { useCareer } from '../stores/career.ts'

const TABS = ['home', 'squad', 'tactics', 'league', 'market'] as const
export type Tab = (typeof TABS)[number]

/** Each tab's icon: a left and a right half of flat polygons in a 24-unit box, parted by a stencil gap (style guide §4). */
const ICON: Record<Tab | 'go', [string, string]> = {
  home: ['3,11 11.2,4 11.2,20 5,20 5,12', '12.8,4 21,11 19,12 19,20 12.8,20'],
  squad: ['2,20 4,13 8,11 11.2,13 11.2,20', '12.8,13 16,11 20,13 22,20 12.8,20'],
  tactics: ['3,4 11.2,4 11.2,20 3,20', '12.8,4 21,4 21,20 12.8,20'],
  league: ['4,20 4,8 8,8 8,20', '12.8,20 12.8,4 16.8,4 16.8,20'],
  market: ['3,8 11.2,4 11.2,20 3,16', '12.8,4 21,8 21,16 12.8,20'],
  go: ['3,5 11.2,12 3,19', '12.8,5 21,12 12.8,19'],
}

const TabIcon = ({ halves }: { halves: [string, string] }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
    <polygon points={halves[0]} transform="translate(-0.8 0)" /><polygon points={halves[1]} transform="translate(0.8 0)" />
  </svg>
)

/** The sixth tab's button, drawn from the values the phase's action gives it. */
export function GoTabButton({ action, title, disabled = false, actionId, hold, opens, onPress }: {
  action: string; title: string; disabled?: boolean; actionId?: string; hold?: string | null; opens?: string; onPress?: () => void
}) {
  return (
    <button
      type="button" className="tab tab-go" data-testid="tab-continue" data-action={actionId ?? ''} data-hold={hold ?? ''}
      data-opens={opens ?? ''} disabled={disabled} title={title} onClick={onPress}
    >
      <TabIcon halves={ICON.go} />
      <span className="t-label">{action}</span>
    </button>
  )
}

/** The bar's drawing: the five pages and the key that moves the game forward, the picture using the same layout as the game. */
export function TabBarView({ current, onSelect, go }: { current?: Tab; onSelect?: (tab: Tab) => void; go?: ReactNode }) {
  return (
    <nav className="tabs foot-bar" aria-label={t('app.title')}>
      {TABS.map((tab) => {
        const here = tab === current
        return (
          <button
            key={tab} type="button" className="tab" data-testid={`tab-${tab}`} aria-current={here ? 'page' : undefined}
            onClick={here || !onSelect ? undefined : () => onSelect(tab)}
          >
            <TabIcon halves={ICON[tab]} />
            <span className="t-label">{t(`tab.${tab}` as Key)}</span>
          </button>
        )
      })}
      {go}
    </nav>
  )
}

/** The sixth tab: the phase's action in one or two words. */
function GoTab() {
  const career = useCareer((s) => s.career)
  const busy = useCareer((s) => s.busy)
  const pacing = career ? pacingOf(career) : null
  const action = pacing ? t(pacing.short) : t('tab.continue')
  const title = !pacing || busy ? t('tab.go.busy') : pacing.hold ? t('tab.go.held', { action: t(pacing.label) }) : t(pacing.label)
  return (
    <GoTabButton
      action={action} title={title} disabled={!pacing || busy} actionId={pacing?.id} hold={pacing?.hold}
      opens={career && opensPreMatch(career) ? 'pre-match' : ''} onPress={continueFromTab}
    />
  )
}

export function TabBar({ current }: { current?: Tab }) {
  const reset = useNav((n) => n.reset)
  return <TabBarView current={current} onSelect={(tab) => reset({ name: tab })} go={<GoTab />} />
}
