// Layer check (DEC-17, runtime-design §3 and §6.5): every import of the runtime packages and of the game's worker,
// protocol and UI against the layer table, and the engine's forbidden host and transcendental APIs.
//   node scripts/check-layers.ts [root]      exit 1 with one `file:line rule specifier` per violation
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

export interface Violation { file: string; line: number; rule: string; specifier: string }

type Layer = 'contract' | 'engine' | 'harness' | 'worker' | 'ui'
const UI_DIRS = ['game/src/main.tsx', ...['app', 'assets', 'screens', 'components', 'stores', 'i18n', 'news', 'sponsors', 'styles'].map((d) => `game/src/${d}`)]
const LAYERS: { layer: Layer; dir: string }[] = [
  { layer: 'contract', dir: 'packages/contract/src' },
  { layer: 'engine', dir: 'packages/engine/src' },
  { layer: 'harness', dir: 'packages/engine/harness' },
  { layer: 'harness', dir: 'packages/engine/bin' },
  { layer: 'worker', dir: 'game/src/worker' },
  { layer: 'worker', dir: 'game/src/persistence' },
  ...UI_DIRS.map((dir) => ({ layer: 'ui' as const, dir })),
]
const PACKAGES: Record<string, string> = {
  '@football-reborn/contract': 'packages/contract/src',
  '@football-reborn/engine': 'packages/engine/src',
}
const NODE_IN_CONTRACT = new Set(['packages/contract/src/write.ts'])
/** The worker file that takes only `import type`, because the UI imports it. */
const PROTOCOL = 'game/src/worker/protocol.ts'
/** The match page's kit rule, plain JavaScript with no imports, which the pre-match draws its shirts with. */
const UI_PAGE_KITS = 'game/pages/match/kits.mjs'
/** The worker files the UI imports; the worker's entry it names only through `new URL(…, import.meta.url)`. */
const UI_WORKER_FILES = ['game/src/worker/protocol', 'game/src/worker/client', 'game/src/worker/release']
const WORKER_ENTRY = 'game/src/worker/engine.worker'
const UI_PACKAGES = ['react', 'react-dom', 'zustand']
/** The UI files that may load the Android app's plugins; shell.ts reaches native.ts and the keep-awake plugin by dynamic import. */
const NATIVE_FILES = ['game/src/app/shell.ts', 'game/src/app/native.ts']
const NATIVE_SCOPES = ['package:@capacitor/', 'package:@capacitor-community/']
const MATH_MODULE = 'packages/engine/src/math.ts'
const FORBIDDEN_GLOBALS = new Set([
  'Date', 'performance', 'crypto', 'setTimeout', 'setInterval', 'queueMicrotask', 'fetch', 'XMLHttpRequest',
  'self', 'window', 'document', 'globalThis', 'process', 'require', 'Intl',
])
const FORBIDDEN_METHODS = new Set(['toLocaleString', 'localeCompare'])
const TRANSCENDENTAL = new Set(['exp', 'log', 'pow', 'cos', 'sin', 'sqrt'])

const within = (rel: string, dir: string) => rel === dir || rel.startsWith(`${dir}/`)

function filesUnder(root: string, dir: string): string[] {
  const abs = path.join(root, dir)
  if (!fs.existsSync(abs)) return []
  if (fs.statSync(abs).isFile()) return [dir]
  return fs.readdirSync(abs, { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f) && !f.endsWith('.d.ts'))
    .map((f) => path.posix.join(dir, f.split(path.sep).join('/')))
}

// The repository-relative directory an import lands in, or a tag for node builtins and packages.
function target(root: string, fromRel: string, spec: string): string {
  if (spec.startsWith('node:')) return 'node:'
  if (spec.startsWith('.')) return path.relative(root, path.resolve(root, path.dirname(fromRel), spec)).split(path.sep).join('/')
  const pkg = Object.keys(PACKAGES).find((p) => spec === p || spec.startsWith(`${p}/`))
  return pkg ? PACKAGES[pkg] : `package:${spec}`
}

const bare = (file: string) => file.replace(/\.(tsx?|jsx?)$/, '')
const uiPackage = (to: string) => UI_PACKAGES.some((p) => to === `package:${p}` || to.startsWith(`package:${p}/`))

// The worker takes the engine, the contract and its own files; the UI takes React, Zustand, its own files, release.ts, protocol.ts
// and client.ts, and names the worker's entry through `new URL` (runtime-design §3).
function gameRule(layer: 'worker' | 'ui', fromRel: string, to: string, viaUrl: boolean): string | null {
  const into = (dir: string) => within(to, dir)
  if (to === 'node:') return `${layer}-imports-node`
  if (into('editor')) return `${layer}-imports-editor`
  if (layer === 'worker') {
    if (uiPackage(to) || UI_DIRS.some(into)) return 'worker-imports-ui'
    return ['packages/engine/src', 'packages/contract/src', 'game/src/worker', 'game/src/persistence'].some(into) ? null : 'worker-imports-other'
  }
  if (into('packages/engine')) return 'ui-imports-engine'
  if (into('packages/contract')) return 'ui-imports-contract'
  if (into('game/src/persistence')) return 'ui-imports-persistence'
  if (into('game/src/worker')) return UI_WORKER_FILES.includes(bare(to)) || (viaUrl && bare(to) === WORKER_ENTRY) ? null : 'ui-imports-worker'
  if (to === UI_PAGE_KITS) return null
  if (NATIVE_FILES.includes(fromRel) && NATIVE_SCOPES.some((s) => to.startsWith(s))) return null
  return uiPackage(to) || UI_DIRS.some(into) ? null : 'ui-imports-other'
}

