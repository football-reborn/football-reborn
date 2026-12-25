// Executes specs/almanac.tsv against packages/contract. Inputs come from each row's `when`,
// expectations from its `expect`.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  ALMANAC_CLUBS_FILE, ALMANAC_VERSION, almanacBlockFile, awardSeason, clubsPlayedFor, settleSeasons, validateAlmanacBlock, validateAlmanacClubs,
  validateAlmanacIndex, type AlmanacBlock, type AlmanacClubs, type AlmanacIndex,
} from '../../packages/contract/src/index.ts'
import type { RowExecutors, SpecRow } from '../../scripts/conformance.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const ALMANAC = path.join(ROOT, 'build/almanac')
const readJson = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'))
const blockFiles = () => fs.readdirSync(ALMANAC).filter((f) => /^\d{3,}\.json$/.test(f))

function yearRow(row: SpecRow) {
  const [, country, season, half] = /^a row at ([A-Z]{3}) labelled (\d{4}) with months that (close|open) the season$/.exec(row.when)!
  const { rows } = settleSeasons([{ season, club: 1, apps: 5, source: 'table' }], [], () => country, () => ({ half: half === 'close' ? 'spring' : 'autumn' }))
  assert.deepEqual(rows.map((r) => r.season), [row.expect])
}

function supercup(row: SpecRow) {
  const [, name, season] = /^(.+) (\d{4})$/.exec(row.when)!
  assert.equal(awardSeason(name, season), row.expect)
}

function twinRows(row: SpecRow) {
  const [, country, held, year, apps, goals] = /^rows at ([A-Z]{3}) (\S+) and (\d{4}) closing it, both (\d+) apps and (\d+) goals$/.exec(row.when)!
  const twin = (season: string) => ({ season, club: 1, apps: Number(apps), goals: Number(goals), source: 'table' })
  const { rows } = settleSeasons([twin(held), twin(year)], [], () => country, (r) => (r.season === year ? { half: 'spring' } : undefined))
  assert.deepEqual(rows.map((r) => `${r.season} ${r.apps} ${r.goals}`), [row.expect])
}

const block = (season: object): AlmanacBlock => ({
  almanacVersion: ALMANAC_VERSION, block: '000',
  legends: [{ id: 1, seasons: [season as AlmanacBlock['legends'][0]['seasons'][0]], stays: [], national: [], awards: [] }],
})

function rejected(season: object, row: SpecRow) {
  assert.ok(validateAlmanacBlock(block(season)).some((e) => `rejected: ${e.code}` === row.expect), row.expect)
}

function seasonRow(row: SpecRow) {
  const errors = validateAlmanacBlock(block(JSON.parse(row.when.replace(/^season /, ''))))
  if (row.expect === 'accepted') assert.deepEqual(errors, [])
  else assert.ok(errors.some((e) => `rejected: ${e.code}` === row.expect), row.expect)
}

const packIds = () => (readJson(path.join(ROOT, 'build/runtime-pack.json')).players as { id: number }[]).map((p) => p.id)

export const rows: RowExecutors = {
  'ALM-010': (row) => rejected({ season: '1995/96', clubName: 'Lucento', apps: 30, source: 'table', rating: 90 }, row),
  'ALM-011': (row) => rejected({ season: '1995/96', clubName: 'Lucento', apps: 30, source: 'period' }, row),
  'ALM-012': () => {
    const pack = readJson(path.join(ROOT, 'build/runtime-pack.json')) as { clubs: { id: number }[]; players: { id: number }[] }
    const clubs = new Set<number>(pack.clubs.map((c) => c.id))
    const index: AlmanacIndex = readJson(path.join(ALMANAC, 'index.json'))
    assert.deepEqual(validateAlmanacIndex(index), [])
    assert.equal(index.legends, pack.players.length)
    assert.equal(blockFiles().length, index.blocks.length)
    const legends = blockFiles().flatMap((file) => {
      const block: AlmanacBlock = readJson(path.join(ALMANAC, file))
      assert.deepEqual(validateAlmanacBlock(block, clubs), [], file)
      return block.legends
    })
    assert.deepEqual(new Set(legends.map((l) => l.id)), new Set(pack.players.map((p) => p.id)), 'the blocks hold the pack legends')
    const played: AlmanacClubs = readJson(path.join(ALMANAC, ALMANAC_CLUBS_FILE))
    assert.deepEqual(validateAlmanacClubs(played, new Set(legends.map((l) => l.id)), clubs), [], ALMANAC_CLUBS_FILE)
    assert.equal(played.sourceGeneratedAt, index.sourceGeneratedAt)
    for (const l of legends) assert.deepEqual(played.legends[String(l.id)], clubsPlayedFor(l), `legend ${l.id}`)
  },
  'ALM-013': () => {
    const index: AlmanacIndex = readJson(path.join(ALMANAC, 'index.json'))
    const held = new Map(blockFiles().map((f) => [f, new Set((readJson(path.join(ALMANAC, f)) as AlmanacBlock).legends.map((l) => l.id))]))
    for (const id of packIds()) assert.ok(held.get(almanacBlockFile(index, id) ?? '')?.has(id), `legend ${id}`)
  },
  'ALM-015': seasonRow,
  'ALM-016': seasonRow,
  'ALM-017': (row) => {
    const [, year, award] = /^national year (\{.*\}) and award (\{.*\})$/.exec(row.when)!
    const held = { ...block({ season: '1995/96', clubName: 'Lucento', source: 'period' }) }
    held.legends[0].national = [{ team: 'Italy', years: [JSON.parse(year)] }]
    held.legends[0].awards = [JSON.parse(award)]
    assert.deepEqual(validateAlmanacBlock(held), [])
  },
  'ALM-018': seasonRow,
  'ALM-024': yearRow,
  'ALM-025': yearRow,
  'ALM-026': yearRow,
  'ALM-027': yearRow,
  'ALM-028': yearRow,
  'ALM-029': yearRow,
  'ALM-030': supercup,
  'ALM-031': supercup,
  'ALM-032': supercup,
  'ALM-033': supercup,
  'ALM-034': supercup,
  'ALM-035': supercup,
  'ALM-036': supercup,
  'ALM-037': twinRows,
  'ALM-038': seasonRow,
  'ALM-039': seasonRow,
  'ALM-022': (row) => {
    const held = block({ season: '2000/01', clubName: 'Isarburg', source: 'period' })
    held.legends[0].awards = [JSON.parse(/^award (\{.*\})$/.exec(row.when)![1])]
    assert.deepEqual(validateAlmanacBlock(held), [])
  },
}
