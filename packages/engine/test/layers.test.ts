import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { checkLayers } from '../../../scripts/check-layers.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')

// A temporary tree with the repository's layer layout and one file per planted case.
function tree(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'layers-'))
  for (const [rel, src] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true })
    fs.writeFileSync(path.join(dir, rel), src)
  }
  return dir
}

const CLEAN = {
  'packages/contract/src/index.ts': 'export const x = 1\n',
  'packages/contract/src/write.ts': "import fs from 'node:fs'\nexport const y = fs\n",
  'packages/engine/src/math.ts': 'export const ln = (x: number) => Math.log(x)\nexport const sq = (x: number) => x ** 2\n',
  'packages/engine/src/ok.ts': "import { x } from '@football-reborn/contract'\nimport { ln } from './math.ts'\nexport const z = ln(x) + Math.round(1.5)\nconst o = { document: 1 }\nexport const d = o.document\n",
  'packages/engine/harness/run.ts': "import fs from 'node:fs'\nimport { z } from '../src/ok.ts'\nexport const h = [fs, z]\n",
}

test('the repository passes the layer check', () => {
  assert.deepEqual(checkLayers(ROOT), [])
})

test('a clean tree with every allowed import passes', () => {
  const dir = tree(CLEAN)
  try { assert.deepEqual(checkLayers(dir), []) } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('only shell.ts and native.ts load the Android plugins', () => {
  const dir = tree({
    ...CLEAN,
    'game/src/app/shell.ts': "export const k = import('@capacitor-community/keep-awake')\n",
    'game/src/app/native.ts': "import { App } from '@capacitor/app'\nexport const a = App\n",
    'game/src/app/awake.ts': "export const k = import('@capacitor-community/keep-awake')\n",
    'game/src/screens/Start.tsx': "import { Share } from '@capacitor/share'\nexport const s = Share\n",
  })
  try {
    assert.deepEqual(checkLayers(dir).map((v) => [v.file, v.rule]).sort(), [
      ['game/src/app/awake.ts', 'ui-imports-other'],
      ['game/src/screens/Start.tsx', 'ui-imports-other'],
    ])
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('Math.random, a node:fs import and an engine import of game/ are each reported', () => {
  const dir = tree({
    ...CLEAN,
    'packages/engine/src/random.ts': 'export const r = () => Math.random()\n',
    'packages/engine/src/fs.ts': "import fs from 'node:fs'\nexport const f = fs\n",
    'packages/engine/src/ui.ts': "import { App } from '../../../game/src/app/App.tsx'\nexport const a = App\n",
    'game/src/app/App.tsx': 'export const App = 1\n',
  })
  try {
    const found = checkLayers(dir).map((v) => `${v.file}:${v.line} ${v.rule}`)
    assert.deepEqual(found.sort(), [
      'packages/engine/src/fs.ts:1 engine-imports-node',
      'packages/engine/src/random.ts:1 forbidden-api',
      'packages/engine/src/ui.ts:1 engine-imports-game',
    ])
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('host APIs, transcendental Math calls and ** outside math.ts, and contract imports of the engine are reported', () => {
  const dir = tree({
    ...CLEAN,
    'packages/engine/src/host.ts': 'export const t = Date.now()\nexport const p = performance.now()\nexport const e = Math.exp(1)\nexport const s = 2 ** 3\nexport const c = "a".localeCompare("b")\n',
    'packages/contract/src/bad.ts': "import { z } from '../../engine/src/ok.ts'\nexport const b = z\n",
    'packages/engine/src/editor.ts': "import { x } from '../../../editor/src/x.ts'\nexport const q = x\n",
  })
  try {
    const found = checkLayers(dir).map((v) => `${v.file}:${v.line} ${v.rule}`)
    assert.deepEqual(found.sort(), [
      'packages/contract/src/bad.ts:1 contract-imports-engine',
      'packages/engine/src/editor.ts:1 engine-imports-editor',
      'packages/engine/src/host.ts:1 forbidden-api',
      'packages/engine/src/host.ts:2 forbidden-api',
      'packages/engine/src/host.ts:3 forbidden-api',
      'packages/engine/src/host.ts:4 forbidden-api',
      'packages/engine/src/host.ts:5 forbidden-api',
    ])
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

// The game's rows: the worker and persistence, the protocol file, and the UI.
const GAME_CLEAN = {
  ...CLEAN,
  'game/src/worker/protocol.ts': "import type { Query } from '@football-reborn/engine'\nexport type { Query }\nexport const V = 1\n",
  'game/src/worker/host.ts': "import { x } from '@football-reborn/contract'\nimport { z } from '@football-reborn/engine'\nimport { V } from './protocol.ts'\nexport const h = [x, z, V]\n",
  'game/src/worker/client.ts': "import { V, type Query } from './protocol.ts'\nexport const c = (q: Query) => [V, q]\n",
  'game/src/persistence/store.ts': "import { h } from '../worker/host.ts'\nexport const s = h\n",
  'game/src/main.tsx': "import { createRoot } from 'react-dom/client'\nimport { App } from './app/App.tsx'\nexport const m = [createRoot, App]\n",
  'game/src/app/App.tsx': "import { useState } from 'react'\nimport { create } from 'zustand'\nimport { c } from '../worker/client.ts'\nimport type { Query } from '../worker/protocol.ts'\nimport './../styles/app.css'\nexport const App = [useState, create, c, new URL('../worker/engine.worker.ts', import.meta.url)]\nexport type Q = Query\n",
  'game/src/styles/app.css': 'body {}\n',
}

test('a clean game tree with every allowed import passes', () => {
  const dir = tree(GAME_CLEAN)
  try { assert.deepEqual(checkLayers(dir), []) } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('the UI may import game/pages/match/kits.mjs, and no file under docs/', () => {
  const dir = tree({
    ...GAME_CLEAN,
    'game/pages/match/kits.mjs': 'export const COLOURS = {}\n',
    'docs/other.ts': 'export const o = 1\n',
    'game/src/screens/Shirts.tsx': "import { COLOURS } from '../../pages/match/kits.mjs'\nimport { o } from '../../../docs/other.ts'\nexport const s = [COLOURS, o]\n",
  })
  try {
    const found = checkLayers(dir).map((v) => `${v.file}:${v.line} ${v.rule}`)
    assert.deepEqual(found.sort(), ['game/src/screens/Shirts.tsx:2 ui-imports-other'])
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('worker imports of the UI or node, value imports in protocol.ts and UI imports of the engine, contract, persistence or host are reported', () => {
  const dir = tree({
    ...GAME_CLEAN,
    'game/src/worker/ui.ts': "import { useState } from 'react'\nimport { create } from 'zustand'\nimport { App } from '../app/App.tsx'\nimport fs from 'node:fs'\nexport const u = [useState, create, App, fs]\n",
    'game/src/worker/protocol.ts': "import type { Query } from '@football-reborn/engine'\nimport { phaseView } from '@football-reborn/engine'\nimport { type CareerView } from '@football-reborn/engine'\nexport { worldHash } from '@football-reborn/engine'\nexport type { Query, CareerView }\nexport const p = phaseView\n",
    'game/src/screens/Bad.tsx': "import { worldHash } from '@football-reborn/engine'\nimport type { CareerView } from '@football-reborn/engine'\nimport { checkRuntimePack } from '@football-reborn/contract'\nimport { s } from '../persistence/store.ts'\nimport { h } from '../worker/host.ts'\nimport '../worker/engine.worker.ts'\nimport fs from 'node:fs'\nexport const b = [worldHash, checkRuntimePack, s, h, fs]\nexport type C = CareerView\n",
    'game/src/stores/decode.ts': "export const d = import('../worker/decode.ts')\n",
    'game/src/worker/decode.ts': 'export const decode = 1\n',
  })
  try {
    const found = checkLayers(dir).map((v) => `${v.file}:${v.line} ${v.rule}`)
    assert.deepEqual(found.sort(), [
      'game/src/screens/Bad.tsx:1 ui-imports-engine',
      'game/src/screens/Bad.tsx:2 ui-imports-engine',
      'game/src/screens/Bad.tsx:3 ui-imports-contract',
      'game/src/screens/Bad.tsx:4 ui-imports-persistence',
      'game/src/screens/Bad.tsx:5 ui-imports-worker',
      'game/src/screens/Bad.tsx:6 ui-imports-worker',
      'game/src/screens/Bad.tsx:7 ui-imports-node',
      'game/src/stores/decode.ts:1 ui-imports-worker',
      'game/src/worker/protocol.ts:2 protocol-value-import',
      'game/src/worker/protocol.ts:3 protocol-value-import',
      'game/src/worker/protocol.ts:4 protocol-value-import',
      'game/src/worker/ui.ts:1 worker-imports-ui',
      'game/src/worker/ui.ts:2 worker-imports-ui',
      'game/src/worker/ui.ts:3 worker-imports-ui',
      'game/src/worker/ui.ts:4 worker-imports-node',
    ])
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})
