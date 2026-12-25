// a played match's record (the engine's match-record), read once per career version and match and kept, so the report's tabs, its
// Summary's assists and a report opened again read it once.
import { useEffect, useState } from 'react'

import { request } from '../app/engine.ts'
import { useCareer } from '../stores/career.ts'
import type { MatchMinuteView, MatchRecordView } from '../worker/protocol.ts'
import { VersionCache } from './version-cache.ts'

// the career's current version's only (version-cache.ts)
const records = new VersionCache<MatchMinuteView | 'gone'>()
const reading = new VersionCache<Promise<void>>()
export const recordKey = (version: number, competition: number, fixture: number): string => `${version}:${competition}:${fixture}`

/** One read of a record however many parts of the screen ask for it at once. */
function readRecord(key: string, competition: number, fixture: number): Promise<void> {
  let p = reading.get(key)
  if (!p) {
    p = request<MatchRecordView>({ kind: 'query', body: { type: 'match-record', competition, fixture } })
      .then((r) => { records.set(key, r.record) }, () => { records.set(key, 'gone') })
    reading.set(key, p)
  }
  return p
}

/** A match-record a screen read: its record kept for the report. */
export function keepReport(version: number, r: MatchRecordView): void {
  records.set(recordKey(version, r.competition, r.fixture), r.record)
}

/** The record of match (`competition`, `fixture`) once `wanted`: null while it is read, 'gone' when the engine holds none; its key. */
export function useMatchRecord(competition: number, fixture: number, wanted: boolean): { key: string; record: MatchMinuteView | 'gone' | null } {
  const version = useCareer((s) => s.career?.version ?? -1)
  const key = recordKey(version, competition, fixture)
  const [, setRead] = useState(0)
  useEffect(() => {
    if (!wanted || records.has(key)) return
    let live = true
    void readRecord(key, competition, fixture).then(() => { if (live) setRead((n) => n + 1) })
    return () => { live = false }
  }, [wanted, key, competition, fixture])
  return { key, record: wanted ? records.get(key) ?? null : null }
}
