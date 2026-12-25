// The game's dev server (runtime-design §12.8): HOST and PORT from scripts/game.sh, never every interface; the worker as an ES
// module. The runtime pack and clubs.json are served from public/data/, which game.sh fills. The web app manifest names
// The four icon PNGs (`any` for icon-*, `maskable` for icon-maskable-*), emitted with the build's hashed names. The build has
// two pages: the game and the engine bench; the match page in its hosted mode, at /match-page.html; and
// the intro, at /intro-page.html; and the Licences page, at /licences.html. The game asks for each of the
// last three without.html, as Cloudflare Pages serves them.
// A build with a local almanac also serves it at VITE_LOCAL_ALMANAC_URL.
// the bundle carries the game's version and build (build-tools/build-info.ts). Every build fails on a font or script
// origin other than its own (build-tools/origins.ts); the online build's analytics script is appended at run time after
// consent, never written into a page. No page the build emits carries a comment (build-tools/public-pages.ts).
// the build that goes online bundles src/i18n/local-almanac.online.ts in place of local-almanac.ts, the local almanac's copy.
// the build that goes online writes its service worker (build-tools/offline.ts) and defines __GAME_ONLINE__; every other
// build defines it false and writes no service worker. The app build (GAME_SERVE=app) is the public copy, with no beacon,
// no service worker and no bench page, defines __GAME_APP__ true (false elsewhere) and writes game/dist-app.
// The publisher's settings (build-tools/settings.ts) are read at build time into __GAME_SETTINGS__; SPONSORS_DIR names a folder
// whose list and logos replace src/sponsors/bundled.ts (build-tools/sponsors.ts).
import { readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, searchForWorkspaceRoot, type Plugin } from 'vite'

import { buildInfo } from './build-tools/build-info.ts'
import { dependencyClosure, fontLicences, licencesHtml, packageLicence, packageOfModule } from './build-tools/licences.ts'
import { offline } from './build-tools/offline.ts'
import { editorOrigin, foreignLoads, isAppBuild, isOnlineBuild, shelfOrigin } from './build-tools/origins.ts'
import { withoutComments } from './build-tools/public-pages.ts'
import { pageSettings, readSettings, sponsorsDir } from './build-tools/settings.ts'
import { sponsorsModule } from './build-tools/sponsors.ts'

const host = process.env.HOST ?? '127.0.0.1'
if (host === '0.0.0.0' || host === '::') throw new Error('vite.config.ts: HOST may not be every interface')
const localHost = process.env.LOCAL_ALMANAC_HOST ?? ''
if (localHost === '0.0.0.0' || localHost === '::' || localHost === '[::]') throw new Error('vite.config.ts: LOCAL_ALMANAC_HOST may not be every interface')
const port = Number(process.env.PORT ?? 2101)

const MARKS = 'src/assets/marks'
const ICONS = [
  { file: 'icon-192.png', sizes: '192x192', purpose: 'any' },
  { file: 'icon-512.png', sizes: '512x512', purpose: 'any' },
  { file: 'icon-maskable-192.png', sizes: '192x192', purpose: 'maskable' },
  { file: 'icon-maskable-512.png', sizes: '512x512', purpose: 'maskable' },
]
const manifestText = (src: (file: string) => string) => JSON.stringify({
  name: 'Football Reborn', short_name: 'Football Reborn', start_url: '/', display: 'standalone',
  background_color: '#0e0b09', theme_color: '#0e0b09',
  icons: ICONS.map((i) => ({ src: src(i.file), sizes: i.sizes, type: 'image/png', purpose: i.purpose })),
}, null, 2)

/** /manifest.webmanifest: served by the dev server, emitted with the icons by the build. */
function webManifest(): Plugin {
  return {
    name: 'fr-web-manifest',
    configureServer(server) {
      server.middlewares.use('/manifest.webmanifest', (_req, res) => {
        res.setHeader('Content-Type', 'application/manifest+json')
        res.end(manifestText((file) => `/${MARKS}/${file}`))
      })
    },
    generateBundle() {
      const names = new Map(ICONS.map((i) => [i.file, this.emitFile({ type: 'asset', name: i.file, source: readFileSync(`${MARKS}/${i.file}`) })]))
      this.emitFile({ type: 'asset', fileName: 'manifest.webmanifest', source: manifestText((file) => `/${this.getFileName(names.get(file)!)}`) })
    },
  }
}

