// The names a legend's page in the Almanac shows: the name he is known by as its heading, and under it the full name his page gives
// when it reads otherwise. Kept apart from the screen so the pack's rows can run it (specs/contract-names).

/** Two names read the same when they differ only in case, spacing or the Unicode form of their letters. */
export const readsSame = (a: string, b: string): boolean => {
  const norm = (s: string) => s.normalize('NFC').replace(/\s+/g, ' ').trim().toLocaleLowerCase('en')
  return norm(a) === norm(b)
}

/**
 * the full name shown under the known name, the one his page gives, or the first and last name when the pack holds none; null when
 * it reads as the known name, so a mononym or a known name that is his full name shows once.
 */
export const fullName = (l: { knownAs: string; firstName: string; lastName: string; fullName: string | null }): string | null => {
  const full = l.fullName ?? (l.firstName === l.lastName ? l.firstName : `${l.firstName} ${l.lastName}`)
  return readsSame(full, l.knownAs) ? null : full
}
