// A host on the engine's synthetic pack for the game's tests and the protocol spec rows: every response and push is kept,
// `send` numbers the requests, and `answer` replies to the first pending decision as the balance harness does, walking away
// from a negotiation's reply.
import { ALMANAC_VERSION } from '@football-reborn/contract'
import type { RuntimeFictionalClub } from '@football-reborn/contract'
import { buildPackIndex, type Decision, type PackIndex } from '@football-reborn/engine'

import type { AlmanacSource } from '../src/worker/almanac-source.ts'
import { createHost, type HostDeps } from '../src/worker/host.ts'
import type { CommandBody, Push, Request, Response, SessionRequest } from '../src/worker/protocol.ts'
import { syntheticRuntimePack } from '../../packages/engine/test/synthetic-pack.ts'

let cached: PackIndex | undefined
export const syntheticPack = (): PackIndex => (cached ??= buildPackIndex(syntheticRuntimePack(), 'synthetic'))

let fourAreas: PackIndex | undefined
/** The synthetic pack with 50 clubs in each of the four areas of WM-124, heritage 0…9 by id, as world-draw.test.ts builds it: a world draws on it. */
export function fourAreaPack(): PackIndex {
  if (fourAreas) return fourAreas
  const base = syntheticRuntimePack(), template = base.fictionalClubs[0]
  const fictionalClubs: RuntimeFictionalClub[] = [['ITA', 'ESP'], ['ENG', 'FRA'], ['GER', 'SWE'], ['BRA', 'ARG']].flatMap((countries, area) =>
    Array.from({ length: 50 }, (_, i) => {
      const id = 5000 + area * 100 + i
      return { ...template, id, name: `Area ${area} club ${i}`, country: countries[i % 2], originals: [id - 4000, id - 3000], heritage: i % 10, competition: undefined }
    }))
  return (fourAreas = buildPackIndex({ ...base, fictionalClubs }, 'four-areas'))
}

export const nextTurn = () => new Promise<void>((resolve) => setImmediate(resolve))

/** the fixture's almanac sources: an invented official pin, an empty blocklist, and no network for the rest. */
export const FIXTURE_PIN = {
  repo: 'fixture-org/official-almanac', commit: 'a'.repeat(40), fingerprint: `sha256:${'b'.repeat(64)}`, name: 'Fixture Official Almanac',
  version: 'v1.0', description: 'An invented almanac for the tests.',
}
/** The record a career started on the fixture's official almanac keeps in `world.almanac`, as the host builds it from the pin. */
export const FIXTURE_RECORD = {
  name: FIXTURE_PIN.name, repo: FIXTURE_PIN.repo, commit: FIXTURE_PIN.commit, fingerprint: FIXTURE_PIN.fingerprint,
  version: FIXTURE_PIN.version, description: FIXTURE_PIN.description,
}
export const offlineAlmanacs = (): AlmanacSource => ({
  official: async () => FIXTURE_PIN,
  blocklist: async () => [],
  search: async () => ({ ok: false, reason: 'offline' }),
  checked: async (repo) => ({ ok: false, message: `${repo} could not be reached` }),
  latest: async (repo) => ({ ok: false, message: `${repo} could not be reached` }),
  commit: async () => { throw new TypeError('fetch failed') },
  build: async () => { throw new TypeError('fetch failed') },
  localBuild: null,
})

export function fixtureHost(deps: Partial<HostDeps> = {}) {
  const pushes: Push[] = []
  const responses: Response[] = []
  const host = createHost({
    loadPack: async (onProgress) => {
      for (const stage of ['fetch', 'decompress', 'parse', 'index'] as const) { onProgress(stage, false); onProgress(stage, true) }
      return syntheticPack()
    },
    loadClubs: async () => ({ almanacVersion: ALMANAC_VERSION, sourceGeneratedAt: 'synthetic', legends: {} }),
    loadAlmanacLegend: async () => null,
    almanacs: offlineAlmanacs(),
    randomSeed: () => 'random-seed',
    yieldToLoop: nextTurn,
    beforeLookAhead: nextTurn,
    ...deps,
  })
  host.onPush((p) => pushes.push(p))
  let id = 0
  const send = async (message: Omit<Request, 'v' | 'id'> | Record<string, unknown>): Promise<Response> => {
    const r = await host.handle({ v: 1, id: ++id, ...message })
    responses.push(r)
    return r
  }
  const session = (body: SessionRequest) => send({ kind: 'session', body })
  const command = (body: CommandBody) => send({ kind: 'command', body })
  const query = (body: Record<string, unknown>) => send({ kind: 'query', body })
  return { host, pushes, responses, send, session, command, query }
}

/** The command that answers a decision. */
export function answer(d: Decision): CommandBody {
  switch (d.kind) {
    case 'draft-pick': return { type: 'auto-complete-draft' }
    case 'lineup-invalid': return { type: 'auto-pick-lineup', rotation: true }
    case 'youth-pick': return { type: 'auto-draft-youth' }
    case 'job-offer': return { type: 'accept-offer', offerId: d.offerId }
    case 'negotiation-reply': return { type: 'walk-away', negotiationId: d.negotiationId }
    case 'squad-illegal': throw new Error('the fixture cannot answer squad-illegal')
    case 'choose-coach': throw new Error('the fixture cannot answer choose-coach without the world')
    case 'squad-short': return { type: 'auto-sign-emergency' }
    case 'sale-order': return { type: 'choose-forced-sale', cloneId: d.cloneIds[0] }   // WM-241
    case 'purchases-over-budget': return { type: 'settle-purchases', buy: [], wait: d.negotiationIds }
    case 'wait-request': return { type: 'answer-wait', negotiationId: d.negotiationId, yes: true }
  }
}

/** The response's result, failing on an error response. */
export function resultOf<T = Record<string, unknown>>(r: Response): T {
  if (!r.ok) throw new Error(`request failed: ${r.error.code}/${r.error.reason}`)
  return r.result as T
}
