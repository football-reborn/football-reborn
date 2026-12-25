// Node-only entry: validate a content pack file and write its runtime pack.
// node packages/contract/src/write.ts <content-pack.json> <runtime-pack.json> [almanac dir]
// It writes the runtime pack and its.gz beside it, with each legend's career end when the Almanac's directory is given (WM-189).
import fs from 'node:fs'
import path from 'node:path'
import { gzipSync } from 'node:zlib'

import { validateAlmanacBlock, validateAlmanacIndex, type AlmanacBlock, type AlmanacIndex, type AlmanacLegend } from './almanac.ts'
import { ALMANAC_CLUBS_FILE, validateAlmanacClubs, type AlmanacClubs } from './almanac-clubs.ts'
import { buildRuntimePack, type RuntimeAlmanac } from './runtime.ts'
import type { ContentPack, ContractError } from './schema.ts'
import { validateContentPack } from './validate.ts'

export type WriteResult = { ok: true; bytes: number; gzipBytes: number } | { ok: false; errors: ContractError[] }

/**
 * The Almanac of `dir` as the runtime pack reads it: the year of its `sourceGeneratedAt` and each legend by id. Throws
 * on a file that cannot be read or that breaks the Almanac rules (validateAlmanacIndex, validateAlmanacBlock).
 */
export function readAlmanac(dir: string): RuntimeAlmanac {
  const read = (name: string): unknown => JSON.parse(fs.readFileSync(path.join(dir, `${name}.json`), 'utf8'))
  const index = read('index') as AlmanacIndex
  const errors = validateAlmanacIndex(index)
  const legends = new Map<number, AlmanacLegend>()
  for (const entry of errors.length ? [] : index.blocks) {
    const block = read(entry.block) as AlmanacBlock
    errors.push(...validateAlmanacBlock(block))
    for (const legend of Array.isArray(block.legends) ? block.legends : []) legends.set(legend.id, legend)
  }
  if (errors.length) throw new Error(`${dir}: ${errors.length} Almanac error(s), first: ${errors[0].message}`)
  return { today: Number(index.sourceGeneratedAt.slice(0, 4)), legends }
}

/**
 * Writes the runtime pack and its gzip copy `<outPath>.gz` only when the content pack is valid, with each legend's career end
 * when `almanacDir` is given; a rejected pack or Almanac leaves both untouched.
 */
export function writeRuntimePack(inPath: string, outPath: string, almanacDir?: string): WriteResult {
  let input: unknown
  try {
    input = JSON.parse(fs.readFileSync(inPath, 'utf8'))
  } catch (e) {
    return { ok: false, errors: [{ code: 'not-json', message: `${inPath}: ${(e as Error).message}` }] }
  }
  const errors = validateContentPack(input)
  if (errors.length) return { ok: false, errors }
  let almanac: RuntimeAlmanac | undefined
  try {
    almanac = almanacDir === undefined ? undefined : readAlmanac(almanacDir)
  } catch (e) {
    return { ok: false, errors: [{ code: 'almanac', message: (e as Error).message }] }
  }

  const bytes = Buffer.from(JSON.stringify(buildRuntimePack(input as ContentPack, almanac)))
  const gzip = gzipSync(bytes)
  // Write beside the target and rename, so a failed write never replaces the previous runtime pack. The game loads the
  // gzip copy (runtime-design §4.4).
  fs.mkdirSync(path.dirname(outPath), { recursive: true })
  for (const [file, body] of [[outPath, bytes], [`${outPath}.gz`, gzip]] as const) {
    const tmp = `${file}.${process.pid}.tmp`
    try {
      fs.writeFileSync(tmp, body)
      fs.renameSync(tmp, file)
    } finally {
      fs.rmSync(tmp, { force: true })
    }
  }
  return { ok: true, bytes: bytes.length, gzipBytes: gzip.length }
}

/**
 * Replaces `dir` whole, and only when every block, the index and the clubs file are valid; a rejected build leaves it as it
 * was. `clubs` becomes clubs.json, with one entry for each legend of the blocks (WM-144).
 */
export function writeAlmanac(dir: string, blocks: AlmanacBlock[], index: AlmanacIndex, clubIds: ReadonlySet<number>, clubs?: AlmanacClubs): WriteResult {
  const errors = [...validateAlmanacIndex(index), ...blocks.flatMap((b) => validateAlmanacBlock(b, clubIds))]
  if (clubs) {
    const legendIds = new Set(blocks.flatMap((b) => (Array.isArray(b.legends) ? b.legends.map((l) => l.id) : [])))
    errors.push(...validateAlmanacClubs(clubs, legendIds, clubIds))
  }
  for (const block of blocks) {
    const entry = index.blocks.find((e) => e.block === block.block)
    for (const legend of Array.isArray(block.legends) ? block.legends : []) {
      if (!entry || legend.id < entry.first || legend.id > entry.last) errors.push({ code: 'almanac', message: `legend ${legend.id} is outside the index entry of block ${block.block}` })
    }
  }
  if (errors.length) return { ok: false, errors }

  const staging = `${dir}.${process.pid}.tmp`, previous = `${dir}.${process.pid}.old`
  let bytes = 0, gzipBytes = 0
  try {
    fs.mkdirSync(staging, { recursive: true })
    const files: (readonly [string, unknown])[] = [...blocks.map((b) => [`${b.block}.json`, b] as const), ['index.json', index] as const]
    if (clubs) files.push([ALMANAC_CLUBS_FILE, clubs])
    for (const [name, doc] of files) {
      const body = Buffer.from(JSON.stringify(doc))
      fs.writeFileSync(path.join(staging, name), body)
      bytes += body.length
      gzipBytes += gzipSync(body).length
    }
    const replacing = fs.existsSync(dir)
    if (replacing) fs.renameSync(dir, previous)
    try {
      fs.renameSync(staging, dir)
    } catch (e) {
      if (replacing) fs.renameSync(previous, dir)
      throw e
    }
  } finally {
    fs.rmSync(staging, { recursive: true, force: true })
    fs.rmSync(previous, { recursive: true, force: true })
  }
  return { ok: true, bytes, gzipBytes }
}

if (import.meta.main) {
  const [inPath, outPath, almanacDir] = process.argv.slice(2)
  if (!inPath || !outPath) {
    console.error('usage: node packages/contract/src/write.ts <content-pack.json> <runtime-pack.json> [almanac dir]')
    process.exit(2)
  }
  const result = writeRuntimePack(inPath, outPath, almanacDir)
  if (result.ok) {
    console.log(`runtime pack → ${path.relative(process.cwd(), outPath)}: ${result.bytes} bytes raw, ${result.gzipBytes} bytes gzip (.gz beside it)`)
  } else {
    for (const e of result.errors.slice(0, 20)) console.error(`  [${e.code}] ${e.message}`)
    console.error(`runtime pack NOT written: ${result.errors.length} error(s) in ${inPath}`)
    process.exitCode = 1
  }
}
