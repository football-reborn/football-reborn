// The intro: the page /intro-page.html that vite.config.ts puts together from game/pages/intro/page.html, in a frame over the
// whole screen. The game opens on it at every load, while the pack boots under it. The frame takes the keys at once (Esc and Skip go to the title; a tap, Space or Enter to the next scene);
// its Continue posts { fr: 'intro-done' }, and the game opens Start with New career focused, as the mockup's Continue does. The
// frame asks for /intro-page, which Cloudflare Pages, vite preview and the dev server all serve with no redirect. The Android app
// asks for it with #app, where the sound is on at the first opening. A language key in the intro posts { fr: 'intro-lang', lang };
// the game puts that language in force through its store.
import { useEffect, useRef } from 'react'

import { APP, ownPage } from '../worker/release.ts'
import { countStep } from '../app/count.ts'
import { useNav } from '../app/screens.ts'
import { LANGS, type Lang } from '../i18n/lang.ts'
import { t } from '../i18n/t.ts'
import { useLang } from '../stores/lang.ts'

export function Intro() {
  const frame = useRef<HTMLIFrameElement>(null)
  useEffect(() => {
    const done = (e: MessageEvent<{ fr?: string; lang?: string }>) => {
      if (e.source !== frame.current?.contentWindow || e.origin !== location.origin) return
      if (e.data?.fr === 'intro-lang') {
        const lang = LANGS.find((l) => l.id === e.data?.lang)?.id as Lang | undefined
        if (lang) void useLang.getState().setLang(lang)
        return
      }
      if (e.data?.fr !== 'intro-done') return
      // opened from Start's footer: back there, the key that opened it focused
      if (useNav.getState().stack.length > 1) {
        useNav.getState().back()
        requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-testid="btn-start-intro"]')?.focus({ preventScroll: true }))
        return
      }
      void countStep('intro')
      useNav.getState().reset({ name: 'start' })
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-testid="btn-new-career"]')?.focus({ preventScroll: true }))
    }
    addEventListener('message', done)
    return () => removeEventListener('message', done)
  }, [])
  return (
    <iframe
      ref={frame}
      src={ownPage('/intro-page') + (APP ? '#app' : '')}
      title={t('intro.frame')}
      className="intro-frame"
      data-testid="intro-frame"
      allow="autoplay; screen-wake-lock"
      onLoad={(e) => e.currentTarget.contentWindow?.focus()}
    />
  )
}
