// runtime-design §12.10: the pre-match's two shirts read before the user opens it, as the next opponent is known, so its first frame
// draws both with their sponsors: each club's kits, its brand and its sponsor's logo. They are read again as the season or the
// sponsors' list changes; what is already read is not asked twice.
import { useEffect } from 'react'

import { nextOpponentId } from '../app/pacing.ts'
import { sponsorShown, useSponsors } from '../sponsors/store.ts'
import { loadBrands, useBrands } from '../stores/brands.ts'
import { useCareer } from '../stores/career.ts'
import { loadKits } from '../stores/kits.ts'
import { readLogo } from './shirt-logo.ts'

async function warmShirts(clubIds: readonly number[]): Promise<void> {
  await Promise.all([loadKits(clubIds), loadBrands(clubIds)])
  const { brands } = useBrands.getState()
  for (const id of clubIds) {
    const brand = brands[id]
    const logo = typeof brand === 'number' ? sponsorShown(brand).logo : null
    if (logo) void readLogo(logo)
  }
}

/** Reads the shirts of the user's next match ahead of its pre-match. */
export function useWarmShirts(): void {
  const own = useCareer((s) => s.career?.userClubId ?? null)
  const opponent = useCareer((s) => (s.career && s.career.phase.name !== 'draft' ? nextOpponentId(s.career) : null))
  const season = useCareer((s) => s.career?.season ?? -1)
  const list = useSponsors((s) => s.version)
  useEffect(() => { if (own !== null && opponent !== null) void warmShirts([own, opponent]) }, [own, opponent, season, list])
}
