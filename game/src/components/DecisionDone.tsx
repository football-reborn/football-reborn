// the confirmation of the last answered negotiation decision, where its card was. It shows while the line is set and the career is
// still at the version the answer left; it clears the store six seconds after the line was set, a new line resetting the timer. It
// sticks to the top of the screen while the page scrolls to the next decision.
import { useEffect } from 'react'

import { useCareer } from '../stores/career.ts'
import { useDecisionDone } from '../stores/decision-done.ts'

export function DecisionDone() {
  const text = useDecisionDone((s) => s.text)
  const at = useDecisionDone((s) => s.version)
  const version = useCareer((s) => s.career?.version ?? -1)
  useEffect(() => {
    if (text === null) return
    const timer = setTimeout(() => useDecisionDone.getState().clear(), 6000)
    return () => clearTimeout(timer)
  }, [text, at])
  const shown = text !== null && at === version ? text : null
  // the status region stays in place before the answer's line fills it
  return (
    <div role="status" aria-live="polite" aria-atomic="true" data-testid="decision-done-live" className={shown !== null ? 'decision-done' : undefined}>
      {shown !== null && <p data-testid="decision-done" className="panel m-0">{shown}</p>}
    </div>
  )
}
