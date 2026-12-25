// The online build the e2e specs make (offline.spec.ts and editor-shelf.spec.ts): a temporary folder outside the repo, built by Vite
// with the suite's settings and GAME_SERVE=build, and a small node server on 127.0.0.1 that answers as Cloudflare Pages does.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { expect } from '@playwright/test'

import { buildInfo } from '../build-tools/build-info.ts'
import { TEST_ENV } from '../test/settings.ts'

export const GAME = fileURLToPath(new URL('..', import.meta.url))
export const ROOT = path.resolve(GAME, '..')
const VITE = [path.join(ROOT, 'node_modules/.bin/vite'), path.join(GAME, 'node_modules/.bin/vite')].find((f) => fs.existsSync(f))!

/** The process's environment with the suite's build settings, less a local almanac's variables. */
export function buildEnv(): Record<string, string> {
  const env = { ...process.env, ...TEST_ENV } as Record<string, string>
  delete env.LOCAL_ALMANAC_DIR
  delete env.LOCAL_ALMANAC_HOST
  delete env.VITE_LOCAL_ALMANAC_URL
  return env
}

export const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.gz': 'application/gzip',
}

export interface PagesServer {
  readonly url: string
  readonly requests: string[]
  setRoot(dir: string): void
  start(): Promise<void>
  stop(): Promise<void>
}

/** A small server of a build folder on 127.0.0.1, answering as Cloudflare does: Pages' answers, and sw.js kept by its whole address, so a
 * new release's script is served only at an address not asked for before (the edge keeps it for hours). */
export function pagesServer(initialRoot: string): PagesServer {
  let current = initialRoot
  let server: http.Server | null = null
  let port = 0
  let url = ''
  const requests: string[] = []
  const keptScripts = new Map<string, Buffer>()
  const handler = (req: http.IncomingMessage, res: http.ServerResponse): void => {
    const u = new URL(req.url ?? '/', 'http://127.0.0.1')
    requests.push(u.pathname + u.search)
    const send = (status: number, body: string | Buffer, type: string, headers: Record<string, string> = {}): void => {
      res.writeHead(status, { 'content-type': type, 'cache-control': 'public, max-age=0, must-revalidate', ...headers })
      res.end(body)
    }
    let pathname: string
    try { pathname = decodeURIComponent(u.pathname) } catch { pathname = u.pathname }
    if (pathname === '/index.html') { send(308, '', 'text/plain', { location: '/' }); return }
    if (pathname.endsWith('.html')) { send(308, '', 'text/plain', { location: pathname.slice(0, -5) }); return }
    let file: string | null = null
    if (pathname === '/') file = path.join(current, 'index.html')
    else {
      const candidate = path.resolve(current, `.${pathname}`)
      if (candidate.startsWith(path.resolve(current) + path.sep)) {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) file = candidate
        else if (fs.existsSync(`${candidate}.html`) && fs.statSync(`${candidate}.html`).isFile()) file = `${candidate}.html`
      }
    }
    if (!file) file = path.join(current, 'index.html')
    if (path.basename(file) === 'sw.js') {
      const address = u.pathname + u.search
      if (!keptScripts.has(address)) keptScripts.set(address, fs.readFileSync(file))
      send(200, keptScripts.get(address)!, TYPES['.js']!)
      return
    }
    send(200, fs.readFileSync(file), TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream')
  }
  return {
    get url() { return url },
    requests,
    setRoot(dir: string) { current = dir },
    async start() {
      server = http.createServer(handler)
      await new Promise<void>((resolve, reject) => {
        server!.once('error', reject)
        server!.listen(port || 0, '127.0.0.1', () => resolve())
      })
      port = (server.address() as AddressInfo).port
      url = `http://127.0.0.1:${port}`
    },
    async stop() {
      const s = server
      if (!s) return
      server = null
      s.closeAllConnections()
      await new Promise<void>((resolve) => s.close(() => resolve()))
    },
  }
}

export interface OnlineBuild {
  /** the scratch folder that holds `dir`. */
  readonly scratch: string
  /** the build folder. */
  readonly dir: string
  /** the build's short commit. */
  readonly commit: string
  remove(): void
}

/** The online build, made once into a temporary folder outside the repo, with its commit checked. */
export function makeOnlineBuild(prefix = 'g161-'): OnlineBuild {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  const dir = path.join(scratch, 'x')
  const env = { ...buildEnv(), GAME_SERVE: 'build' }
  execFileSync(VITE, ['build', '--logLevel', 'error', '--outDir', dir, '--emptyOutDir'], { cwd: GAME, env, stdio: 'pipe' })
  const commit = buildInfo(GAME, env).commit
  expect(commit).toMatch(/^[0-9a-f]{7}$/)
  return { scratch, dir, commit, remove: () => { if (scratch) fs.rmSync(scratch, { recursive: true, force: true }) } }
}
