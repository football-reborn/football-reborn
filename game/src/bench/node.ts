// The bench in Node's worker: `make game-bench SEASONS=n SEED=s` runs the game's worker in a worker thread on the official
// almanac's game data of build/ (the runtime pack and build/almanac/clubs.json, `make runtime-pack`), sends it the bench page's
// request and prints the report; the result as JSON goes to reports/bench/ with the load average before and after.
import { mkdirSync, writeFileSync } from 'node:fs'
import { cpus, loadavg } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Worker } from 'node:worker_threads'

import { EngineClient } from '../worker/client.ts'
import type { BenchResult } from '../worker/protocol.ts'
import { reportText } from './report.ts'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const seasons = Number(process.env.SEASONS ?? 1), seed = process.env.SEED || '1'
const files = {
  '/data/runtime-pack.json.gz': process.env.RUNTIME_PACK ?? path.join(root, 'build/runtime-pack.json.gz'),
  '/data/clubs.json': process.env.ALMANAC_CLUBS ?? path.join(root, 'build/almanac/clubs.json'),
  '/data/official-almanac.json': path.join(root, 'game/official-almanac.json'),
  '/data/almanac-blocklist.json': path.join(root, 'game/almanac-blocklist.json'),
}
const worker = new Worker(new URL('./node-worker.ts', import.meta.url), { workerData: { files } })
const port = { postMessage: (m: unknown) => worker.postMessage(m), onmessage: null as ((e: { data: unknown }) => void) | null }
worker.on('message', (data) => port.onmessage?.({ data }))
const client = new EngineClient(port)
client.onPush((p) => { if (p.push === 'bench-progress') console.error(`season ${p.season} of ${p.seasons} played, load ${loadavg()[0].toFixed(1)}`) })

const loadBefore = loadavg()
const r = await client.request({ kind: 'session', body: { type: 'bench', seed, seasons } }) as BenchResult
const loadAfter = loadavg()
const text = reportText(r, { device: `Node ${process.version}, worker thread`, date: new Date().toISOString(), cores: cpus().length })
console.log(text)
console.log(`Load average before ${loadBefore.map((x) => x.toFixed(1)).join(' ')}, after ${loadAfter.map((x) => x.toFixed(1)).join(' ')}`)
const out = path.join(root, 'reports/bench')
mkdirSync(out, { recursive: true })
writeFileSync(path.join(out, `node-${seed}-${seasons}.json`), JSON.stringify({ ...r, loadBefore, loadAfter }, null, 2))
await worker.terminate()
