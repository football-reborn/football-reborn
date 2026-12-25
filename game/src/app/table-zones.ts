// the league table's places that count: the continental cups of a Liga Prima, promotion and leaving the world of a Liga Secunda,
// and relegation. Plain TypeScript, so the node tests read it; the ranges follow WM-131, WM-127, WM-128 and WM-248.
import { t } from '../i18n/t.ts'
import { divisionTier, worldShape } from './world-shape.ts'

export type TableZone = 'victorum' | 'bellatorum' | 'promotion' | 'relegation' | 'leaves'

export interface TableZoneRange { zone: TableZone; from: number; to: number }

/** The zones of a table of `clubs`, in table order. */
export function zonesOf({ leagues, secunda, tier, clubs }: { leagues: number; secunda: boolean; tier: number; clubs: number }): TableZoneRange[] {
  const out: TableZoneRange[] = []
  if (tier === 0 && leagues >= 2) {
    const q = leagues === 2 ? 4 : 2
    out.push({ zone: 'victorum', from: 1, to: q })
    out.push({ zone: 'bellatorum', from: q + 1, to: 2 * q })
  }
  if (tier === 0 && secunda) out.push({ zone: 'relegation', from: clubs - 2, to: clubs })
  if (tier === 1) {
    out.push({ zone: 'promotion', from: 1, to: 3 })
    if (secunda) out.push({ zone: 'leaves', from: clubs - 2, to: clubs })
  }
  return out
}

/** The zones of `division`'s table in the world on screen. */
export function divisionZones(division: number, clubs: number): TableZoneRange[] {
  const shape = worldShape()
  return zonesOf({ leagues: shape.areas.length, secunda: shape.secunda, tier: divisionTier(division), clubs })
}

/** What a zone gives, as its legend says. */
export function zoneText(zone: TableZone): string {
  switch (zone) {
    case 'victorum': return t('news.cup.continental-0')
    case 'bellatorum': return t('news.cup.continental-1')
    case 'promotion': return t('league.zone.promotion')
    case 'relegation': return t('league.zone.relegation')
    case 'leaves': return t('season.mark.leaves')
  }
}
