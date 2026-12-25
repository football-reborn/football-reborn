// Rows of WM-109: a clone on a transfer list comes first only when he clears the need's own test; needs (0), (1) and (2)
// still sign a free agent before they buy a club's clone. Run by list-first.test.ts and by specs/adapters/list-first.ts.
import assert from 'node:assert/strict'

import {
  WM18, WM39, WM109, ageOf, aiOpen, applyCommand, buildPackIndex, createCareer, listingRefusal, marketDay, newScan, pendingDecisions, setClub, slotValue,
  type Clone, type ClubId, type CloneId, type Command, type Derived, type MarketDay, type MarketNeed, type Negotiation, type Scan, type Session, type World,
} from '../src/index.ts'
import { slotsOf, wantedBy } from './listed-bids-rows.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const RICH = 5_000_000
const USER = pack.league.clubIds[0]

function ok(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type}: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
}
const aiClubs = (w: World) => (Object.keys(w.clubs).map(Number) as ClubId[]).filter((k) => k !== w.userClubId).sort((a, b) => a - b)
const rich = (w: World) => { for (const k of aiClubs(w)) Object.assign(w.clubs[k].finance, { budgetK: RICH, expectedRevenueK: RICH }) }
/** Answers every decision: walks away from a reply, the auto lineup, the emergency signing. */
function settle(s: Session): void {
  for (;;) {
    const d = pendingDecisions(s)[0]
    if (!d) return
    if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
    else if (d.kind === 'lineup-invalid') ok(s, { type: 'auto-pick-lineup', rotation: false })
    else if (d.kind === 'squad-short') ok(s, { type: 'auto-sign-emergency' })
    else assert.fail(`unexpected decision ${d.kind}`)
  }
}
/** The career on `seed` after Auto-complete draft, every AI club rich. */
function career(seed: string): Session {
  const s = createCareer(pack, { seed, userClubId: USER, ...testUser(pack) })
  assert.ok(!('error' in s))
  ok(s, { type: 'auto-complete-draft' })
  settle(s)
  rich(s.world)
  return s
}
type Rules = { upgradesFrom: number }
/** Runs `f` with WM-109's `upgradesFrom` set as `rules`, then puts it back. */
function withRules<T>(rules: Partial<Rules>, f: () => T): T {
  const rule = WM109 as unknown as Rules
  const kept = { upgradesFrom: rule.upgradesFrom }
  Object.assign(rule, rules)
  try { return f() } finally { Object.assign(rule, kept) }
}
type Pick = { x: Clone; need: MarketNeed; gain: number }
const needKey = (n: MarketNeed) => (n.kind === 'upgrade' ? `up:${n.starterId}` : n.kind === 'role-minimum' ? `min:${n.role}` : n.kind)

/** Club `k`'s first opening for the need `accept` names, with `setup` adding to the scan. */
function firstTry(s: Session, k: ClubId, day: MarketDay, accept: (n: MarketNeed) => boolean, setup?: (scan: Scan) => void): Pick | null {
  const scan = newScan(s.world)
  setup?.(scan)
  let out: Pick | null = null
  aiOpen(s.world, s.derived, k, day, scan, (x, need, gain) => {
    if (!accept(need)) return false
    out = { x, need, gain }
    return true
  })
  return out
}
/** The candidates club `k` takes one after the other for the need `accept` names, each pick skipped, at most `max` deep. */
function chain(
  s: Session, k: ClubId, day: MarketDay, accept: (n: MarketNeed) => boolean,
  opts: { setup?: (scan: Scan) => void; skip?: Iterable<CloneId>; max?: number } = {},
): Pick[] {
  const out: Pick[] = []
  const skip = new Set<CloneId>(opts.skip ?? [])
  const max = opts.max ?? 40
  let key: string | null = null
  for (let i = 0; i < max; i++) {
    const scan = newScan(s.world)
    opts.setup?.(scan)
    const before = out.length
    aiOpen(s.world, s.derived, k, day, scan, (x, need, gain) => {
      if (!accept(need) || (key !== null && needKey(need) !== key)) return false
      key = needKey(need)
      out.push({ x, need, gain })
      skip.add(x.id)
      return true
    }, undefined, { skip: (x) => skip.has(x.id) })
    if (out.length === before) break
  }
  return out
}
/** Clone `x`'s largest gain over a slot's bench cover at club `k`, as `slotsOf` gives it. */
const gainOverCover = (d: Derived, day: MarketDay, k: ClubId, x: Clone): number =>
  Math.max(...slotsOf(d, day, k).map((t) => slotValue(d, x.id, t.slot) - t.cover))

