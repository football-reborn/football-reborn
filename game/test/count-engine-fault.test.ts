// an engine fault in the career store counts one error in the anonymous statistics; no DB, no network.
import assert from 'node:assert/strict'
import test from 'node:test'

import { TEST_ENV } from './settings.ts'

const PLAY_ORIGIN = new URL(TEST_ENV.PLAY_URL!).origin

class FakeWorker {
  onmessage: ((e: { data: unknown }) => void) | null = null
  constructor(_url: URL, _options?: unknown) {}
  postMessage(message: unknown): void {
    const m = message as { id?: number }
    queueMicrotask(() => {
      this.onmessage?.({ data: { v: 1, id: m.id, ok: false, error: { code: 'engine-fault', reason: 'exception' } } })
    })
  }
}

test('an engine fault in the career store counts an error, and no error text is kept', async () => {
  const g = globalThis as Record<string, unknown>
  const store = new Map<string, string>([['fr-notice', 'accepted']])
  const before = { Worker: g.Worker, localStorage: g.localStorage, location: g.location, online: g.__GAME_ONLINE__ }
  g.__GAME_ONLINE__ = true
  g.Worker = FakeWorker
  g.location = { origin: PLAY_ORIGIN, hostname: 'localhost' }
  g.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, String(v)) },
    removeItem: (k: string) => { store.delete(k) },
  }
  try {
    const { useCareer } = await import('../src/stores/career.ts')
    const ok = await useCareer.getState().command({} as never)
    assert.equal(ok, false)
    assert.equal(useCareer.getState().error?.code, 'engine-fault')
    const state = JSON.parse(store.get('fr-count') ?? '{}') as { days?: { errors?: number }[] }
    assert.equal(state.days?.[0]?.errors, 1)
    assert.equal(JSON.stringify(state).includes('exception'), false, 'the reason is not stored')
  } finally {
    if (before.Worker === undefined) delete g.Worker
    else g.Worker = before.Worker
    if (before.localStorage === undefined) delete g.localStorage
    else g.localStorage = before.localStorage
    if (before.location === undefined) delete g.location
    else g.location = before.location
    if (before.online === undefined) delete g.__GAME_ONLINE__
    else g.__GAME_ONLINE__ = before.online
  }
})
