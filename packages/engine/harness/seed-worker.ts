// a balance worker (threads.ts). It rebuilds the pack index from the runtime pack it is started with, then plays each job it
// is sent, as the serial run would on the calling thread, and posts the result back; null closes it. A long run's result carries
// the thread CPU of each of its season ends, which the calling thread hands to onRollover.
import { parentPort, workerData } from 'node:worker_threads'

import { playCareer } from './long.ts'
import { playSeason, seasonMetrics, worldSeason } from './metrics.ts'
import type { SeedJob, SeedWorkerInput } from './threads.ts'
import { buildPackIndex } from '../src/index.ts'

const input = workerData as SeedWorkerInput
const pack = buildPackIndex(input.runtime, input.fingerprint)

parentPort!.on('message', (job: SeedJob | null) => {
  if (job === null) { parentPort!.close(); return }
  if (job.kind === 'season') parentPort!.postMessage(seasonMetrics(playSeason(pack, String(job.seed))))
  else if (job.kind === 'world') parentPort!.postMessage(worldSeason(pack, input.clubs!, job.seed, input.size))
  else {
    const rollovers: number[] = []
    const facts = playCareer(pack, String(job.seed), input.years!, job.run, undefined, input.clubs, (ms) => rollovers.push(ms), input.size)
    parentPort!.postMessage({ facts, rollovers })
  }
})
