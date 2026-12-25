// The game's worker in a Node worker thread: the browser's worker globals stood in by worker_threads, and the two files the worker
// fetches from /data/ read from disk, then engine.worker.ts loaded as it is. node.ts starts it.
import { readFileSync } from 'node:fs'
import { parentPort, workerData } from 'node:worker_threads'

const files: Record<string, string> = workerData.files
const scope = globalThis as unknown as { onmessage: ((e: { data: unknown }) => void) | null; postMessage(message: unknown): void; fetch: typeof fetch }
scope.fetch = async (input) => {
  const path = files[String(input)]
  return path ? new Response(readFileSync(path)) : new Response(null, { status: 404 })
}
scope.postMessage = (message) => parentPort!.postMessage(message)
parentPort!.on('message', (data) => scope.onmessage?.({ data }))
await import('../worker/engine.worker.ts')
