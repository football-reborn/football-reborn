// The UI's side of the worker protocol (runtime-design §11.2): increasing ids from 1, a promise per request settled by the response
// with its id, and the pushes handed to the listeners. `app/engine.ts` reloads the page once on `protocol/version`.
import {
  PROTOCOL_VERSION,
  type CommandBody, type ProtocolError, type Push, type Query, type Response, type ResultView, type SessionRequest,
} from './protocol.ts'

/** The part of a Worker the client uses, so tests can stand in a host. */
export interface WorkerPort {
  postMessage(message: unknown): void
  onmessage: ((e: { data: unknown }) => void) | null
}

export type ClientRequest =
  | { kind: 'session'; body: SessionRequest }
  | { kind: 'command'; body: CommandBody }
  | { kind: 'query'; body: Query }
  | { kind: 'cancel' }

/** A request the worker answered with an error. */
export class EngineError extends Error {
  error: ProtocolError
  constructor(error: ProtocolError) {
    super(`${error.code}/${error.reason}`)
    this.error = error
  }
}

export class EngineClient {
  #worker: WorkerPort
  #nextId = 1
  #pending = new Map<number, { resolve: (r: ResultView) => void; reject: (e: EngineError) => void }>()
  #listeners: ((p: Push) => void)[] = []

  constructor(worker: WorkerPort) {
    this.#worker = worker
    worker.onmessage = (e) => this.#receive(e.data as Response | Push)
  }

  request(req: ClientRequest): Promise<ResultView> {
    const id = this.#nextId++
    return new Promise((resolve, reject) => {
      this.#pending.set(id, { resolve, reject })
      this.#worker.postMessage({ v: PROTOCOL_VERSION, id, ...req })
    })
  }

  onPush(cb: (p: Push) => void): void {
    this.#listeners.push(cb)
  }

  #receive(message: Response | Push): void {
    if ('push' in message) {
      for (const cb of this.#listeners) cb(message)
      return
    }
    const waiting = this.#pending.get(message.id)
    if (!waiting) return
    this.#pending.delete(message.id)
    if (message.ok) waiting.resolve(message.result)
    else waiting.reject(new EngineError(message.error))
  }
}
