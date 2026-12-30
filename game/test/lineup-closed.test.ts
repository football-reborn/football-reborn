// The lineup and tactics close at the season's end (game/e2e/lineup-closed.spec.ts UI-3462, UI-3463): lineupOpen is true in a
// window and on a matchday or cup day, false at the season's end; useTactics keeps a refusal at the version on screen and clears
// it when the career moves on.
import assert from 'node:assert/strict'
import test from 'node:test'

import { testCoach } from '../../packages/engine/test/synthetic-pack.ts'
import { lineupOpen } from '../src/app/offer.ts'
import { useCareer } from '../src/stores/career.ts'
import { useTactics } from '../src/stores/tactics.ts'
import type { Host } from '../src/worker/host.ts'
import type { CareerView, PhaseView } from '../src/worker/protocol.ts'
import { fixtureHost, resultOf, syntheticPack } from './fixture.ts'

let current: Host | null = null
let worker: StandInWorker | null = null
const subscribed = new Set<Host>()

/** The worker stand-in: each message goes to the current host, whose response comes back to `onmessage`. */
class StandInWorker {
  onmessage: ((e: { data: unknown }) => void) | null = null
  constructor() { worker = this }
  postMessage(message: unknown): void {
    const host = current
    if (!host) throw new Error('no current host')
    void host.handle(structuredClone(message)).then((r) => { this.onmessage?.({ data: structuredClone(r) }) })
  }
}

;(globalThis as unknown as { Worker: unknown }).Worker = StandInWorker

function use(host: Host): void {
  current = host
  if (subscribed.has(host)) return
  subscribed.add(host)
  host.onPush((p) => { if (host === current) worker?.onmessage?.({ data: structuredClone(p) }) })
}

test('lineupOpen is true in a window and on a matchday or cup day, false at the season\'s end', () => {
  const phase = (name: PhaseView['name']): PhaseView => ({ name, day: null, matchday: null })
  for (const name of ['summer-window', 'winter-window', 'matchday', 'cup-day'] as const) assert.equal(lineupOpen(phase(name)), true, name)
  for (const name of ['summary', 'youth-draft', 'draft'] as const) assert.equal(lineupOpen(phase(name)), false, name)
  assert.equal(lineupOpen(null), false)
})

test('useTactics keeps a refusal at the version on screen and clears it when the career version changes', { timeout: 120_000 }, async () => {
  const h = fixtureHost()
  use(h.host)
  useCareer.setState(useCareer.getInitialState(), true)
  useTactics.setState(useTactics.getInitialState(), true)
  const pack = syntheticPack()
  resultOf(await h.session({ type: 'new-career', clubId: pack.league.clubIds[3], seed: 'lineup-closed', coachId: testCoach(pack) }))
  const { career } = resultOf<{ career: CareerView }>(await h.command({ type: 'auto-complete-draft' }))
  useCareer.setState({ career })
  await useTactics.getState().open(career.version)
  assert.equal(useTactics.getState().error, null)

  // a command the engine refuses: one clone listed twice in the penalty takers
  const taker = useTactics.getState().view!.takers[0]!.clones[0]!.cloneId
  await useTactics.getState().setTakers('penalty', [taker, taker], new Map())
  const refused = useTactics.getState().error
  assert.ok(refused, 'the engine refused the takers list')
  assert.equal(refused.code, 'rejected')
  assert.equal(refused.reason, 'takers-invalid')

  // the refusal stays while the version on screen is the same
  await useTactics.getState().open(career.version)
  assert.deepEqual(useTactics.getState().error, refused)

  // the career moves on: a new version clears the refusal
  assert.equal(await useCareer.getState().command({ type: 'delegate', part: 'captains', on: true }), true)
  const next = useCareer.getState().career!
  assert.ok(next.version > career.version)
  await useTactics.getState().open(next.version)
  assert.equal(useTactics.getState().error, null)
})
