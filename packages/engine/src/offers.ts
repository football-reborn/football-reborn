// The sacking's job offers and the career without a club (WM-134, WM-135; runtime-design §19.4). While the user has
// no club, each summer and winter window opens with 3 offers from Liga Secunda clubs; the user accepts or declines each
// before the window day advances (GQ-9), and an accepted offer makes its club the user's at once.
import { arrive, boardOf, startReputation } from './board.ts'
import { WM134, WM240 } from './constants.ts'
import type { EngineEvent } from './events.ts'
import type { ClubId } from './ids.ts'
import type { PackIndex } from './pack-index.ts'
import { stream } from './rng.ts'
import type { Decision, JobOffer, LeagueId, SackReason, World } from './types.ts'

/** WM-135: whether the user holds one of WM-135's drawn offers, which stops the next draw; a bench offer (WM-285) does not. */
export const holdsDrawnOffers = (world: World): boolean => (world.noClub?.offers ?? []).some((o) => o.bench !== true)
/** WM-285: whether the user holds any offer; a window's first-day bench round asks him only while he holds none. */
export const holdsOffer = (world: World): boolean => (world.noClub?.offers ?? []).length > 0

/**
 * WM-134, WM-135, WM-285: at the opening of a window (`opening` 0 summer, 1 winter) while the user has no club and holds no
 * offer, up to 3 offers are drawn from stream(seed, 'offers', season, opening): the pool is the 12 clubs of the world's
 * divisions nearest the user's manager's reputation by |popularity − reputation|, ties to the lower club id, leaving out a
 * club whose board sacked the user; offer k takes the club at place ⌊u × n⌋ of the pool in ascending id, with the id
 * 3 × (2 × season + opening) + k. One job-offer event each. Nothing while the user has a club or holds a drawn offer; a bench
 * offer he holds (WM-285) stays open beside the drawn ones.
 */
export function drawOffers(world: World, opening: 0 | 1, pack?: PackIndex): EngineEvent[] {
  const none = world.noClub
  if (!none || holdsDrawnOffers(world)) return []
  const rep = world.userManager ? (world.userManager.reputation ?? (pack ? startReputation(pack, world.userManager.dnaId) : 0)) : 0
  const candidates = world.divisions.flatMap((v) => v.clubIds)
    .filter((k) => !boardOf(world, k)?.sacked.some((x) => x.coachId === null))
  const pool = [...candidates]
    .sort((a, b) => Math.abs(world.clubs[a].popularity - rep) - Math.abs(world.clubs[b].popularity - rep) || a - b)
    .slice(0, 12)
    .sort((a, b) => a - b)
  const rng = stream(world.seed, 'offers', world.season, opening)
  const drawn = Array.from({ length: Math.min(WM134.offers, pool.length) }, (_, k): JobOffer => ({
    offerId: WM134.offers * (2 * world.season + opening) + k,
    clubId: pool.splice(Math.floor(rng.next() * pool.length), 1)[0],
  }))
  none.offers.push(...drawn)
  return drawn.map((o): EngineEvent => ({ type: 'job-offer', offerId: o.offerId }))
}

/** The open offer with this id, or null: no offer is open while the user has a club. */
export const openOffer = (world: World, offerId: unknown): JobOffer | null =>
  world.noClub?.offers.find((o) => o.offerId === offerId) ?? null

/** WM-95: the user's transfer list ends when the user leaves the club or takes another; WM-274: the loan list too, and the Not for sale marks. */
function dropListings(world: World): void {
  for (const c of Object.values(world.clones)) {
    delete c.listed
    delete c.askingK
    delete c.listedWindows
    delete c.loanListed
    delete c.notForSale
  }
}

/** One job-offer decision per open offer, in the order drawn (runtime-design §19.4). */
export const offerDecisions = (world: World): Decision[] =>
  (world.noClub?.offers ?? []).map((o): Decision => ({ kind: 'job-offer', offerId: o.offerId }))

/**
 * WM-135: the offer's club becomes the user's at once, with its squad, contracts, budget, tactics and no stored lineup as the
 * AI left them; the other offers close. The user plays no friendly for the rest of the window (none was drawn without a club).
 * The club's manager goes free (WM-224): one coach-freed event. The user's manager arrives, so the club's adaptation to
 * him starts at 51 (WM-240).
 */
export function acceptOffer(world: World, offer: JobOffer): EngineEvent[] {
  dropListings(world)
  world.userClubId = offer.clubId
  world.clubs[offer.clubId].adaptation = WM240.arrival
  arrive(world, offer.clubId)
  delete world.noClub
  const events: EngineEvent[] = []
  for (const c of Object.values(world.coaches ?? {})) {
    if (c.clubId !== offer.clubId) continue
    c.clubId = null
    events.push({ type: 'coach-freed', coachId: c.id, clubId: offer.clubId })
  }
  return events
}

/** WM-134: the offer closes; the user waits for the next window's offers when none is left open. */
export function declineOffer(world: World, offer: JobOffer): EngineEvent[] {
  world.noClub!.offers = world.noClub!.offers.filter((o) => o !== offer)
  return []
}

/**
 * WM-134 at the rollover, in WM-128's exits: the user's club has left the world, so the user has no club; the user's league
 * stays the league it left, and no offer is open until the summer window opens.
 */
export function sackUser(world: World, league: LeagueId, detail?: { clubId: ClubId; matchday: number | null; reasons: SackReason[] }): EngineEvent {
  dropListings(world)
  world.userClubId = null
  world.noClub = { league, offers: [] }
  return detail ? { type: 'user-sacked', clubId: detail.clubId, matchday: detail.matchday, reasons: detail.reasons } : { type: 'user-sacked' }
}