/**
 * MKT-043 (WM-109 need (4)): on season 1's summer-window day 1 with every AI club rich, every AI club's need-(4) chain of
 * candidates with nobody listed: for each club with at least two candidates, with the first p and a smaller-gain clone q of another
 * AI club further down, the club tries q when q alone is listed and p when nobody is listed; a clone z of another AI club whose
 * largest gain over a slot's cover is above 0 and under WM109.gainMin is not tried before p when z alone is listed. The user lists
 * each of his eligible clones with set-listed, unlisting it again, on the real market day, until some AI club whose largest-gain
 * candidate is an unlisted clone with a larger gain than his tries his listed clone u first. At least 5 clubs in the first case and
 * at least one in each other.
 */
export function mkt043(): void {
  const s = career('mkt-043'), w = s.world, d = s.derived
  const base: MarketDay = { ...marketDay(w, d), listed: () => false }
  const ks = aiClubs(w)
  let qClubs = 0, zClubs = 0
  for (const k of ks) {
    const ch = chain(s, k, base, (n) => n.kind === 'bench')
    if (ch.length < 2) continue
    const p = ch[0], pGain = gainOverCover(d, base, k, p.x)
    const gotP = firstTry(s, k, base, (n) => n.kind === 'bench')
    assert.equal(gotP?.x.id, p.x.id, `club ${k} with nobody listed tries ${p.x.id}, not ${gotP?.x.id}`)
    const q = ch.slice(1).find((c) => c.x.clubId !== null && ks.includes(c.x.clubId) && gainOverCover(d, base, k, c.x) < pGain)
    if (q) {
      qClubs++
      const listedQ: MarketDay = { ...base, listed: (c) => c.id === q.x.id }
      const gotQ = firstTry(s, k, listedQ, (n) => n.kind === 'bench')
      const qGain = gainOverCover(d, base, k, q.x)
      assert.equal(gotQ?.x.id, q.x.id, `club ${k} tries the listed clone ${q.x.id} (gain ${qGain}) before ${p.x.id} (gain ${pGain}), not ${gotQ?.x.id}`)
    }
    const z = Object.values(w.clones).find((x) => x.clubId !== null && ks.includes(x.clubId) && x.clubId !== k
      && !base.covers(x.clubId)?.has(x.id) && x.joinedSeason !== w.season
      && gainOverCover(d, base, k, x) > 0 && gainOverCover(d, base, k, x) < WM109.gainMin)
    if (z) {
      zClubs++
      const listedZ: MarketDay = { ...base, listed: (c) => c.id === z.id }
      const got = firstTry(s, k, listedZ, (n) => n.kind === 'bench')
      assert.notEqual(got?.x.id, z.id, `club ${k} does not try the listed clone ${z.id} whose gain is under ${WM109.gainMin}`)
      assert.equal(got?.x.id, p.x.id, `club ${k} still tries ${p.x.id} with the under-gain listed clone ${z.id}, not ${got?.x.id}`)
    }
  }
  assert.ok(qClubs >= 5, `clubs with a listed smaller-gain clone of another AI club: ${qClubs}`)
  assert.ok(zClubs >= 1, `clubs with a listed clone whose gain is above 0 and under ${WM109.gainMin}: ${zClubs}`)
  let userPairs = 0
  for (const seed of ['mkt-043', 'mkt-043-2', 'mkt-043-3', 'mkt-043-4', 'mkt-043-5', 'mkt-043-6']) {
    const su = career(seed), wu = su.world, du = su.derived, ksu = aiClubs(wu)
    const userClones = Object.values(wu.clones).filter((c) => c.clubId === USER).sort((a, b) => a.id - b.id)
    for (const u of userClones) {
      if (listingRefusal(wu, USER, u) !== null) continue
      ok(su, { type: 'set-listed', cloneId: u.id, listed: true })
      const day = marketDay(wu, du), noList: MarketDay = { ...day, listed: () => false }
      const wanted = new Set(wantedBy(wu, du, day, u))
      let pair = false
      for (const k of ksu) {
        if (!wanted.has(k)) continue
        const uGain = gainOverCover(du, day, k, u)
        const ch = chain(su, k, noList, (n) => n.kind === 'bench')
        const v = ch[0]
        if (!v || day.listed(v.x)) continue
        const vGain = gainOverCover(du, day, k, v.x)
        if (!(vGain > uGain)) continue
        const listedHigher = Object.values(wu.clones).some((c) => c.id !== u.id && c.clubId !== null && c.clubId !== k && day.listed(c)
          && gainOverCover(du, day, k, c) >= uGain)
        if (listedHigher) continue
        const got = firstTry(su, k, day, (n) => n.kind === 'bench')
        assert.equal(got?.x.id, u.id,
          `club ${k} tries the listed clone ${u.id} (gain ${uGain}) before the unlisted clone ${v.x.id} (gain ${vGain}), not ${got?.x.id}`)
        userPairs++
        pair = true
        break
      }
      ok(su, { type: 'set-listed', cloneId: u.id, listed: false })
      if (pair) break
    }
    if (userPairs >= 1) break
  }
  assert.ok(userPairs >= 1, `user clones listed and tried before an unlisted larger-gain clone: ${userPairs}`)
}

