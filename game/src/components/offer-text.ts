// A job offer in words (WM-134, WM-135): the offering club's division, its budget and its squad's strength in stars (P7).
import { formatCredits, formatFixed, t } from '../i18n/t.ts'
import { divisionText } from './competition-names.ts'
import type { CareerView } from '../worker/protocol.ts'

export type OfferView = CareerView['offers'][number]

/** "Liga Secunda Oceani · budget ₵12.0M · squad 3.5". */
export const offerFacts = (offer: OfferView): string =>
  t('decisions.offer-facts', { division: divisionText(offer.division), budget: formatCredits(offer.budgetK), stars: formatFixed(offer.squadStars, 1) })
