// Branded ids (type-only, erasable). Clone ids come from world.nextCloneId in creation order.
/** A legend's DNA is its person: the id of the pack's person, not of its player profile. */
export type DnaId = number & { readonly __brand: 'DnaId' }
export type ClubId = number & { readonly __brand: 'ClubId' }
export type CloneId = number & { readonly __brand: 'CloneId' }
/** A coach clone's id, from world.nextCoachId in creation order. */
export type CoachId = number & { readonly __brand: 'CoachId' }
export type Season = number
export type FixtureIndex = number   // 0…379 within a season, matchday-major (WM-34)
