// WM-93, WM-97: on the e2e career, a bench clone of the user's club listed alone on summer-window day 1 who draws two or more bids
// on one window day; the user agrees the fee with two clubs, the clone talks personal terms with both and chooses one, the other
// club's talks end chose-other with a news item. Found by playing the career the game's worker plays (the same runtime pack, seed,
// coach, first name, world draw and suggested club), the user's moves made as the e2e makes them: the clone listed from his card on
// day 1, then each day every reply walked away from and the emergency signing made, as answerDecisions does, and Next window day;
// on the day two bids meet, the first two accepted on a copy and the days played until the clone completes one and the other ends
// chose-other. When the accept of the second bid is rejected, the first day with two bids is returned as a fallback with endDay and
// joined null.
import {
  applyCommand,
  type Command,
} from '../../packages/engine/src/index.ts'
import { benchOf, bidsOn, copyOf, e2eCareer, LAST_DAY, settle } from './one-sale.ts'

/** The clone, the window day his bids meet, how many there are, the two accepted, and the window day he joins a club and which. */
export interface SeveralBids {
  cloneId: number; day: number; bids: number; first: number; second: number; firstClub: number; secondClub: number
  endDay: number | null; joined: number | null
}

export function severalBids(seed: string): SeveralBids {
  const { s: base } = e2eCareer(seed)
  let fallback: SeveralBids | null = null
  for (const c of benchOf(base.world)) {
    const s = copyOf(base), w = s.world
    if (!applyCommand(s, { type: 'set-listed', cloneId: c.id, listed: true } as Command).ok) continue
    while (w.phase.kind === 'summer-window' && w.phase.day <= LAST_DAY) {
      const bids = bidsOn(w, c.id)
      if (bids.length >= 2) {
        const [first, second] = bids
        fallback ??= {
          cloneId: c.id, day: w.phase.day, bids: bids.length,
          first: first.id, second: second.id, firstClub: first.buyerId, secondClub: second.buyerId,
          endDay: null, joined: null,
        }
        const t = copyOf(s)
        const find = (id: number) => t.world.market?.negotiations.find((x) => x.id === id)
        const a = applyCommand(t, { type: 'accept', negotiationId: first.id } as Command)
        const b = applyCommand(t, { type: 'accept', negotiationId: second.id } as Command)
        const n1 = find(first.id), n2 = find(second.id)
        if (a.ok && b.ok && n1 && n2 && n1.status === 'open' && n2.status === 'open' && n1.stage === 'terms' && n2.stage === 'terms') {
          let ok = true
          while (t.world.phase.kind === 'summer-window' && (find(first.id)?.status === 'open' || find(second.id)?.status === 'open')) {
            settle(t)
            if (!applyCommand(t, { type: 'advance-window-day' } as Command).ok) { ok = false; break }
          }
          const endDay = t.world.phase.kind === 'summer-window' ? t.world.phase.day : null
          const end1 = find(first.id), end2 = find(second.id)
          if (ok && endDay !== null && end1 && end2) {
            const done = end1.status === 'completed' && end2.status === 'closed' && (end2.end as string) === 'chose-other' ? end1
              : end2.status === 'completed' && end1.status === 'closed' && (end1.end as string) === 'chose-other' ? end2
              : null
            if (done) return {
              cloneId: c.id, day: w.phase.day, bids: bids.length,
              first: first.id, second: second.id, firstClub: first.buyerId, secondClub: second.buyerId,
              endDay, joined: done.buyerId,
            }
          }
        }
      }
      settle(s)
      const r = applyCommand(s, { type: 'advance-window-day' } as Command)
      if (!r.ok) throw new Error(`clone ${c.id}, day ${w.phase.day}: ${JSON.stringify(r.rejection)}`)
    }
  }
  if (fallback) return fallback
  throw new Error(`no bench clone of seed ${seed} listed alone on summer-window day 1 draws two bids on one day by day ${LAST_DAY}`)
}

if (process.argv[1] === import.meta.filename) console.log(JSON.stringify(severalBids(process.argv[2] ?? 'e2e-1')))
