// runtime-design §12.10: each club's shirt sponsor, its WM-239 brand index, for the places that show another club's sponsor (the
// pre-match, the match page, the season summary). Read from the query `finances` with the club's id, once per career and season: a
// club signs or renews only at the rollover (WM-239), so a new season reads them again. null: a club with no sponsor.
import { useEffect } from 'react'
import { create } from 'zustand'

import { request } from '../app/engine.ts'
import type { ClubId, FinancesView } from '../worker/protocol.ts'
import { useCareer } from './career.ts'

interface Brands {
  season: number
  brands: Record<number, number | null>
}

export const useBrands = create<Brands>(() => ({ season: -1, brands: {} }))

const asked = new Set<string>()

/** The brands of `clubIds` not yet read this season, read. */
export async function loadBrands(clubIds: readonly number[]): Promise<void> {
  const season = useCareer.getState().career?.season ?? -1
  if (season < 0) return
  if (useBrands.getState().season !== season) { useBrands.setState({ season, brands: {} }); asked.clear() }
  const missing = [...new Set(clubIds)].filter((id) => !asked.has(`${season}:${id}`))
  if (!missing.length) return
  for (const id of missing) asked.add(`${season}:${id}`)
  const read = await Promise.all(missing.map((clubId) =>
    request<FinancesView>({ kind: 'query', body: { type: 'finances', clubId: clubId as ClubId } }).then((f) => [clubId, f.sponsor?.brand ?? null] as const, () => null)))
  if (useBrands.getState().season !== season) return
  const got = read.filter((r): r is readonly [number, number | null] => r !== null)
  for (const id of missing) if (!got.some(([c]) => c === id)) asked.delete(`${season}:${id}`)   // a failed read is asked again
  useBrands.setState((s) => ({ brands: { ...s.brands, ...Object.fromEntries(got) } }))
}

/** A club's brand: undefined until read, null for a club with no sponsor. */
export function useBrand(clubId: number | null): number | null | undefined {
  const season = useCareer((s) => s.career?.season ?? -1)
  const brand = useBrands((s) => (clubId === null || s.season !== season ? undefined : s.brands[clubId]))
  useEffect(() => { if (clubId !== null && season >= 0) void loadBrands([clubId]) }, [clubId, season])
  return brand
}

/** Forgets every brand read, as a career closes. */
export function forgetBrands(): void {
  asked.clear()
  useBrands.setState({ season: -1, brands: {} })
}
