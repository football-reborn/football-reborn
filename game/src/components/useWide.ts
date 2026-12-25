// the match screens' two columns from 900 px.
import { useSyncExternalStore } from 'react'

const QUERY = '(min-width: 900px)'

const subscribe = (onChange: () => void): (() => void) => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {}
  const mq = window.matchMedia(QUERY)
  mq.addEventListener('change', onChange)
  return () => mq.removeEventListener('change', onChange)
}

const snapshot = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(QUERY).matches : false

/** True while the viewport is at least 900 px across, updated when that changes. */
export function useWide(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false)
}
