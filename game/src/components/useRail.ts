// media queries read in React, so a layout renders only the cells its width shows (the competitions' rail, the media shares table).
import { useSyncExternalStore } from 'react'

const subscribeTo = (query: string) => (onChange: () => void): (() => void) => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {}
  const mq = window.matchMedia(query)
  mq.addEventListener('change', onChange)
  return () => mq.removeEventListener('change', onChange)
}

const subscribers = new Map<string, (onChange: () => void) => () => void>()

/** True while the media query matches, updated when that changes. */
export function useMediaQuery(query: string): boolean {
  let subscribe = subscribers.get(query)
  if (!subscribe) { subscribe = subscribeTo(query); subscribers.set(query, subscribe) }
  const snapshot = (): boolean => typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(query).matches : false
  return useSyncExternalStore(subscribe, snapshot, () => false)
}

/** True while Tables shows its rail beside the table, the same query as the .tables-rail block in styles/results.css. */
export function useRail(): boolean {
  return useMediaQuery('(min-width: 1000px) and (orientation: landscape)')
}
