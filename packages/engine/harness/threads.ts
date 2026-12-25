// the balance's independent careers on worker threads. runSeasons, runWorldSeasons and runLong hand each seed to a pool
// of threads (seed-worker.ts), each holding its own pack index, and take the results back in seed order, so the reports are
// byte-identical to a serial run's. The thread count is the one asked for (--workers or BALANCE_WORKERS), else as many as the
// cores and the memory allow: up to defaultWorkers() (4, leaving two cores free) and no more than the memory left divided by
// one career's peak (THREAD_BYTES); 1 plays every seed on the calling thread.
import os from 'node:os'
import v8 from 'node:v8'
import { Worker } from 'node:worker_threads'

import type { AlmanacClubs } from '@football-reborn/contract'
import type { PackIndex, WorldSize } from '../src/index.ts'

const GB = 2 ** 30

/**
 * The memory one thread takes at its peak, by the kind of career it plays, rounded up from capped.sh's peaks: a
 * fixture season (0.5 GB on one thread, 0.3 GB more a thread), a four-league season (0.67 GB, 0.5 GB more a thread), a fixture
 * long run and a world long run (3.3–3.7 GB on one thread at 25 seasons).
 */
export const THREAD_BYTES = { season: 0.6 * GB, world: 1 * GB, long: 1 * GB, worldLong: 3.7 * GB } as const

/** The default worker count of every balance mode: up to 4, leaving two cores free. */
export const defaultWorkers = (): number => Math.max(1, Math.min(4, os.availableParallelism() - 2))

/** The memory this process may still take: the system's available memory, under the scope's limit when one is set (capped.sh). */
export const freeBytes = (): number => Math.min(os.freemem(), process.availableMemory())

/**
 * The thread count for `jobs` careers of `bytes` each: the count asked for, else the cores' (defaultWorkers) and the memory's
 * (`free` / `bytes`), never under 1 nor above the jobs.
 */
export function threadCount(opts: { jobs: number; bytes: number; requested?: number; cores?: number; free?: number }): number {
  const cap = opts.requested ?? Math.min(opts.cores ?? defaultWorkers(), Math.floor((opts.free ?? freeBytes()) / opts.bytes))
  return Math.max(1, Math.min(cap, opts.jobs))
}

/** A worker count from BALANCE_WORKERS, or undefined; anything but a positive integer is refused. */
export function workersFromEnv(env: Readonly<Record<string, string | undefined>> = process.env): number | undefined {
  const v = env.BALANCE_WORKERS
  if (v === undefined || v === '') return undefined
  const n = Number(v)
  if (!Number.isSafeInteger(n) || n < 1) throw new RangeError(`BALANCE_WORKERS needs a positive integer, got ${v}`)
  return n
}

/** One career for a worker: a fixture season, a four-league season, or a long run of `years` seasons. */
export type SeedJob = { kind: 'season'; seed: number } | { kind: 'world'; seed: number } | { kind: 'long'; seed: number; run: number }

/** What a worker is started with: the runtime pack and its fingerprint (it rebuilds the index), and what every job shares. */
export interface SeedWorkerInput { harnessSeeds: true; runtime: PackIndex['pack']; fingerprint: string; clubs?: AlmanacClubs; size?: WorldSize; years?: number }

/**
 * Plays `jobs` on `threads` worker threads and returns their results in the jobs' order; `onDone` hears of each as it ends, in
 * any order. A failing job stops every worker and rejects.
 */
export async function onThreads<T>(opts: {
  pack: PackIndex; jobs: readonly SeedJob[]; threads: number; clubs?: AlmanacClubs; size?: WorldSize; years?: number
  onDone?: (result: T, index: number, done: number) => void
}): Promise<T[]> {
  const input: SeedWorkerInput = {
    harnessSeeds: true, runtime: opts.pack.pack, fingerprint: opts.pack.fingerprint,
    ...(opts.clubs ? { clubs: opts.clubs } : {}), ...(opts.size ? { size: opts.size } : {}), ...(opts.years ? { years: opts.years } : {}),
  }
  // a worker gets the main thread's heap limit, so a career that fits there fits in a worker
  const maxOldGenerationSizeMb = Math.ceil(v8.getHeapStatistics().heap_size_limit / 2 ** 20)
  const results: T[] = new Array(opts.jobs.length)
  const workers: Worker[] = []
  let next = 0, done = 0, failed = false
  await Promise.all(Array.from({ length: Math.max(1, Math.min(opts.threads, opts.jobs.length)) }, () => new Promise<void>((resolve, reject) => {
    const w = new Worker(new URL('./seed-worker.ts', import.meta.url), { workerData: input, resourceLimits: { maxOldGenerationSizeMb } })
    workers.push(w)
    let index = -1
    const send = () => {
      index = !failed && next < opts.jobs.length ? next++ : -1
      w.postMessage(index < 0 ? null : opts.jobs[index])
    }
    w.on('message', (result: T) => {
      results[index] = result
      done++
      opts.onDone?.(result, index, done)
      send()
    })
    w.on('error', (e) => {
      failed = true
      for (const other of workers) if (other !== w) void other.terminate()
      reject(e)
    })
    w.on('exit', (code) => (code === 0 || failed ? resolve() : reject(new Error(`a balance worker exited with code ${code}`))))
    send()
  })))
  if (done !== opts.jobs.length) throw new Error(`the balance workers ended ${done} of ${opts.jobs.length} careers`)
  return results
}