/** A lead triple for club `k`'s upgrade chain: q1 and q2 club clones, and an unlisted p with a larger gain than q2. */
function leadTriple(ch: Pick[], join: boolean): { q1: Pick; q2: Pick; p: Pick } | null {
  for (let i = 0; i < ch.length; i++) {
    const q1 = ch[i]
    if (q1.x.clubId === null) continue
    for (let j = 0; j < ch.length; j++) {
      if (j === i) continue
      const q2 = ch[j]
      if (q2.x.clubId === null) continue
      const lead = q1.gain - q2.gain
      if (join ? lead < WM109.joinLead : !(lead > 0 && lead < WM109.joinLead)) continue
      const k = ch.findIndex((c, n) => n !== i && n !== j && c.gain > q2.gain)
      if (k < 0) continue
      return { q1, q2, p: ch[k] }
    }
  }
  return null
}

/**
 * MKT-044 (WM-109 need (3)): on season 1's summer-window day 1 with every AI club rich and WM-109's upgrades from season 1,
 * every AI club's need-(3) chain for its first upgraded starter with nobody listed: p first, q a club clone further down with a
 * smaller gain; with q alone listed the club tries q, and with a listed clone whose slot value in that starter's slot is less than
 * WM109.gainMin above the starter's it still tries p. When no p is a free agent, the first free agent of the chain is made p by
 * skipping the club clones above him, and a listed smaller-gain q further down still comes before him. With q1 and q2 both listed,
 * q1 in another AI club's open purchase and p unlisted with a larger gain than q2, the club joins q1's talks when q1's gain is at
 * least WM109.joinLead above q2's and opens q2 when it is less; at least one club of each case, over seeds mkt-044 and
 * mkt-044-0 to mkt-044-5.
 */
