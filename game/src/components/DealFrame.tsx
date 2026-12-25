// DealFrame: the frame of the three deal sheets (the fee, the contract, the loan): a tab's panel inside the offer sheet, or a sheet
// of its own over the page, closed by Escape and by a tap outside it.
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'

export function DealFrame({ tab, titleId, testId, data, panel, hidden, refusal = false, over, onClose, children }: {
  tab: 'transfer' | 'free' | 'loan'
  /** The id of the sheet's title, which names the dialog. */
  titleId: string
  testId: string
  /** The deal's `data-` attributes, the same on both frames. */
  data: Record<`data-${string}`, string | number>
  /** Drawn as a panel of the offer sheet; `hidden` while another tab shows, `refusal` when the panel holds only why no offer opens. */
  panel: boolean; hidden: boolean; refusal?: boolean
  /** The sheet opened over a player card. */
  over: boolean
  onClose: () => void
  children: ReactNode
}) {
  if (panel) {
    return (
      <div
        role="tabpanel" id={`offer-panel-${tab}`} aria-labelledby={`offer-tab-${tab}`}
        className={[hidden && 'offer-panel-off', refusal && 'offer-panel-refusal'].filter(Boolean).join(' ') || undefined} inert={hidden}
        data-testid={testId} {...data}
      >
        {children}
      </div>
    )
  }
  return createPortal(
    <div className={`sheet-backdrop${over ? ' sheet-over-card' : ''}`} onClick={onClose} onKeyDown={(e) => { if (e.key === 'Escape') onClose() }}>
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="sheet" data-testid={testId} {...data} onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>,
    document.body,
  )
}
