// A club's name by its id, in the names mode on screen (DEC-55).
import { clubNameText, type NameMode } from '../i18n/names.ts'
import { useCareer } from '../stores/career.ts'
import { useNames } from '../stores/names.ts'
import type { ClubRowView } from '../worker/protocol.ts'

/** The name of the club `clubId` among `clubs`; empty for no club, one not in the list or a list not read yet. */
export function clubNameOf(clubs: readonly ClubRowView[] | undefined, clubId: number | null | undefined, mode: NameMode): string {
  const club = clubs?.find((c) => c.clubId === clubId)
  return club ? clubNameText(club, mode) : ''
}

/** clubNameOf over the world's clubs; `short`, the short name under Clones. */
export function useClubName(short = false): (clubId: number | null | undefined) => string {
  const clubs = useCareer((s) => s.clubs)
  const mode = useNames((s) => s.mode)
  return (clubId) => {
    if (!short) return clubNameOf(clubs?.clubs, clubId, mode)
    const club = clubs?.clubs.find((c) => c.clubId === clubId)
    return club ? clubNameText({ name: club.shortName, realName: club.realName }, mode) : ''
  }
}
