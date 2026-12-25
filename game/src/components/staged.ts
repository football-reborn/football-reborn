// useStaged (P6): false on the render that shows a new `key`, true a task later, so a long screen draws what fits the first view at
// once and the rest right after, and a tap's answer is on display within the budget.
import { useEffect, useState } from 'react'

export function useStaged(key: unknown): boolean {
  const [done, setDone] = useState<unknown>(undefined)
  useEffect(() => {
    const id = setTimeout(() => setDone(() => key), 0)
    return () => clearTimeout(id)
  }, [key])
  return Object.is(done, key)
}
