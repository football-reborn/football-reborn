// The chronicle page's frame, staged before the chronicle screen opens. The page takes about a second of the main thread to load at
// 4× CPU throttling, more than P6 gives a screen to show its content, so Home loads it once, hidden, when the main thread is idle,
// and the chronicle screen shows the frame it finds loaded. The frame lives outside React's tree, which would load it again on each
// mount; a closed screen hides it and reloads the page, so the next match starts on an empty page.

// the page's address with no.html, which Cloudflare Pages serves as it is (it answers /match-page.html with a 308 to it), as vite
// preview and the dev server do. In the build that goes online it carries the release's commit.
import { ownPage } from '../../worker/release.ts'
import { useLang } from '../../stores/lang.ts'

const SRC = ownPage('/match-page')
let frame: HTMLIFrameElement | null = null
let ready = false
/** the document a reload is replacing, until the new one takes its place. */
let leaving: Document | null = null
const listeners = new Set<() => void>()

// the page reads the language when it loads, so a frame staged in the old language loads again when the language changes.
useLang.subscribe((state, prev) => {
  if (state.lang === prev.lang || !frame || frame.classList.contains('shown')) return
  ready = false
  frame.contentWindow?.location.reload()
})

/** The staged frame, made on the first call: full screen, hidden, out of the tab order and of the accessibility tree. */
export function matchFrame(): HTMLIFrameElement {
  if (frame) return frame
  frame = document.createElement('iframe')
  frame.allow = 'autoplay; fullscreen' // the page's sound starts with the match the Watch tap opened
  frame.src = SRC
  frame.dataset.testid = 'match-frame'
  frame.className = 'match-frame'
  show(false)
  addEventListener('message', (e: MessageEvent<{ fr?: string }>) => {
    if (e.source !== frame?.contentWindow || e.origin !== location.origin || e.data?.fr !== 'ready') return
    ready = true
    for (const l of listeners) l()
  })
  document.body.append(frame)
  return frame
}

/** Whether the page in the frame has run its script and listens. */
export const matchPageReady = () => ready

/** Calls `on` each time the page in the frame becomes ready; returns the call that stops it. */
export function onMatchPageReady(on: () => void): () => void {
  listeners.add(on)
  return () => { listeners.delete(on) }
}

function show(on: boolean): void {
  if (!frame) return
  frame.toggleAttribute('inert', !on)
  frame.setAttribute('aria-hidden', String(!on))
  frame.tabIndex = on ? 0 : -1
  frame.classList.toggle('shown', on)
  if (!on && (document.activeElement === frame || frame.contentDocument?.hasFocus())) frame.blur()
}

/** Shows the frame over the app with `title` as its name. */
export function showMatchPage(title: string): HTMLIFrameElement {
  const f = matchFrame()
  f.title = title
  show(true)
  return f
}

/** Hides the frame and loads the page again, once the screen that follows has drawn. */
export function hideMatchPage(): void {
  if (!frame) return
  show(false)
  const f = frame
  setTimeout(() => {
    if (f.classList.contains('shown')) return
    ready = false
    f.contentWindow?.location.reload()
  }, 1000)
}

/** Whether the frame still holds the page that a Reload is replacing: what that page says no longer counts. */
export const matchPageLeaving = () => leaving !== null && frame?.contentDocument === leaving

/** loads the page in the shown frame again, after it stopped on an exception; the screen sends the match when it is ready. */
export function reloadMatchPage(): void {
  if (!frame) return
  ready = false
  leaving = frame.contentDocument
  frame.contentWindow?.location.reload()
}

/** Loads the page when the main thread is next idle, so Follow match finds it ready. */
export function stageMatchPage(): () => void {
  if (frame) return () => {}
  const idle = typeof requestIdleCallback === 'function'
  const id = idle ? requestIdleCallback(() => matchFrame(), { timeout: 3000 }) : setTimeout(() => matchFrame(), 1000)
  return () => { if (idle) cancelIdleCallback(id as number); else clearTimeout(id as ReturnType<typeof setTimeout>) }
}