export function mkt044(): void {
  const found = { q: 0, under: 0, free: 0, join: 0, open: 0 }
  const seeds = ['mkt-044', ...Array.from({ length: 6 }, (_, i) => `mkt-044-${i}`)]
  withRules({ upgradesFrom: 1 }, () => {
    for (const seed of seeds) {
      const s = career(seed), w = s.world, d = s.derived
      const base: MarketDay = { ...marketDay(w, d), listed: () => false }
      const ks = aiClubs(w)
      for (const k of ks) {
        const ch = chain(s, k, base, (n) => n.kind === 'upgrade')
        if (ch.length === 0) continue
        const p = ch[0]
        const starter = p.need.kind === 'upgrade' ? p.need.starterId : null
        if (starter === null) continue
        const gotP = firstTry(s, k, base, (n) => n.kind === 'upgrade' && n.starterId === starter)
        assert.equal(gotP?.x.id, p.x.id, `club ${k} with nobody listed tries ${p.x.id}, not ${gotP?.x.id}`)
        const q = ch.slice(1).find((c) => c.x.clubId !== null && c.gain < p.gain)
        if (q) {
          found.q++
          const listedQ: MarketDay = { ...base, listed: (c) => c.id === q.x.id }
          const gotQ = firstTry(s, k, listedQ, (n) => n.kind === 'upgrade' && n.starterId === starter)
          assert.equal(gotQ?.x.id, q.x.id, `club ${k} tries the listed clone ${q.x.id} (gain ${q.gain}) before ${p.x.id} (gain ${p.gain}), not ${gotQ?.x.id}`)
        }
        const lineup = base.lineup(k)
        if (lineup) {
          const slots = WM18.formations[lineup.formation], i = lineup.starters.indexOf(starter)
          if (i >= 0) {
            const slot = slots[i], starterV = slotValue(d, starter, slot)
            const z = Object.values(w.clones).find((x) => x.clubId !== null && x.clubId !== k && x.joinedSeason !== w.season
              && slotValue(d, x.id, slot) - starterV > 0 && slotValue(d, x.id, slot) - starterV < WM109.gainMin)
            if (z) {
              found.under++
              const listedZ: MarketDay = { ...base, listed: (c) => c.id === z.id }
              const got = firstTry(s, k, listedZ, (n) => n.kind === 'upgrade' && n.starterId === starter)
              assert.notEqual(got?.x.id, z.id, `club ${k} does not try the listed clone ${z.id} under ${WM109.gainMin} above starter ${starter}`)
              assert.equal(got?.x.id, p.x.id, `club ${k} still tries ${p.x.id} with the under-gain listed clone ${z.id}, not ${got?.x.id}`)
            }
          }
        }
        const accept = (n: MarketNeed) => n.kind === 'upgrade' && n.starterId === starter
        const freeCase = (cand: Pick, tail: Pick[]) => {
          const qf = tail.find((c) => c.x.clubId !== null && c.gain < cand.gain)
          if (!qf) return
          found.free++
          const listedQ: MarketDay = { ...base, listed: (c) => c.id === qf.x.id }
          const got = firstTry(s, k, listedQ, accept)
          assert.equal(got?.x.id, qf.x.id,
            `club ${k} tries the listed clone ${qf.x.id} (gain ${qf.gain}) before the free agent ${cand.x.id} (gain ${cand.gain}), not ${got?.x.id}`)
        }
        if (p.x.clubId === null) freeCase(p, ch.slice(1))
        else {
          const fi = ch.findIndex((c) => c.x.clubId === null)
          if (fi > 0) {
            const skipped = ch.slice(0, fi).filter((c) => c.x.clubId !== null).map((c) => c.x.id)
            const ch2 = chain(s, k, base, accept, { skip: skipped })
            const p2 = ch2[0]
            if (p2 && p2.x.clubId === null) freeCase(p2, ch2.slice(1))
          }
        }
        for (const join of [true, false]) {
          const triple = leadTriple(ch, join)
          if (!triple) continue
          const rival = ks.find((c) => c !== k && c !== triple.q1.x.clubId)
          if (rival === undefined) continue
          const listedDay: MarketDay = { ...base, listed: (c) => c.id === triple.q1.x.id || c.id === triple.q2.x.id }
          const setup = (scan: Scan) => {
            scan.bids.set(triple.q1.x.id, [{ kind: 'purchase', buyerId: rival, cloneId: triple.q1.x.id, status: 'open' } as Negotiation])
          }
          const got = firstTry(s, k, listedDay, accept, setup)
          const want = join ? triple.q1 : triple.q2
          const lead = join ? 'joins' : 'opens'
          assert.equal(got?.x.id, want.x.id,
            `club ${k} with listed ${triple.q1.x.id} (gain ${triple.q1.gain}) and ${triple.q2.x.id} (gain ${triple.q2.gain}) ${lead} ${want.x.id} ahead of unlisted ${triple.p.x.id} (gain ${triple.p.gain}), not ${got?.x.id}`)
          if (join) found.join++
          else found.open++
        }
      }
      if (found.q >= 1 && found.under >= 1 && found.free >= 1 && found.join >= 1 && found.open >= 1) break
    }
  })
  for (const key of ['q', 'under', 'free', 'join', 'open'] as const) assert.ok(found[key] >= 1, `clubs with the ${key} case: ${found[key]}`)
}