/**
 * /match-page.html, the match page (pages/match/) in its hosted mode, put together by its assemble.mjs, which the sample
 * page of docs/mockups/chronicle/ uses too. The dev server assembles it on each request, so an edit to
 * the template, the kits, the look or the switch shows on reload; the build emits it.
 */
const ASSEMBLE = new URL('./pages/match/assemble.mjs', import.meta.url).href
const matchPage = async (): Promise<string> => {
  const { assemblePage } = await import(/* @vite-ignore */ `${ASSEMBLE}?t=${Date.now()}`) as { assemblePage(data: unknown): string }
  return assemblePage({ hosted: true, matches: [], colours: {} })
}
function chroniclePage(): Plugin {
  return {
    name: 'fr-chronicle-page',
    configureServer(server) {
      const sources = import(/* @vite-ignore */ ASSEMBLE) as Promise<{ PAGE_SOURCES: URL[] }>
      void sources.then((m) => server.watcher.add(m.PAGE_SOURCES.map((u) => fileURLToPath(u))))
      // '/match-page' answers /match-page and /match-page.html, as the build's hosts do
      server.middlewares.use('/match-page', (_req, res, next) => {
        matchPage().then((html) => { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.setHeader('Cache-Control', 'no-cache'); res.end(html) }, next)
      })
    },
    async generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'match-page.html', source: await matchPage() })
    },
  }
}

/**
 * /intro-page.html, the intro (pages/intro/), put together by its assemble.mjs. The dev server assembles it on each request; the build emits it.
 */
const INTRO = new URL('./pages/intro/assemble.mjs', import.meta.url).href
const introHtml = async (): Promise<string> => {
  const { assembleIntro } = await import(/* @vite-ignore */ `${INTRO}?t=${Date.now()}`) as { assembleIntro(): string }
  return assembleIntro()
}
function introPage(): Plugin {
  return {
    name: 'fr-intro-page',
    configureServer(server) {
      const sources = import(/* @vite-ignore */ INTRO) as Promise<{ PAGE_SOURCES: URL[] }>
      void sources.then((m) => server.watcher.add(m.PAGE_SOURCES.map((u) => fileURLToPath(u))))
      // '/intro-page' answers /intro-page and /intro-page.html, as the build's hosts do
      server.middlewares.use('/intro-page', (_req, res, next) => {
        introHtml().then((html) => { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.setHeader('Cache-Control', 'no-cache'); res.end(html) }, next)
      })
    },
    async generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'intro-page.html', source: await introHtml() })
    },
  }
}

/**
 * the local almanac, in a build that serves one (scripts/game.sh sets
 * VITE_LOCAL_ALMANAC_URL): this server answers that URL with LOCAL_ALMANAC_DIR's build/almanac.json, gzipped
 * once per change of the file. Only on 127.0.0.1 or on the one address in LOCAL_ALMANAC_HOST; with no flag the plugin does nothing
 * and the build names no such path.
 */
function localAlmanac(): Plugin {
  const url = process.env.VITE_LOCAL_ALMANAC_URL, dir = process.env.LOCAL_ALMANAC_DIR
  const allowed = ['127.0.0.1', ...(localHost ? [localHost] : [])]
  const on = Boolean(url && dir && allowed.includes(host))
  let cached: { mtimeMs: number; body: Buffer } | null = null
  const serve = (server: { middlewares: { use(path: string, fn: (req: unknown, res: import('node:http').ServerResponse, next: () => void) => void): void } }) => {
    if (!on) return
    server.middlewares.use(url!, (_req, res) => {
      const file = path.join(dir!, 'build/almanac.json')
      try {
        const { mtimeMs } = statSync(file)
        if (cached?.mtimeMs !== mtimeMs) cached = { mtimeMs, body: gzipSync(readFileSync(file)) }
        res.setHeader('Content-Type', 'application/json')
        res.setHeader('Content-Encoding', 'gzip')
        res.setHeader('Cache-Control', 'no-store')
        res.end(cached.body)
      } catch {
        res.statusCode = 404
        res.end('no local almanac: build/almanac.json is missing')
      }
    })
  }
  return { name: 'fr-local-almanac', configureServer: serve, configurePreviewServer: serve }
}