function importRule(layer: Layer, fromRel: string, to: string, viaUrl: boolean): string | null {
  if (layer === 'worker' || layer === 'ui') return gameRule(layer, fromRel, to, viaUrl)
  const into = (dir: string) => within(to, dir)
  if (to === 'node:') {
    if (layer === 'engine') return 'engine-imports-node'
    if (layer === 'contract' && !NODE_IN_CONTRACT.has(fromRel)) return 'contract-imports-node'
    return null
  }
  if (into('editor')) return `${layer}-imports-editor`
  if (into('game')) return `${layer}-imports-game`
  if (layer === 'contract') return into('packages/contract/src') ? null : `contract-imports-${into('packages/engine') ? 'engine' : 'other'}`
  if (layer === 'engine') return into('packages/engine/src') || into('packages/contract/src') ? null : 'engine-imports-other'
  return into('packages/engine') || into('packages/contract/src') ? null : 'harness-imports-other'
}

function forbiddenApi(node: ts.Node, rel: string): boolean {
  if (ts.isPropertyAccessExpression(node)) {
    const name = node.name.text
    if (FORBIDDEN_METHODS.has(name)) return true
    if (ts.isIdentifier(node.expression) && node.expression.text === 'Math') {
      return name === 'random' || (TRANSCENDENTAL.has(name) && rel !== MATH_MODULE)
    }
    return false
  }
  if (ts.isBinaryExpression(node)) {
    const op = node.operatorToken.kind
    return (op === ts.SyntaxKind.AsteriskAsteriskToken || op === ts.SyntaxKind.AsteriskAsteriskEqualsToken) && rel !== MATH_MODULE
  }
  if (ts.isIdentifier(node) && FORBIDDEN_GLOBALS.has(node.text)) {
    const p = node.parent
    const isMemberName = (ts.isPropertyAccessExpression(p) && p.name === node) || (ts.isPropertyAssignment(p) && p.name === node)
      || (ts.isPropertySignature(p) && p.name === node) || (ts.isPropertyDeclaration(p) && p.name === node)
    return !isMemberName
  }
  return false
}

export function checkLayers(root: string): Violation[] {
  const out: Violation[] = []
  for (const { layer, dir } of LAYERS) {
    for (const rel of filesUnder(root, dir)) {
      const src = ts.createSourceFile(rel, fs.readFileSync(path.join(root, rel), 'utf8'), ts.ScriptTarget.Latest, true)
      const lineOf = (n: ts.Node) => src.getLineAndCharacterOfPosition(n.getStart(src)).line + 1
      const flagImport = (n: ts.Node, spec: string, typeOnly = false, viaUrl = false) => {
        const rule = importRule(layer, rel, target(root, rel, spec), viaUrl)
        if (rule) out.push({ file: rel, line: lineOf(n), rule, specifier: spec })
        // Only `import type` and `export type … from` are erased: `import { type X }` still loads the module.
        if (rel === PROTOCOL && !typeOnly) out.push({ file: rel, line: lineOf(n), rule: 'protocol-value-import', specifier: spec })
      }
      const visit = (n: ts.Node) => {
        if (ts.isImportDeclaration(n) && ts.isStringLiteral(n.moduleSpecifier)) {
          flagImport(n, n.moduleSpecifier.text, n.importClause?.isTypeOnly === true)
        } else if (ts.isExportDeclaration(n) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier)) {
          flagImport(n, n.moduleSpecifier.text, n.isTypeOnly)
        } else if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword && n.arguments[0] && ts.isStringLiteral(n.arguments[0])) {
          flagImport(n, n.arguments[0].text)
        } else if (ts.isNewExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'URL' && n.arguments?.[0] && ts.isStringLiteral(n.arguments[0])) {
          flagImport(n, n.arguments[0].text, false, true)
        }
        if (layer === 'engine' && forbiddenApi(n, rel)) {
          out.push({ file: rel, line: lineOf(n), rule: 'forbidden-api', specifier: n.getText(src).slice(0, 40) })
        }
        ts.forEachChild(n, visit)
      }
      visit(src)
    }
  }
  return out
}

if (import.meta.main) {
  const root = process.argv[2] ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const violations = checkLayers(root)
  for (const v of violations) console.error(`${v.file}:${v.line} ${v.rule} ${v.specifier}`)
  console.log(`check-layers: ${violations.length} violation(s)`)
  process.exitCode = violations.length ? 1 : 0
}
