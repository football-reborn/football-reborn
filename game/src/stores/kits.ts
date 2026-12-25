// runtime-design §12.10: each club's home and away kits, read from the query `club-kits` with the club's id, once per career: a
// club's kits never change in a career. A club read as holding no real kit keeps a view whose home and away are null, which the
// match's kit rule turns into the club's colours. The match store's own reads keep their place in the followed match's minute.
import { useEffect } from 'react'
import { create } from 'zustand'

import { request } from '../app/engine.ts'
import type { ClubId, ClubKitsView } from '../worker/protocol.ts'
import { useCareer } from './career.ts'

interface Kits {
  kits: Record<number, ClubKitsView>
  epoch: number
}

export const useKits = create<Kits>(() => ({ kits: {}, epoch: 0 }))

const asked = new Set<number>()

/** The kits of `clubIds` not yet read, read; a failed read is asked again. */
export async function loadKits(clubIds: readonly number[]): Promise<void> {
  if (!useCareer.getState().career) return
  const epoch = useKits.getState().epoch
  const missing = [...new Set(clubIds)].filter((id) => !asked.has(id))
  if (!missing.length) return
  for (const id of missing) asked.add(id)
  const read = await Promise.all(missing.map((clubId) =>
    request<ClubKitsView>({ kind: 'query', body: { type: 'club-kits', clubId: clubId as ClubId } }).then((v) => [clubId, v] as const, () => null)))
  if (useKits.getState().epoch !== epoch) return
  const got = read.filter((r): r is readonly [number, ClubKitsView] => r !== null)
  for (const id of missing) if (!got.some(([c]) => c === id)) asked.delete(id)
  useKits.setState((s) => ({ kits: { ...s.kits, ...Object.fromEntries(got) } }))
}

/** A club's kits: undefined until read, a view with home and away null for a club with no real kit. */
export function useClubKits(clubId: number | null): ClubKitsView | undefined {
  const kits = useKits((s) => (clubId === null ? undefined : s.kits[clubId]))
  useEffect(() => { if (clubId !== null) void loadKits([clubId]) }, [clubId])
  return kits
}

/** Forgets every kit read, as a career closes. */
export function forgetKits(): void {
  asked.clear()
  useKits.setState((s) => ({ kits: {}, epoch: s.epoch + 1 }))
}