/** in the build that goes online (isOnlineBuild) or the app build (isAppBuild), an import of src/i18n/local-almanac.ts,
 * the local almanac's copy and the flag that reaches it, resolves to local-almanac.online.ts, which holds neither; every other build
 * bundles local-almanac.ts. */
function onlineCopy(): Plugin {
  const copy = path.join(GAME_DIR, 'src/i18n/local-almanac.ts')
  return {
    name: 'fr-online-copy',
    apply: 'build',
    enforce: 'pre',
    resolveId(source, importer) {
      if (!(isOnlineBuild() || isAppBuild()) || !importer || !source.endsWith('/local-almanac.ts')) return null
      return path.resolve(path.dirname(importer), source) === copy ? copy.replace(/\.ts$/, '.online.ts') : null
    },
  }
}

/** The publisher's page settings: fills index.html's og:url and og:image placeholders before Vite's own env replacement. */
function pageSettingsPlugin(settings: ReturnType<typeof readSettings>): Plugin {
  return {
    name: 'fr-page-settings',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => pageSettings(html, settings),
    },
  }
}

/** the app's page does not ask for the whole screen (viewport-fit=cover): Capacitor's SystemBars then keeps the web view between
 * Android's status and navigation bars, and no page draws under them. Every other build keeps it. */
function appViewport(): Plugin {
  return {
    name: 'fr-app-viewport',
    apply: 'build',
    transformIndexHtml: (html) => (isAppBuild() ? html.replace(', viewport-fit=cover', '') : html),
  }
}

/** every page and stylesheet the build emits leaves its comments behind (build-tools/public-pages.ts): the match and intro pages cut from the
 * mockups and the bench page carry development notes in theirs. Runs after every other plugin's generateBundle, before ownOrigins. */
function pagesWithoutComments(): Plugin {
  return {
    name: 'fr-pages-without-comments',
    apply: 'build',
    enforce: 'post',
    async generateBundle(_options, bundle) {
      for (const f of Object.values(bundle)) {
        if (f.type !== 'asset' || !/\.(html|css)$/.test(f.fileName)) continue
        const text = typeof f.source === 'string' ? f.source : Buffer.from(f.source).toString('utf8')
        // Tailwind heads its stylesheet with its licence, which the Licences page carries
        f.source = f.fileName.endsWith('.css') ? text.replace(/\/\*![\s\S]*?\*\//g, '') : await withoutComments(text, f.fileName)
      }
    },
  }
}

/** the build fails when a page or stylesheet it emits loads a font or script from another origin than its own. Runs after every
 * other plugin's generateBundle, so the emitted pages (match, intro, licences) are checked too. */
function ownOrigins(): Plugin {
  return {
    name: 'fr-own-origins',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const found = Object.values(bundle).filter((f) => f.type === 'asset' && /\.(html|css)$/.test(f.fileName))
        .flatMap((f) => f.type === 'asset' ? foreignLoads(f.fileName, typeof f.source === 'string' ? f.source : Buffer.from(f.source).toString('utf8')) : [])
      if (found.length) this.error(`the build loads from another origin than its own:\n${found.join('\n')}`)
    },
  }
}

/** /licences.html, the licences of the bundled fonts and npm packages. The build lists the packages its bundles hold: the
 * worker's build reports its modules' packages first (it is bundled while the main page's modules are transformed), then the main
 * build adds its own, Vite's when its helpers are in, and Tailwind CSS, which writes the stylesheet. The dev server lists the game's
 * dependencies and theirs with the two build tools. */
const GAME_DIR = path.dirname(fileURLToPath(import.meta.url))
const FONTS_DIR = path.join(GAME_DIR, 'src/styles/fonts')
const BUILD_TOOLS = ['tailwindcss', 'vite']
const workerPackages = new Set<string>()
const licencePage = (names: Iterable<string>, faces: { sans: string; mono: string } | null): string =>
  licencesHtml(fontLicences(FONTS_DIR), [...new Set(names)].sort().map((n) => packageLicence(n, GAME_DIR)).filter((p) => p !== null), faces)
