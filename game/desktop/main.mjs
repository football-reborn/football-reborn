// The desktop shell: serves the built game bundle at app://game/ with a guarded file handler and a Content-Security-Policy, opens
// one secure window that remembers its size and only a position on a screen that exists, refuses navigation, new windows,
// webviews and every permission but the screen wake lock, and closes through the page's window.frClose: it saves first, or asks
// Stay / Close when a followed match is in progress.
import { app, BrowserWindow, dialog, Menu, protocol, screen, session, shell } from 'electron'
import fs from 'node:fs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { inlineScriptHashes } from './csp.mjs'

const DIR = path.dirname(fileURLToPath(import.meta.url))
const SCHEME = 'app'
const HOST = 'game'
const ORIGIN = `${SCHEME}://${HOST}/`
const BUNDLE = path.join(app.getAppPath(), 'bundle')

// The AppImage's launcher adds --no-sandbox on systems that refuse the sandbox to a program that is not installed; the installed
// .deb has the permission the sandbox needs, so a no-sandbox start on Linux says to use it and closes. Smoke tests pass
// FR_SMOKE_NO_SANDBOX=1 to start without the sandbox on a build machine. The box is shown after ready: before it, Linux shows no
// window, and no window is created on this path.
const noSandboxRefused = process.platform === 'linux' && process.argv.includes('--no-sandbox') && process.env.FR_SMOKE_NO_SANDBOX !== '1'

// smoke.mjs and Chromium pass --user-data-dir to keep a temporary profile.
const userDataArg = process.argv.find((arg) => arg.startsWith('--user-data-dir='))
if (userDataArg) {
  const dir = path.resolve(userDataArg.slice('--user-data-dir='.length))
  fs.mkdirSync(dir, { recursive: true })
  app.setPath('userData', dir)
}

protocol.registerSchemesAsPrivileged([{
  scheme: SCHEME,
  privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true },
}])

// the inline script hashes of the built pages, computed at build time into csp.json (build.sh), or from the bundle in a dev start
const CSP_HASHES = (() => {
  try {
    const list = JSON.parse(fs.readFileSync(path.join(DIR, 'csp.json'), 'utf8'))
    if (Array.isArray(list) && list.every((h) => typeof h === 'string')) return list
  } catch { /* no build-time list: compute it from the bundle */ }
  try {
    return inlineScriptHashes(BUNDLE)
  } catch {
    return []
  }
})()

const CSP = [
  "default-src 'self'",
  `script-src 'self'${CSP_HASHES.length ? ` ${CSP_HASHES.join(' ')}` : ''}`,
  "worker-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "img-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "connect-src 'self' https:",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'self'",
].join('; ')

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
  '.gz': 'application/gzip',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.flac': 'audio/flac',
}

const contentType = (file) => CONTENT_TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream'
const notFound = () => new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })

const CLOSE_TIMEOUT_MS = 5000

const isCloseQuestion = (value) => value !== null && typeof value === 'object'
  && ['title', 'text', 'stay', 'leave'].every((key) => typeof value[key] === 'string' && value[key].length > 0)

/** Resolves `promise` with `undefined` when `ms` passes first, clearing the timer either way. */
function withTimeout(promise, ms) {
  let timer = 0
  return Promise.race([
    promise,
    new Promise((resolve) => { timer = setTimeout(() => resolve(undefined), ms) }),
  ]).finally(() => clearTimeout(timer))
}

const allowedUrl = (value) => {
  try {
    const url = new URL(value)
    return url.protocol === `${SCHEME}:` && url.host === HOST
  } catch {
    return false
  }
}

