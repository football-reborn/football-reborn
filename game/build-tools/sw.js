// The service worker of the build that goes online. It keeps one whole set of the game's files for each release, named
// by the release's commit (cache fr-<commit>), each file checked against its SHA-256 as it arrives. Only a whole set is
// served; a set is marked whole by the entry /__whole once every file is stored. The worker is registered only by the
// build that goes online (game/src/app/offline.ts). The build writes the version and the file list into the two lines below;
// comment lines like this one are dropped from the file it emits.
const VERSION = __VERSION__
const FILES = __FILES__
const PREFIX = 'fr-'
const CACHE = PREFIX + VERSION
const WHOLE = '/__whole'
const SPONSORS_CACHE = 'fr-sponsors-v1'
const NAVIGATION_LIMIT_MS = 4000

const releaseCaches = (names) => names.filter((n) => n.startsWith(PREFIX) && n !== SPONSORS_CACHE)

async function sha256Hex(body) {
  const digest = await crypto.subtle.digest('SHA-256', body)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

async function isWhole(cache) {
  return !!(await cache.match(WHOLE))
}

async function eachLimit(items, limit, fn) {
  let next = 0
  const run = async () => {
    while (next < items.length) {
      const item = items[next++]
      await fn(item)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run))
}

async function keptWithHash(address, hash) {
  const names = releaseCaches(await caches.keys())
  for (const name of names) {
    const cache = await caches.open(name)
    const res = await cache.match(address)
    if (res && res.headers.get('x-fr-sha256') === hash) return res
  }
  return null
}

async function installFile(cache, address, hash) {
  const found = await keptWithHash(address, hash)
  if (found) {
    const body = await found.arrayBuffer()
    const type = found.headers.get('content-type') || 'application/octet-stream'
    await cache.put(address, new Response(body, { headers: { 'content-type': type, 'x-fr-sha256': hash } }))
    return
  }
  const url = address.startsWith('/assets/') ? address : address + '?v=' + encodeURIComponent(VERSION)
  const res = await fetch(url, { cache: 'no-cache' })
  if (res.status !== 200) throw new Error(address + ' answered HTTP ' + res.status)
  const body = await res.arrayBuffer()
  if (await sha256Hex(body) !== hash) throw new Error(address + ' does not match its hash')
  const type = res.headers.get('content-type') || 'application/octet-stream'
  await cache.put(address, new Response(body, { headers: { 'content-type': type, 'x-fr-sha256': hash } }))
}

async function install() {
  const cache = await caches.open(CACHE)
  await eachLimit(Object.entries(FILES), 4, ([address, hash]) => installFile(cache, address, hash))
  await cache.put(WHOLE, new Response(String(Date.now()), { headers: { 'content-type': 'text/plain' } }))
  await self.skipWaiting()
}

async function newestOtherWhole() {
  let newest = null
  for (const name of releaseCaches(await caches.keys())) {
    if (name === CACHE) continue
    const cache = await caches.open(name)
    const marker = await cache.match(WHOLE)
    if (!marker) continue
    const at = Number(await marker.text())
    const stamp = Number.isFinite(at) ? at : 0
    if (!newest || stamp > newest.stamp) newest = { name, stamp }
  }
  return newest ? newest.name : null
}

async function activate() {
  const names = releaseCaches(await caches.keys())
  const keep = await newestOtherWhole()
  await Promise.all(names.filter((n) => n !== CACHE && n !== keep).map((n) => caches.delete(n)))
  await self.clients.claim()
}

async function wholeCacheNamed(name) {
  if (!(await caches.has(name))) return null
  const cache = await caches.open(name)
  return (await isWhole(cache)) ? cache : null
}

async function anyWholeWith(pathname) {
  const own = await wholeCacheNamed(CACHE)
  if (own) {
    const hit = await own.match(pathname)
    if (hit) return hit
  }
  for (const name of releaseCaches(await caches.keys())) {
    if (name === CACHE) continue
    const cache = await wholeCacheNamed(name)
    if (!cache) continue
    const hit = await cache.match(pathname)
    if (hit) return hit
  }
  return null
}

async function keptPage(pathname) {
  const cache = await wholeCacheNamed(CACHE)
  if (!cache) return null
  const address = Object.prototype.hasOwnProperty.call(FILES, pathname) ? pathname : '/'
  return (await cache.match(address)) || null
}

async function navigate(request, url) {
  const controller = new AbortController()
  const network = fetch(request, { signal: controller.signal }).then(
    (res) => ({ res }),
    (error) => ({ error }),
  )
  let timer
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve({ late: true }), NAVIGATION_LIMIT_MS) })
  const first = await Promise.race([network, late])
  clearTimeout(timer)
  // an opaque redirect is the server's answer too (/licences.html to /licences): the browser follows it
  if (first.res && (first.res.ok || first.res.type === 'opaqueredirect')) return first.res
  const kept = await keptPage(url.pathname)
  if (kept) {
    controller.abort()
    return kept
  }
  if (first.late) {
    const outcome = await network
    if (outcome.res) return outcome.res
    throw outcome.error
  }
  if (first.res) return first.res
  throw first.error
}

async function handle(request) {
  const url = new URL(request.url)
  if (url.searchParams.has('v')) {
    const cache = await wholeCacheNamed(PREFIX + url.searchParams.get('v'))
    if (cache) {
      const hit = await cache.match(url.pathname)
      if (hit) return hit
    }
    return fetch(request)
  }
  if (url.pathname.startsWith('/assets/')) {
    const hit = await anyWholeWith(url.pathname)
    if (hit) return hit
    return fetch(request)
  }
  if (request.mode === 'navigate' && request.destination === 'document') return navigate(request, url)
  try {
    return await fetch(request)
  } catch (error) {
    const cache = await wholeCacheNamed(CACHE)
    const hit = cache ? await cache.match(url.pathname) : null
    if (hit) return hit
    throw error
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(install())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(activate())
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  // apps.json, the APK and version.json under /android/ are always fetched from the network, never answered with the game's page
  if (url.pathname === '/apps.json' || url.pathname.startsWith('/android/')) return
  event.respondWith(handle(request))
})
