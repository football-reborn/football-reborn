// ScreenFrame (runtime-design §12.5, §12.7): the screen's root with its data-testid, the head over flat bands with Back, the title,
// the screen's own head action (Home's Almanac) and the name switch (from New career on, DEC-25), the content column, and the foot
// (an action bar, then the tabs). With `fit` the screen is the viewport's height and does not scroll: its content fills the rest
// and scrolls inside itself. `wide` widens the column at the tablet's landscape width: `true` to 1000 px, `'full'` to the screen's
// width up to 1400 px, `'split'` to 1000 px from 900 px wide, for the screens that stand in two columns there. With `fill` the
// content column is a flex column that fills the screen down to the foot, so a child with flex-1 takes the height left (Start's
// wordmark and keys centred above its footer). `below` ends the page, and the foot follows it in the page's flow, sticking to the
// screen's bottom while the page scrolls (Start's footer under its cookie notice, the notice covering it no more; on a page shorter
// than the screen the footer stands right above the foot, and at a long page's end the foot ends the page under the footer).
import type { ReactNode } from 'react'

import { t } from '../i18n/t.ts'
import { NameSwitch } from './NameSwitch.tsx'

// `heading` names a screen that shows no title: only a screen reader and the page's title take it.
export function ScreenFrame({ name, title, heading, onBack, backLabel, names = true, action, foot, below, tabs, wide = false, fit = false, fill = false, view, children }: {
  name: string; title?: string; heading?: string; onBack?: () => void; backLabel?: string; names?: boolean; action?: ReactNode; foot?: ReactNode; below?: ReactNode; tabs?: ReactNode; wide?: boolean | 'full' | 'split'; fit?: boolean; fill?: boolean; view?: string; children: ReactNode
}) {
  const column = wide === 'full' ? 'column-full' : wide === 'split' ? 'column-split' : wide ? 'column-wide' : 'column'
  const hasHead = title !== undefined || onBack || names || action !== undefined || heading !== undefined
  return (
    <div data-testid={`screen-${name}`} data-view={view} className={`flex flex-col ${fit ? 'h-dvh overflow-hidden' : 'min-h-dvh'}`}>
      {hasHead && (
        <header className="screen-head">
          <div className={`${column} flex items-center gap-3`}>
            {heading !== undefined && <h1 className="sr-only">{heading}</h1>}
            {onBack && <button type="button" className="btn btn-back" data-testid="btn-back" onClick={onBack}>{backLabel ?? t('app.back')}</button>}
            {title !== undefined && <h1 className="t-heading m-0 flex-1">{title}</h1>}
            {title === undefined && <span className="flex-1" />}
            {action}
            {names && <NameSwitch />}
          </div>
        </header>
      )}
      <main className={`${column} flex-1 px-4 py-4 ${fit ? 'flex min-h-0 flex-col' : fill ? 'flex flex-col' : ''}`}>{children}</main>
      {below && <div className={`${column} px-4 pb-4`}>{below}</div>}
      {(foot || tabs) && (
        <footer className="sticky bottom-0 z-10" data-screen-foot="">
          {foot && <div className="foot-bar"><div className={`${wide === 'full' ? column : 'column'} flex flex-wrap items-center gap-3 px-4 py-2`}>{foot}</div></div>}
          {tabs}
        </footer>
      )}
      <div aria-live="polite" className="sr-only" id="live" />
    </div>
  )
}
