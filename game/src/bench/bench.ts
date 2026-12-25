// The bench page: drives the game's own worker with one `bench` request, a career of the four-league world played `?seasons=`
// seasons (10 by default) by WM-114's user policy, and shows §19.8's operations as a table and as text to copy. The page is served
// on plain http on the tailnet address, so the clipboard falls back to a selected text area.
import { EngineClient, EngineError } from '../worker/client.ts'
import { MAX_BENCH_SEASONS, type BenchResult } from '../worker/protocol.ts'
import { keepAwake } from '../app/awake.ts'
import { formatBytes, formatMs, reportRows, reportText, type BenchPartial } from './report.ts'

const params = new URLSearchParams(location.search)
const asked = Number(params.get('seasons') ?? 10)
const seasons = Number.isInteger(asked) && asked >= 1 && asked <= MAX_BENCH_SEASONS ? asked : 10
const seed = params.get('seed') || '1'

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const status = (text: string) => { el('status').textContent = text }
el('what').textContent = `Seed ${seed}, ${seasons} season${seasons === 1 ? '' : 's'}. Change them with ?seasons= and ?seed= in the address.`

const started = performance.now()
const elapsed = () => `${Math.round((performance.now() - started) / 1000)} s`
let progress = 'Loading the pack'
const awake = keepAwake()

// A run is invalid when the page left the foreground or the screen went off while it ran: the browser then holds back the
// worker's and the page's timers and the times include the suspended minutes. Once invalid it stays invalid.
const TICK_MS = 1000
const GAP_MS = 5000
const invalid: string[] = []
const markInvalid = (why: string) => {
  invalid.push(`${why} after ${elapsed()}`)
  el('invalid').textContent = `This run is invalid: ${why}. Its times include the time the page was suspended. Restart it with this page in front and the screen on.`
  el('invalid').hidden = false
  el('restart').hidden = false
  paint()
}
el<HTMLButtonElement>('restart').onclick = () => location.reload()
document.addEventListener('visibilitychange', () => { if (document.hidden && !finished) markInvalid('the page went to the background or the screen went off') })
let lastTick = performance.now()
let finished = false
const timer = setInterval(() => {
  const t = performance.now()
  if (!finished && t - lastTick > GAP_MS) markInvalid(`the page was not running for ${Math.round((t - lastTick) / 1000)} s`)
  lastTick = t
  status(`${progress} (${elapsed()})`)
}, TICK_MS)

let latest: BenchPartial | null = null
let played = 0
let final: BenchResult | null = null
const paint = () => { if (latest) render(latest) }

function render(r: BenchResult | BenchPartial): void {
  const table = document.createElement('table')
  const head = table.createTHead().insertRow()
  table.createCaption().textContent = 'Times in ms. A maximum within the tablet budget is green, one over it red.'
  for (const h of ['Operation', 'Count', 'Median', 'p90', 'Max', 'Tablet budget']) {
    const th = document.createElement('th')
    th.textContent = h
    head.append(th)
  }
  const body = table.createTBody()
  for (const row of reportRows(r)) {
    const tr = body.insertRow()
    const cells = [row.label, String(row.count), formatMs(row.median), formatMs(row.p90), formatMs(row.max),
      row.budgetMs === null ? '-' : formatMs(row.budgetMs)]
    cells.forEach((text, i) => {
      const td = tr.insertCell()
      td.textContent = text
      if (i === 4 && row.withinBudget !== null) td.className = row.withinBudget ? 'yes' : 'no'
    })
  }
  el('table').replaceChildren(table)
  el('table').hidden = false
  el('facts').textContent = 'saveJsonBytes' in r
    ? `Worker heap ${formatBytes(r.heapBytes)}. Save at season ${r.bench.seasons}: ${formatBytes(r.saveJsonBytes)} JSON, ${formatBytes(r.saveGzipBytes)} gzip.`
    : `${played} of ${r.bench.seasons} seasons played. The heap and the save are measured at the end.`
  const area = el<HTMLTextAreaElement>('report')
  // after every season and every invalid mark, so Copy report holds what the page shows at that moment
  area.value = reportText(r, { device: navigator.userAgent, date: new Date().toISOString(), cores: navigator.hardwareConcurrency, invalid, played })
  area.hidden = false
  const copy = el<HTMLButtonElement>('copy')
  copy.disabled = false
  copy.onclick = async () => {
    const text = area.value
    let done = false
    try {
      if (navigator.clipboard) { await navigator.clipboard.writeText(text); done = true }
    } catch { /* not a secure context: fall back below */ }
    if (!done) {
      area.focus()
      area.select()
      done = document.execCommand('copy')
    }
    el('copied').textContent = done ? 'Copied.' : 'Select the text below and copy it.'
  }
}

const client = new EngineClient(new Worker(new URL('../worker/engine.worker.ts', import.meta.url), { type: 'module' }) as never)
client.onPush((p) => {
  if (p.push === 'pack-progress') progress = `Loading the pack: ${p.stage}`
  if (p.push === 'bench-progress') {
    played = p.season
    progress = `Season ${p.season} of ${p.seasons} played`
    latest = { bench: { seed, seasons }, packLoadMs: p.packLoadMs, ops: p.ops }
    paint()
  }
})
progress = 'Loading the pack'
client.request({ kind: 'session', body: { type: 'bench', seed, seasons } }).then(
  (r) => {
    clearInterval(timer)
    finished = true
    awake.stop()
    final = r as BenchResult
    status(invalid.length ? `Finished in ${elapsed()}, but the run is invalid` : `Done in ${elapsed()}`)
    render(final)
  },
  (e: unknown) => {
    clearInterval(timer)
    finished = true
    awake.stop()
    status(`The bench stopped: ${e instanceof EngineError ? e.message : String(e)}`)
  },
)