/**
 * MKT-045 (WM-109 need (1)): on season 1's summer-window day 1 with every AI club rich, an AI club cut by hand to one
 * goalkeeper and every free goalkeeper in `scan.talks`: with nobody listed it tries the goalkeeper p of the lowest market value of
 * its chain; with q further down the chain alone listed it tries q; with the free goalkeepers out of `scan.talks` again and q
 * listed it still tries a free goalkeeper first.
 */
export function mkt045(): void {
  const s = career('mkt-045'), w = s.world, d = s.derived
  const base: MarketDay = { ...marketDay(w, d), listed: () => false }
  const eligible = (c: Clone) => ageOf(c, w.season) >= WM39.eligibleAge
  const gks = (k: ClubId) => Object.values(w.clones).filter((c) => c.clubId === k && eligible(c) && c.role === 'P').sort((a, b) => a.id - b.id)
  const k = aiClubs(w).find((x) => gks(x).length >= 2)
  assert.ok(k !== undefined, 'an AI club with two or more goalkeepers')
  const gs = gks(k)
  for (const c of gs.slice(1)) {
    setClub(w, c, null)
    c.contract = null
    c.freeSeasons = 0
  }
  const freeGks = Object.values(w.clones).filter((c) => c.clubId === null && eligible(c) && c.role === 'P')
  const inTalks = (scan: Scan) => { for (const c of freeGks) scan.talks.add(c.id) }
  const accept = (n: MarketNeed) => n.kind === 'role-minimum' && n.role === 'P'
  const ch = chain(s, k, base, accept, { setup: inTalks })
  assert.ok(ch.length >= 2, `club ${k}'s goalkeeper chain: ${ch.length}`)
  const p = ch[0]
  assert.ok(ch.every((c) => p.x.marketValueK <= c.x.marketValueK), `club ${k} tries the goalkeeper of the lowest market value ${p.x.id} first`)
  const gotP = firstTry(s, k, base, accept, inTalks)
  assert.equal(gotP?.x.id, p.x.id, `club ${k} with nobody listed tries ${p.x.id}, not ${gotP?.x.id}`)
  const q = ch[1]
  const listedQ: MarketDay = { ...base, listed: (c) => c.id === q.x.id }
  const gotQ = firstTry(s, k, listedQ, accept, inTalks)
  assert.equal(gotQ?.x.id, q.x.id, `club ${k} tries the listed goalkeeper ${q.x.id} before the cheaper ${p.x.id}, not ${gotQ?.x.id}`)
  const gotFree = firstTry(s, k, listedQ, accept)
  assert.ok(gotFree !== null && gotFree.x.clubId === null && gotFree.x.role === 'P',
    `club ${k} with a free goalkeeper available tries a free goalkeeper first, not ${gotFree?.x.id} (club ${gotFree?.x.clubId})`)
}
