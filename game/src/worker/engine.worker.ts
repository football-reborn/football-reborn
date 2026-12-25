// The worker's entry (runtime-design §11.5): binds the host to the worker's messages. The runtime pack, the Almanac's clubs.json
// and its blocks, the official almanac's pin and the blocklist of community almanacs are served under /data/ (scripts/game.sh
// copies them to game/public/data/); `yieldToLoop` is a MessageChannel round trip, so a `cancel` or a query posted during
// `simulate-to` is read between two steps. The next window day is computed LOOKAHEAD_DELAY_MS after an answer, once the queries the
// UI sends on that answer have been served. The careers are saved to IndexedDB (idb-store.ts), opened on the first save request; a
// browser that refuses storage leaves the careers unsaved. The community DNA banks downloaded are kept gzipped in their own
// IndexedDB database (bank-store.ts).
import { APP, ownFile } from './release.ts'
import { idbBankStore } from '../persistence/bank-store.ts'
import { openIdbStore } from '../persistence/idb-store.ts'
import { assertOutgoing, createHost } from './host.ts'
import { createAlmanacLoader } from './almanac-loader.ts'
import { createAlmanacSource, indexedDbStore } from './almanac-source.ts'
import { loadClubs, loadPack } from './pack-loader.ts'

const PACK_URL = APP ? '/data/runtime-pack.json' : ownFile('/data/runtime-pack.json.gz') // the APK holds it unpacked
const CLUBS_URL = ownFile('/data/clubs.json')
const ALMANAC_URL = '/data/almanac'
/**
 * the official almanac's pin and the blocklist under /data; the local almanac only in a build
 * that serves one (scripts/game.sh sets VITE_LOCAL_ALMANAC_URL); a build that serves none carries neither it nor its address.
 */
const LOCAL_ALMANAC_URL: string | null = import.meta.env?.VITE_LOCAL_ALMANAC_URL || null
const LOOKAHEAD_DELAY_MS = 300

const scope = globalThis as unknown as { onmessage: ((e: { data: unknown }) => void) | null; postMessage(message: unknown): void }

const channel = new MessageChannel()
const waiting: (() => void)[] = []
channel.port1.addEventListener('message', () => waiting.shift()?.())
channel.port1.start()

const host = createHost({
  loadPack: (onProgress) => loadPack(PACK_URL, onProgress),
  loadClubs: () => loadClubs(CLUBS_URL),
  loadAlmanacLegend: createAlmanacLoader(ALMANAC_URL),
  almanacs: createAlmanacSource({ fetch: (input, init) => fetch(input, init), base: '/data', localUrl: LOCAL_ALMANAC_URL, store: indexedDbStore() }),
  randomSeed: () => Array.from(crypto.getRandomValues(new Uint32Array(2)), (n) => n.toString(36)).join(''),
  yieldToLoop: () => new Promise<void>((resolve) => {
    waiting.push(resolve)
    channel.port2.postMessage(null)
  }),
  beforeLookAhead: () => new Promise<void>((resolve) => setTimeout(resolve, LOOKAHEAD_DELAY_MS)),
  store: openIdbStore(),
  banks: idbBankStore(),
  now: () => new Date().toISOString(),
})
/** In a dev build every message is checked against the protocol and the view allow-list before it leaves (P3). */
const post = (message: Parameters<typeof assertOutgoing>[0]) => {
  if (import.meta.env?.DEV) assertOutgoing(message)
  scope.postMessage(message)
}
host.onPush(post)
scope.onmessage = (e) => {
  void host.handle(e.data).then(post)
}
