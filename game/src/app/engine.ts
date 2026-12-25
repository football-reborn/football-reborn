// The worker and its client (runtime-design §11, §12.3): one engine worker for the page. A `protocol/version` error reloads the
// page once; a second one in the same tab is left to the screen.
import { EngineClient, EngineError, type ClientRequest } from '../worker/client.ts'
import type { ResultView } from '../worker/protocol.ts'

let client: EngineClient | null = null

/** The page's engine client, starting the worker on first use. */
export function engine(): EngineClient {
  client ??= new EngineClient(new Worker(new URL('../worker/engine.worker.ts', import.meta.url), { type: 'module' }) as never)
  return client
}

const RELOADED = 'fr-protocol-reloaded'

/** A request through the client; on `protocol/version` the page reloads once. */
export async function request<T extends ResultView>(req: ClientRequest): Promise<T> {
  try {
    return (await engine().request(req)) as T
  } catch (e) {
    if (e instanceof EngineError && e.error.code === 'protocol' && e.error.reason === 'version') {
      let again = false
      try { again = sessionStorage.getItem(RELOADED) === '1'; sessionStorage.setItem(RELOADED, '1') } catch { /* storage refused */ }
      if (!again) location.reload()
    }
    throw e
  }
}