/** The response for `data`, with the CSP on an HTML answer and a Range request answered 206. */
function fileResponse(data, request, target) {
  const headers = {
    'Content-Type': contentType(target),
    'Cache-Control': 'no-cache',
    'Accept-Ranges': 'bytes',
  }
  if (path.extname(target).toLowerCase() === '.html') headers['Content-Security-Policy'] = CSP
  const range = request.headers.get('range')
  if (!range) return new Response(data, { status: 200, headers })
  const total = data.length
  const badRange = () => new Response('Range Not Satisfiable', {
    status: 416,
    headers: { ...headers, 'Content-Range': `bytes */${total}` },
  })
  const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim())
  if (!match || (match[1] === '' && match[2] === '')) return badRange()
  let start
  let end
  if (match[1] === '') {
    const suffix = Number(match[2])
    if (!Number.isFinite(suffix) || suffix <= 0) return badRange()
    start = Math.max(0, total - suffix)
    end = total - 1
  } else {
    start = Number(match[1])
    end = match[2] === '' ? total - 1 : Math.min(Number(match[2]), total - 1)
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= total) return badRange()
  const body = data.subarray(start, end + 1)
  return new Response(body, {
    status: 206,
    headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${total}`, 'Content-Length': String(body.length) },
  })
}

/** Serves the bundle folder; a path that leaves it is refused and a missing file is a 404. */
async function serveBundle(request) {
  let url
  try {
    url = new URL(request.url)
  } catch {
    return notFound()
  }
  if (url.host !== HOST) return notFound()
  let pathname
  try {
    pathname = decodeURIComponent(url.pathname)
  } catch {
    return notFound()
  }
  if (pathname === '/' || pathname === '') pathname = '/index.html'
  if (pathname.includes('\0')) return notFound()
  const root = path.resolve(BUNDLE)
  const target = path.resolve(root, pathname.replace(/^\/+/, ''))
  if (target !== root && !target.startsWith(root + path.sep)) return notFound()
  let data
  try {
    data = await readFile(target)
  } catch {
    return notFound()
  }
  return fileResponse(data, request, target)
}

const statePath = () => path.join(app.getPath('userData'), 'window-state.json')

function loadState() {
  try {
    const state = JSON.parse(fs.readFileSync(statePath(), 'utf8'))
    if (!state || typeof state !== 'object') return null
    const out = {}
    if (Number.isFinite(state.width) && Number.isFinite(state.height)) {
      out.width = Math.max(1024, Math.round(state.width))
      out.height = Math.max(640, Math.round(state.height))
    }
    if (Number.isFinite(state.x) && Number.isFinite(state.y)) {
      out.x = Math.round(state.x)
      out.y = Math.round(state.y)
    }
    return Object.keys(out).length ? out : null
  } catch {
    return null
  }
}

/** whether the saved position is on a screen that exists now. */
function positionOnScreen(saved) {
  if (!saved || saved.x === undefined || saved.y === undefined) return false
  return screen.getAllDisplays().some(({ workArea }) =>
    saved.x >= workArea.x && saved.x < workArea.x + workArea.width
    && saved.y >= workArea.y && saved.y < workArea.y + workArea.height)
}

function saveState(win) {
  if (!win || win.isDestroyed()) return
  try {
    const bounds = win.getNormalBounds()
    fs.mkdirSync(path.dirname(statePath()), { recursive: true })
    fs.writeFileSync(statePath(), JSON.stringify({ x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height }))
  } catch {
    // a profile that cannot be written keeps the window usable
  }
}

function configureSession() {
  const ses = session.defaultSession
  const allowed = (permission) => permission === 'screen-wake-lock'
  ses.setPermissionRequestHandler((_contents, permission, callback) => callback(allowed(permission)))
  ses.setPermissionCheckHandler((_contents, permission) => allowed(permission))
  ses.setDevicePermissionHandler(() => false)
}

let mainWindow = null

function createWindow() {
  const saved = loadState()
  const position = positionOnScreen(saved) ? { x: saved.x, y: saved.y } : {}
  const win = new BrowserWindow({
    width: saved?.width ?? 1280,
    height: saved?.height ?? 800,
    ...position,
    minWidth: 1024,
    minHeight: 640,
    backgroundColor: '#0e0b09',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(DIR, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  })
  mainWindow = win
  win.setMenuBarVisibility(false)
  win.once('ready-to-show', () => win.show())

  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || input.isAutoRepeat) return
    if (input.key === 'F11' || input.code === 'F11') {
      event.preventDefault()
      win.setFullScreen(!win.isFullScreen())
    }
  })

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, url) => {
    if (!allowedUrl(url)) event.preventDefault()
  })
  win.webContents.on('will-redirect', (event, url) => {
    if (!allowedUrl(url)) event.preventDefault()
  })
  win.webContents.on('will-attach-webview', (event) => event.preventDefault())
  // Closing goes through the page's window.frClose, which saves the career or answers with the Stay / Close question when a
  // followed match is in progress. The close is prevented once; a second close while it runs or the question is open does
  // nothing. A page that is crashed or does not answer within 5 s never keeps the window open.
  let closing = false
  let destroying = false
  const destroy = () => {
    if (destroying) return
    destroying = true
    if (!win.isDestroyed()) win.destroy()
  }
  const ask = async (question) => {
    let response = 1
    try {
      const answer = await dialog.showMessageBox(win, {
        type: 'question',
        buttons: [question.stay, question.leave],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
        title: question.title,
        message: question.title,
        detail: question.text,
      })
      response = answer.response
    } catch {
      response = 1
    }
    if (win.isDestroyed()) return
    if (response === 1) destroy()
    else closing = false
  }
  win.on('close', (event) => {
    if (destroying) return
    event.preventDefault()
    if (closing) return
    closing = true
    void (async () => {
      let question = null
      try {
        if (!win.isDestroyed() && !win.webContents.isDestroyed() && !win.webContents.isCrashed()) {
          const result = await withTimeout(win.webContents.executeJavaScript('window.frClose?.()'), CLOSE_TIMEOUT_MS)
          if (isCloseQuestion(result)) question = result
        }
      } catch {
        question = null
      }
      if (win.isDestroyed()) return
      if (question) await ask(question)
      else destroy()
    })()
  })

  let stateTimer = 0
  const remember = () => {
    clearTimeout(stateTimer)
    stateTimer = setTimeout(() => saveState(win), 250)
  }
  win.on('resize', remember)
  win.on('move', remember)
  win.on('close', () => {
    clearTimeout(stateTimer)
    saveState(win)
  })
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null
  })

  void win.loadURL(ORIGIN)
  return win
}

const gotLock = noSandboxRefused ? true : app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else if (noSandboxRefused) {
  void app.whenReady().then(() => {
    dialog.showErrorBox('Football Reborn', 'Please install the .deb package from https://www.footballreborn.com/ and start Football Reborn from it.')
    app.exit(1)
  })
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  })

  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-attach-webview', (event) => event.preventDefault())
  })

  void app.whenReady().then(() => {
    Menu.setApplicationMenu(null)
    protocol.handle(SCHEME, serveBundle)
    configureSession()
    createWindow()
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
}
