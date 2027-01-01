// EmptyState: an empty list says what emptied it and offers the way back.
import type { ReactNode } from 'react'

export function EmptyState({ text, action, onAction, testId = 'empty-state' }: { text: ReactNode; action?: string; onAction?: () => void; testId?: string }) {
  return (
    <div className="panel flex flex-col items-start gap-3" data-testid={testId}>
      <p className="m-0">{text}</p>
      {action && onAction && <button type="button" className="btn" data-testid="btn-clear-filters" onClick={onAction}>{action}</button>}
    </div>
  )
}
