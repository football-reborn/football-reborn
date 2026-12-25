// UI-1320 (specs/game-ui-sponsors.tsv), run by scripts/sponsor-logos.test.ts and specs/adapters/game-ui-sponsors.ts:
// the 43 invented sponsors' marks on disk all have different shapes once colour is ignored, and the written files equal the
// generator's.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { outputs } from './sponsor-logos.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const MARK = /<g transform="translate\(18 18\)">(.*?)<\/g>/

/** A logo's mark with every fill removed: its shape alone. */
export function markShape(svg: string): string {
  const match = svg.match(MARK)
  assert.ok(match, 'the logo has a mark group')
  return match[1].replace(/fill="[^"]*"/g, '')
}

/** UI-1320: no two invented sponsors' marks share a shape once colours are ignored, and the written files equal outputs(). */
export function ui1320(): void {
  const files = outputs()
  const svgs = [...files.keys()].filter((file) => file.endsWith('.svg'))
  assert.equal(svgs.length, 43, '43 invented logos')
  const folder = path.join(ROOT, 'game/src/assets/sponsors')
  const onDisk = fs.readdirSync(folder).filter((name) => name.endsWith('.svg')).sort()
  assert.deepEqual(onDisk, svgs.map((file) => path.basename(file)).sort(), 'the folder holds exactly the 43 invented logos')
  const shapes = new Map<string, string>()
  for (const file of svgs) {
    assert.ok(fs.existsSync(file), `${path.relative(ROOT, file)} is written`)
    const shape = markShape(fs.readFileSync(file, 'utf8'))
    const other = shapes.get(shape)
    assert.equal(other, undefined, `${path.basename(file)} shares its mark's shape with ${other}`)
    shapes.set(shape, path.basename(file))
  }
  assert.equal(shapes.size, 43, '43 different mark shapes')
  for (const [file, text] of files) {
    assert.ok(fs.existsSync(file), `${path.relative(ROOT, file)} is written`)
    assert.equal(fs.readFileSync(file, 'utf8'), text, `${path.relative(ROOT, file)} equals what the script writes`)
  }
}
