// cloneNameText (runtime-design §10.4, DEC-25, DEC-53): a clone's name as the name switch shows it. Mode `clone` gives the clone's
// first name and code (`Kofi DSV-1`), mode `dna` the legend's (`Dosseva ’93`, the prime year in the full form only); a null
// `dnaName` gives the clone's text in both modes. The chronicle's forms keep the bare name so a line fits a phone's width.
import type { CloneNameView } from '../worker/protocol.ts'

export type NameMode = 'clone' | 'dna'
export type NameForm = 'full' | 'first' | 'first-code'

export function cloneNameText(name: CloneNameView, mode: NameMode, form: NameForm = 'full'): string {
  if (mode === 'dna' && name.dnaName !== null) {
    if (form === 'full' && name.dnaPrimeYear !== null) return `${name.dnaName} ’${String(name.dnaPrimeYear % 100).padStart(2, '0')}`
    return name.dnaName
  }
  switch (form) {
    case 'full': return `${name.firstName} ${name.dnaCode}-${name.generation}`
    case 'first': return name.firstName
    case 'first-code': return `${name.firstName} ${name.dnaCode}`
  }
}

/** A club's name as the switch shows it: the Latin name under Clones, the real club it stands for under Legends (DEC-55). */
export const clubNameText = (club: { name: string; realName: string | null }, mode: NameMode): string =>
  (mode === 'dna' && club.realName ? club.realName : club.name)