function workerModules(): Plugin {
  return {
    name: 'fr-worker-packages',
    generateBundle(_options, bundle) {
      for (const f of Object.values(bundle)) if (f.type === 'chunk') for (const id of f.moduleIds) { const p = packageOfModule(id); if (p) workerPackages.add(p) }
    },
  }
}
function licencesPage(): Plugin {
  return {
    name: 'fr-licences-page',
    configureServer(server) {
      // '/licences' answers /licences and /licences.html, as the build's hosts do
      server.middlewares.use('/licences', (_req, res) => {
        res.setHeader('Content-Type', 'text/html; charset=utf-8')
        res.setHeader('Cache-Control', 'no-cache')
        res.end(licencePage([...dependencyClosure(GAME_DIR), ...BUILD_TOOLS], null))
      })
    },
    generateBundle(_options, bundle) {
      const names = new Set([...workerPackages, 'tailwindcss'])
      for (const f of Object.values(bundle)) {
        if (f.type !== 'chunk') continue
        for (const id of f.moduleIds) {
          const p = packageOfModule(id)
          if (p) names.add(p)
          else if (id.startsWith('\0vite/')) names.add('vite')
        }
      }
      const asset = (re: RegExp) => Object.values(bundle).find((f) => f.type === 'asset' && re.test(f.fileName))?.fileName
      const sans = asset(/saira-latin-standard-normal-[^/]*\.woff2$/), mono = asset(/ibm-plex-mono-latin-500-normal-[^/]*\.woff2$/)
      this.emitFile({ type: 'asset', fileName: 'licences.html', source: licencePage(names, sans && mono ? { sans: `/${sans}`, mono: `/${mono}` } : null) })
    },
  }
}

/** The publisher's sponsors list and logos when SPONSORS_DIR names a folder: src/sponsors/bundled.ts becomes that folder's list
 * and logos (build-tools/sponsors.ts). The dev server may serve the folder's files too. */
function sponsorsFolder(dir: string | null): Plugin {
  const bundled = path.join(GAME_DIR, 'src/sponsors/bundled.ts')
  return {
    name: 'fr-sponsors',
    enforce: 'pre',
    load(id) {
      if (dir === null || path.resolve(id) !== bundled) return null
      this.addWatchFile(path.join(dir, 'list.json'))
      return sponsorsModule(dir, path.join(GAME_DIR, 'src/assets/sponsors'))
    },
  }
}

const BUILD = buildInfo(GAME_DIR)

export default defineConfig(({ command }) => {
  // the app build leaves the bench page out
  const input: Record<string, string> = isAppBuild() ? { main: 'index.html' } : { main: 'index.html', bench: 'bench.html' }
  const settings = readSettings()
  const sponsors = sponsorsDir()
  return {
    plugins: [onlineCopy(), sponsorsFolder(sponsors), react(), tailwindcss(), webManifest(), chroniclePage(), introPage(), localAlmanac(), licencesPage(), pageSettingsPlugin(settings), appViewport(), offline(), pagesWithoutComments(), ownOrigins()],
    // the version and build Start's footer shows. Whether this is the build that goes online, false in the dev server.
    // whether this is the app build, false in the dev server and every other build. The publisher's settings.
    define: {
      __GAME_VERSION__: JSON.stringify(BUILD.version),
      __GAME_BUILD__: JSON.stringify({ commit: BUILD.commit, date: BUILD.date, build: BUILD.build }),
      __GAME_ONLINE__: JSON.stringify(command === 'build' && isOnlineBuild()),
      __GAME_APP__: JSON.stringify(command === 'build' && isAppBuild()),
      __GAME_EDITOR_ORIGIN__: JSON.stringify(editorOrigin()),
      __GAME_SHELF_ORIGIN__: JSON.stringify(shelfOrigin()),
      __GAME_SETTINGS__: JSON.stringify(settings),
    },
    server: {
      host, port, strictPort: true, allowedHosts: [host],
      ...(sponsors === null ? {} : { fs: { allow: [searchForWorkspaceRoot(GAME_DIR), sponsors] } }),
    },
    preview: { host, port, strictPort: true, allowedHosts: [host] },
    worker: { format: 'es', plugins: () => [onlineCopy(), workerModules()] },
    // the engine bench is a second page of the build, at /bench.html; the app build leaves it out and writes dist-app
    // esbuild keeps a selector list as written; Lightning CSS, Vite's default, wraps some in :is(), which gives every selector of
    // the list the weight of its heaviest and lets rules win that should lose
    build: { outDir: isAppBuild() ? 'dist-app' : 'dist', cssMinify: 'esbuild', rollupOptions: { input } },
  }
})
